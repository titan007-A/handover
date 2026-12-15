import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/escrowcom/route";
import { db } from "@/db";
import { auditLog, disputes, ledger, listings, notifications, orders, payments } from "@/db/schema";
import { cancelHeld, decideHeldDispute, feeWaiting, heldPayment, stepThere, sweepHeld, syncDeal } from "@/lib/escrow/held";
import { accountBalance, walletBalance } from "@/lib/escrow/ledger";
import { beginHeldCheckout, confirmReceived, createOrder, EscrowError, markPaid, openDispute, resolveDispute, startHandover, sweep, markHandedOver } from "@/lib/escrow/orders";
import { providers } from "@/lib/payments";
import { escrowcomProvider } from "@/lib/payments/escrowcom";
import type { FeePayer } from "@/lib/money";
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
const paymentNow = async (id: string) => (await heldPayment(id))!;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function checkout(feePayer: FeePayer = "buyer") {
  const seller = await makeUser();
  const buyer = await makeUser();
  const listing = await makeListing(seller.id, 120_000, { feePayer });
  const order = await createOrder(listing.id, buyer.id);
  const sale = { title: listing.title, url: "http://localhost:3000/listing/x", buyerEmail: buyer.email, sellerEmail: seller.email };
  const page = await escrowcomProvider.checkout(order, sale);
  if (page.kind !== "redirect" || !page.ref) throw new Error("expected a page to go to");
  await beginHeldCheckout(order.id, page.ref);
  return { seller, buyer, listing, order, sale, ref: page.ref };
}

async function paid(feePayer?: FeePayer) {
  const deal = await checkout(feePayer);
  escrow.pay(deal.ref);
  await syncDeal(deal.ref);
  return deal;
}

async function handedOver() {
  const deal = await paid();
  await startHandover(deal.order.id, deal.seller.id, "login: a / b", "instagram");
  await markHandedOver(deal.order.id, deal.seller.id);
  return deal;
}

const hook = (body: unknown) => POST(new Request("http://localhost/api/webhooks/escrowcom", { method: "POST", body: JSON.stringify(body) }));

describe("paying at Escrow.com", () => {
  it("is offered when the keys are set, next to the test payment", () => {
    expect(providers().map((p) => p.name)).toEqual(["escrowcom", "sandbox"]);
  });

  it.each(["buyer", "seller", "split"] as const)("asks for the agreed amounts when the fee is paid by: %s", async (feePayer) => {
    const { order, ref } = await paid(feePayer);
    const { deal } = await paymentNow(order.id);
    expect(deal).toMatchObject({ buyerPaysCents: order.buyerTotalCents, sellerGetsCents: order.sellerNetCents });
    expect((await orderNow(order.id)).status).toBe("funded");
    const blind = escrow.deals.get(ref)!.parties.filter((p) => p.visibility);
    expect(blind).toHaveLength(feePayer === "split" ? 0 : 1);
  });

  it("opens the same deal again instead of a second one", async () => {
    const { order, sale, ref } = await checkout();
    expect(await escrowcomProvider.checkout(order, sale)).toMatchObject({ ref });
    expect(escrow.deals.size).toBe(1);
  });

  it("never ties one deal to two orders", async () => {
    const { ref } = await checkout();
    const seller = await makeUser();
    const other = await createOrder((await makeListing(seller.id)).id, (await makeUser()).id);
    await expect(beginHeldCheckout(other.id, ref)).rejects.toThrow(/another order/);
  });

  it("does not take a draft for a cancelled deal", async () => {
    const { order, ref } = await checkout();
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
  });

  it("notices when a sent payment is called back", async () => {
    const { order, ref } = await checkout();
    escrow.send(ref);
    await syncDeal(ref);
    expect((await paymentNow(order.id)).deal).toMatchObject({ paymentSent: true, secured: false, bankChosen: false });
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
    escrow.revert(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("cancelled");
  });

  it("tells each side once what Escrow.com still needs from them", async () => {
    const { buyer, seller, order, ref } = await checkout();
    const asked = async (userId: string) =>
      (await db.select().from(notifications).where(eq(notifications.userId, userId))).filter((n) => n.title === "Escrow.com needs something from you").length;
    await syncDeal(ref);
    expect(await asked(buyer.id)).toBe(0);

    escrow.send(ref);
    await syncDeal(ref);
    await syncDeal(ref);
    expect(await asked(buyer.id)).toBe(1);
    expect(await asked(seller.id)).toBe(1);
    expect((await paymentNow(order.id)).deal!.buyer.needsDetails).toBe(true);
  });

  it("gives the buyer longer to pay", async () => {
    const { order } = await checkout();
    expect((await orderNow(order.id)).paymentDueAt.getTime()).toBeGreaterThan(Date.now() + 71 * 3_600_000);
  });

  it("does not accept a deal that was changed on escrow.com", async () => {
    const { order, ref } = await checkout();
    escrow.pay(ref);
    escrow.reprice(ref, "1.00");
    await syncDeal(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "payment.rejected"))).toHaveLength(1);
  });
});

describe("a deal held by Escrow.com", () => {
  it("never shows up as money we hold, only as our fee", async () => {
    const { seller, buyer, listing, order, ref } = await handedOver();
    expect(await accountBalance("escrow")).toBe(0);
    await expect(confirmReceived(order.id, buyer.id)).rejects.toThrow(EscrowError);

    escrow.set(ref, { shipped: true, received: true, accepted: true });
    await syncDeal(ref);
    await syncDeal(ref);

    expect((await orderNow(order.id)).status).toBe("completed");
    expect(await walletBalance(seller.id)).toBe(0);
    expect(await accountBalance("fees")).toBe(order.feeCents);
    const [books] = await db.select({ total: sql<string>`sum(${ledger.amountCents})` }).from(ledger);
    expect(Number(books!.total)).toBe(0);
    expect((await db.select().from(listings).where(eq(listings.id, listing.id)))[0]!.status).toBe("sold");
  });

  it("follows the steps done on escrow.com", async () => {
    const { order, ref } = await paid();
    escrow.set(ref, { shipped: true });
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("inspecting");

    await db.update(orders).set({ inspectionEndsAt: hoursAgo(1) }).where(eq(orders.id, order.id));
    escrow.set(ref, { received: true });
    await syncDeal(ref);
    const checking = await orderNow(order.id);
    expect(checking.inspectionEndsAt!.getTime()).toBeGreaterThan(Date.now() + 71 * 3_600_000);
    await syncDeal(ref);
    expect((await orderNow(order.id)).inspectionEndsAt).toEqual(checking.inspectionEndsAt);

    escrow.reject(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("disputed");
  });

  it("keeps what it knew about a rejected deal and refunds once the seller takes it back", async () => {
    const { order, ref } = await handedOver();
    escrow.reject(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("disputed");
    expect((await paymentNow(order.id)).deal).toMatchObject({ rejected: true, returned: false, buyerPaysCents: order.buyerTotalCents, buyer: { feeCents: 5000 } });

    escrow.note(ref, "Seller rejects the returned general merchandise.");
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("disputed");
    expect((await paymentNow(order.id)).deal!.arbitration).toBe(true);

    escrow.note(ref, "Seller accepts the returned general merchandise.");
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(await db.select().from(ledger)).toHaveLength(0);
  });

  it("does not guess when the items are missing for another reason", async () => {
    const { order, ref } = await handedOver();
    escrow.deals.get(ref)!.items = [];
    await expect(syncDeal(ref)).rejects.toThrow(/no buyer, seller or item/);
    expect((await orderNow(order.id)).status).toBe("inspecting");
  });

  it("goes back on sale when it was paid and cancelled before we looked", async () => {
    const { order, ref } = await checkout();
    escrow.pay(ref);
    escrow.revert(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("cancelled");
  });

  it("is not released by our own timer", async () => {
    const { order } = await handedOver();
    await db.update(orders).set({ inspectionEndsAt: hoursAgo(1) }).where(eq(orders.id, order.id));
    await sweep();
    expect((await orderNow(order.id)).status).toBe("inspecting");
  });

  it("knows whether our account may act for a seller", async () => {
    const { seller, order, ref } = await handedOver();
    expect(await stepThere(await orderNow(order.id), seller.id, "ship")).toBe(false);
    escrow.approved = true;
    expect(await stepThere(await orderNow(order.id), seller.id, "ship")).toBe(true);
    expect((await paymentNow(order.id)).deal!.shipped).toBe(true);
    expect(escrow.calls).toContain(`PATCH /2017-09-01/transaction/${ref} ship as ${seller.email}`);
  });
});

describe("our fee", () => {
  const ach = { id: 11, type: "ach", currency: "usd", is_default: false };
  const wire = { id: 12, type: "wire_transfer", currency: "usd", is_default: false };
  const euro = { id: 13, type: "ach", currency: "euro", is_default: true };
  const bankOf = (ref: string) => escrow.deals.get(ref)!.parties.find((p) => p.role === "broker")!.bank;
  const waiting = async () => (await db.select().from(payments).where(feeWaiting)).length;

  it("goes to the bank account that costs least, once the payment is held", async () => {
    escrow.banks = [euro, wire, ach];
    const { ref } = await checkout();
    await syncDeal(ref);
    expect(bankOf(ref)).toBeUndefined();
    escrow.pay(ref);
    await syncDeal(ref);
    await syncDeal(ref);
    expect(bankOf(ref)).toBe(11);
    expect(await waiting()).toBe(0);
    expect(escrow.calls.filter((c) => c.startsWith("POST") && c.endsWith("disbursement_methods"))).toHaveLength(1);
  });

  it("goes to the default account when there is one", async () => {
    escrow.banks = [ach, { ...wire, is_default: true }];
    const { ref } = await paid();
    expect(bankOf(ref)).toBe(12);
  });

  it("waits for a bank account without holding up the deal, even after the deal is over", async () => {
    escrow.banks = [euro];
    const { order, ref } = await handedOver();
    expect(await waiting()).toBe(1);
    escrow.set(ref, { shipped: true, received: true, accepted: true });
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("completed");
    expect(await waiting()).toBe(1);

    escrow.banks = [ach];
    await db.update(payments).set({ updatedAt: hoursAgo(1) });
    await sweepHeld();
    expect(bankOf(ref)).toBe(11);
    expect(await waiting()).toBe(0);
  });

  it("is not chased when the buyer gets the money back", async () => {
    const { order, ref } = await handedOver();
    escrow.reject(ref);
    await syncDeal(ref);
    expect(await waiting()).toBe(0);
    escrow.note(ref, "Seller accepts the returned general merchandise.");
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(await waiting()).toBe(0);
  });

  it("stops being chased when a paid deal is called back", async () => {
    const { order, ref } = await paid();
    escrow.revert(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(await waiting()).toBe(0);
  });
});

describe("ending a deal early", () => {
  it("cancels at Escrow.com before cancelling here", async () => {
    const { buyer, listing, order, ref } = await checkout();
    await cancelHeld(await orderNow(order.id), buyer.id);
    expect((await orderNow(order.id)).status).toBe("cancelled");
    expect((await paymentNow(order.id)).status).toBe("failed");
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
    expect((await db.select().from(listings).where(eq(listings.id, listing.id)))[0]!.status).toBe("live");
  });

  it("changes nothing when Escrow.com refuses", async () => {
    const { buyer, order } = await checkout();
    escrow.refuseCancel = true;
    await expect(cancelHeld(await orderNow(order.id), buyer.id)).rejects.toThrow(/could not cancel/);
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
  });

  it("refunds only when the seller is late", async () => {
    const { buyer, order, ref } = await paid();
    await expect(cancelHeld(await orderNow(order.id), buyer.id)).rejects.toThrow(EscrowError);
    expect(escrow.calls.some((c) => c.endsWith("cancel"))).toBe(false);

    await db.update(orders).set({ sellerDueAt: hoursAgo(1) }).where(eq(orders.id, order.id));
    await cancelHeld(await orderNow(order.id), buyer.id);
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
    expect(await db.select().from(ledger)).toHaveLength(0);
  });

  it("refunds a paid deal that was cancelled on escrow.com", async () => {
    const { order, ref } = await paid();
    escrow.revert(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("refunded");
  });

  it("sends back a payment that arrives for a closed order", async () => {
    const { buyer, order, ref } = await checkout();
    await cancelHeld(await orderNow(order.id), buyer.id);
    const deal = escrow.deals.get(ref)!;
    deal.items[0]!.status!.canceled = false;
    escrow.pay(ref);
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("cancelled");
    expect((await paymentNow(order.id)).status).toBe("refunded");
    expect(deal.is_cancelled).toBe(true);
  });

  it("closes the Escrow.com deal when the order was paid another way", async () => {
    const { order, ref } = await checkout();
    escrow.open(ref);
    await markPaid(order.id, "stripe", "pi_1", order.buyerTotalCents);
    await syncDeal(ref);
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
    expect((await orderNow(order.id)).status).toBe("funded");
    expect(await accountBalance("escrow")).toBe(order.buyerTotalCents);
  });
});

describe("disputes", () => {
  async function disputed() {
    const deal = await handedOver();
    await openDispute(deal.order.id, deal.buyer.id, "Not as described", "The followers are fake.");
    return { ...deal, admin: await makeUser("admin") };
  }

  it("can't move the money from here", async () => {
    const { order, admin } = await disputed();
    await expect(resolveDispute(order.id, admin.id, "release", "note")).rejects.toThrow(EscrowError);
  });

  it("refunds by cancelling at Escrow.com", async () => {
    const { order, admin, ref } = await disputed();
    await decideHeldDispute(await orderNow(order.id), admin.id, "refund", "The followers were bought.");
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
    const [row] = await db.select().from(disputes).where(eq(disputes.orderId, order.id));
    expect(row).toMatchObject({ status: "resolved", outcome: "refund", decisionNote: "The followers were bought." });
  });

  it("refunds a deal the buyer rejected on escrow.com", async () => {
    const { order, ref } = await handedOver();
    escrow.reject(ref);
    await syncDeal(ref);
    await decideHeldDispute(await orderNow(order.id), (await makeUser("admin")).id, "refund", "Not the account that was listed.");
    expect((await orderNow(order.id)).status).toBe("refunded");
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
  });

  it("waits for the buyer when the seller is right", async () => {
    const { order, admin, ref } = await disputed();
    await decideHeldDispute(await orderNow(order.id), admin.id, "release", "The account matches the listing.");
    expect((await orderNow(order.id)).status).toBe("disputed");
    escrow.set(ref, { shipped: true, received: true, accepted: true });
    await syncDeal(ref);
    expect((await orderNow(order.id)).status).toBe("completed");
    const [row] = await db.select().from(disputes).where(eq(disputes.orderId, order.id));
    expect(row!.decisionNote).toBe("The account matches the listing.");
  });
});

describe("timers", () => {
  const stale = (orderId: string) => db.update(payments).set({ updatedAt: hoursAgo(1) }).where(eq(payments.orderId, orderId));

  it("picks up a payment whose webhook never came", async () => {
    const { order, ref } = await checkout();
    escrow.pay(ref);
    await stale(order.id);
    await sweepHeld();
    expect((await orderNow(order.id)).status).toBe("funded");
  });

  it("closes an unpaid deal, but not while a transfer is on its way", async () => {
    const { order, ref } = await checkout();
    await db.update(orders).set({ paymentDueAt: hoursAgo(1) }).where(eq(orders.id, order.id));
    escrow.send(ref);
    await stale(order.id);
    await sweep();
    await sweepHeld();
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");

    escrow.open(ref);
    escrow.deals.get(ref)!.items[0]!.schedule[0]!.status = {};
    await stale(order.id);
    await sweepHeld();
    expect((await orderNow(order.id)).status).toBe("cancelled");
    expect(escrow.deals.get(ref)).toMatchObject({ is_cancelled: true });
  });

  it("keeps going when Escrow.com is down", async () => {
    const { order } = await checkout();
    await stale(order.id);
    escrow.down = true;
    await sweepHeld();
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
  });
});

describe("webhook", () => {
  it("believes Escrow.com, not the message", async () => {
    const { order, ref } = await checkout();
    expect((await hook({ event: "payment_approved", event_type: "transaction", transaction_id: Number(ref) })).status).toBe(200);
    expect((await orderNow(order.id)).status).toBe("awaiting_payment");
    escrow.pay(ref);
    await hook({ event: "payment_approved", event_type: "transaction", transaction_id: Number(ref) });
    expect((await orderNow(order.id)).status).toBe("funded");
  });

  it("ignores deals it does not know and bodies it can't read", async () => {
    expect(await (await hook({ transaction_id: 42 })).text()).toBe("Unknown deal");
    expect((await hook({ event: "x" })).status).toBe(400);
    expect(escrow.calls).toHaveLength(0);
  });

  it("stops a flood", async () => {
    const { ref } = await checkout();
    const answers = await Promise.all(Array.from({ length: 35 }, () => hook({ transaction_id: Number(ref) })));
    expect(answers.filter((r) => r.status === 429)).toHaveLength(5);
  });
});
