import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { auditLog, notifications, orderEvents, orders } from "@/db/schema";
import { agreementFor, agreementOrder, nameSchema, signAgreement } from "@/lib/escrow/agreement";
import { agreementPdf } from "@/lib/escrow/agreement-pdf";
import { stepThere, syncDeal } from "@/lib/escrow/held";
import { beginHeldCheckout, createOrder, markHandedOver, startHandover } from "@/lib/escrow/orders";
import { escrowcomProvider } from "@/lib/payments/escrowcom";
import { FakeEscrowCom } from "./fake-escrowcom";
import { makeListing, makeUser, reset } from "./helpers";

let escrow: FakeEscrowCom;

beforeEach(async () => {
  await reset();
  escrow = new FakeEscrowCom();
  vi.stubGlobal("fetch", escrow.fetch);
});
afterEach(() => vi.unstubAllGlobals());

const orderNow = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!;
const asked = async (userId: string) =>
  (await db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.title, "Sign the sale agreement")))).length;

async function paidDeal() {
  const seller = await makeUser();
  const buyer = await makeUser();
  const admin = await makeUser("admin");
  const listing = await makeListing(seller.id, 120_000, { title: "Fitness page 🔥 48k" });
  const created = await createOrder(listing.id, buyer.id);
  const page = await escrowcomProvider.checkout(created, { title: listing.title, url: "http://localhost:3000/listing/x", buyerEmail: buyer.email, sellerEmail: seller.email });
  if (page.kind !== "redirect" || !page.ref) throw new Error("expected a page to go to");
  await beginHeldCheckout(created.id, page.ref);
  escrow.pay(page.ref);
  await syncDeal(page.ref);
  return { seller, buyer, admin, order: await orderNow(created.id), ref: page.ref };
}

async function bothSign({ order, buyer, seller }: Awaited<ReturnType<typeof paidDeal>>) {
  await signAgreement(order, buyer.id, "Nina Buyer", "203.0.113.7");
  await signAgreement(order, seller.id, "Léo O'Seller", "198.51.100.4");
}

describe("the written agreement", () => {
  it("is handed in for both sides once both have signed and Escrow.com asks", async () => {
    const deal = await paidDeal();
    await signAgreement(deal.order, deal.buyer.id, "Nina Buyer", "203.0.113.7");
    escrow.ask(deal.ref, "buyer", "seller");
    await syncDeal(deal.ref);
    expect(escrow.uploads).toEqual([]);

    expect(await signAgreement(deal.order, deal.seller.id, "Léo O'Seller", "198.51.100.4")).toBe(true);
    await syncDeal(deal.ref);
    await syncDeal(deal.ref);
    expect(escrow.uploads.map((u) => [u.as, u.type])).toEqual([
      [deal.buyer.email, "application/pdf"],
      [deal.seller.email, "application/pdf"],
    ]);
    expect(await agreementFor(deal.order.id)).toMatchObject({ wanted: [], sent: [{ side: "buyer", version: 1 }, { side: "seller", version: 1 }] });
  });

  it("waits quietly when Escrow.com has not asked yet", async () => {
    const deal = await paidDeal();
    await bothSign(deal);
    await syncDeal(deal.ref);
    expect(escrow.uploads).toEqual([]);
    escrow.ask(deal.ref, "seller");
    await syncDeal(deal.ref);
    expect(escrow.uploads.map((u) => u.as)).toEqual([deal.seller.email]);
  });

  it("is sent once when a webhook and a page view arrive together", async () => {
    const deal = await paidDeal();
    await bothSign(deal);
    escrow.ask(deal.ref, "buyer", "seller");
    await Promise.all([syncDeal(deal.ref), syncDeal(deal.ref), syncDeal(deal.ref)]);
    expect(escrow.uploads).toHaveLength(2);
  });

  it("asks each side once to sign", async () => {
    const deal = await paidDeal();
    await syncDeal(deal.ref);
    await syncDeal(deal.ref);
    expect([await asked(deal.buyer.id), await asked(deal.seller.id)]).toEqual([1, 1]);
  });

  it("starts over when a copy is turned down, and tells the admin", async () => {
    const deal = await paidDeal();
    await bothSign(deal);
    escrow.ask(deal.ref, "buyer", "seller");
    await syncDeal(deal.ref);
    escrow.ask(deal.ref, "buyer");
    await syncDeal(deal.ref);
    await syncDeal(deal.ref);
    expect(escrow.uploads).toHaveLength(2);
    expect(await agreementFor(deal.order.id)).toMatchObject({ version: 2, buyerSignature: null, sellerSignature: null });
    expect([await asked(deal.buyer.id), await asked(deal.seller.id)]).toEqual([2, 2]);
    expect((await db.select().from(notifications).where(eq(notifications.userId, deal.admin.id))).map((n) => n.title)).toEqual(["Escrow.com turned down an agreement"]);

    await bothSign(deal);
    await syncDeal(deal.ref);
    expect(escrow.uploads.map((u) => u.as)).toEqual([deal.buyer.email, deal.seller.email, deal.buyer.email]);
    expect((await agreementFor(deal.order.id))!.version).toBe(2);
  });

  it("tries again later when the upload fails, without holding up the deal", async () => {
    const deal = await paidDeal();
    await bothSign(deal);
    escrow.ask(deal.ref, "buyer");
    escrow.refuseUploads = true;
    await syncDeal(deal.ref);
    expect((await agreementFor(deal.order.id))!.sent).toEqual([]);
    expect((await db.select().from(auditLog).where(eq(auditLog.action, "escrowcom.agreement_failed"))).length).toBe(1);
    expect((await orderNow(deal.order.id)).status).toBe("funded");
    escrow.refuseUploads = false;
    await syncDeal(deal.ref);
    expect(escrow.uploads).toHaveLength(1);
  });

  it("can be signed once, and only by the two sides", async () => {
    const deal = await paidDeal();
    const stranger = await makeUser();
    await expect(signAgreement(deal.order, stranger.id, "Some One", "x")).rejects.toThrow("Order not found.");
    await signAgreement(deal.order, deal.buyer.id, "Nina Buyer", "x");
    await expect(signAgreement(deal.order, deal.buyer.id, "Other Name", "x")).rejects.toThrow(/already signed/);
    expect(await agreementOrder(deal.order.publicId, stranger.id)).toBeNull();
    expect((await agreementOrder(deal.order.publicId, deal.buyer.id))?.id).toBe(deal.order.id);
  });

  it("takes names as they stand in a passport", () => {
    for (const ok of ["Nina Buyer", "Łukasz Żak", "Léo O'Seller", "Anne-Marie d’Arc"]) expect(nameSchema.safeParse(ok).success, ok).toBe(true);
    for (const bad of ["", "ab", "सिद्धांत", "Nina 2", "<b>Nina</b>"]) expect(nameSchema.safeParse(bad).success, bad).toBe(false);
  });

  it("makes a PDF with everyone's signature", async () => {
    const deal = await paidDeal();
    await expect(agreementPdf({ ...(await agreementFor(deal.order.id))!, buyerSignature: null })).rejects.toThrow();
    await bothSign(deal);
    const pdf = await agreementPdf((await agreementFor(deal.order.id))!);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeLessThan(400_000);
  });
});

describe("accepting from Handover", () => {
  it("passes receive and accept on for the buyer", async () => {
    const deal = await paidDeal();
    escrow.approved = true;
    await startHandover(deal.order.id, deal.seller.id, "login: a / b", "instagram");
    await markHandedOver(deal.order.id, deal.seller.id);
    const order = await orderNow(deal.order.id);
    expect(await stepThere(order, deal.seller.id, "ship")).toBe(true);
    expect(await stepThere(order, deal.buyer.id, "receive", "accept")).toBe(true);
    expect((await orderNow(order.id)).status).toBe("completed");
  });

  it("stops at the first step they refuse", async () => {
    const deal = await paidDeal();
    escrow.calls = [];
    expect(await stepThere(deal.order, deal.buyer.id, "receive", "accept")).toBe(false);
    expect(escrow.calls.filter((c) => c.startsWith("PATCH"))).toHaveLength(1);
    expect((await db.select().from(orderEvents).where(eq(orderEvents.orderId, deal.order.id))).some((e) => e.kind === "confirmed")).toBe(false);
  });
});
