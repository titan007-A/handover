import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { ledger, listings, orders, vault } from "@/db/schema";
import { unseal } from "@/lib/crypto";
import { accountBalance, post, walletBalance } from "@/lib/escrow/ledger";
import {
  cancelOrder,
  confirmReceived,
  createOrder,
  EscrowError,
  markHandedOver,
  markPaid,
  openDispute,
  resolveDispute,
  startHandover,
  sweep,
} from "@/lib/escrow/orders";
import { decidePayout, PayoutError, requestPayout } from "@/lib/escrow/payouts";
import { makeListing, makeUser, reset } from "./helpers";

beforeEach(reset);

async function paidOrder(price = 100_000) {
  const seller = await makeUser();
  const buyer = await makeUser();
  const listing = await makeListing(seller.id, price);
  const order = await createOrder(listing.id, buyer.id);
  await markPaid(order.id, "sandbox", `ref-${order.id}`, order.buyerTotalCents);
  return { seller, buyer, listing, order };
}

async function books() {
  const [row] = await db.select({ total: sql<string>`coalesce(sum(${ledger.amountCents}), 0)` }).from(ledger);
  return Number(row!.total);
}

const statusOf = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!.status;

describe("ledger", () => {
  it("refuses a transaction that does not balance", async () => {
    await expect(post(db, "bad", [{ account: "escrow", amountCents: 100 }])).rejects.toThrow(/Unbalanced/);
  });
});

describe("order flow", () => {
  it("moves the money from escrow to the seller and the fee account", async () => {
    const { seller, buyer, listing, order } = await paidOrder();
    expect(await accountBalance("escrow")).toBe(order.buyerTotalCents);

    await startHandover(order.id, seller.id, "user: acct / pass: hunter22", "instagram");
    await markHandedOver(order.id, seller.id);
    await confirmReceived(order.id, buyer.id);

    expect(await statusOf(order.id)).toBe("completed");
    expect(await accountBalance("escrow")).toBe(0);
    expect(await walletBalance(seller.id)).toBe(order.sellerNetCents);
    expect(await accountBalance("fees")).toBe(order.buyerTotalCents - order.sellerNetCents);
    expect(await books()).toBe(0);
    const [after] = await db.select().from(listings).where(eq(listings.id, listing.id));
    expect(after!.status).toBe("sold");
  });

  it("keeps login details sealed to the order", async () => {
    const { seller, order } = await paidOrder();
    await startHandover(order.id, seller.id, "secret login", "instagram");
    const [row] = await db.select().from(vault).where(eq(vault.orderId, order.id));
    expect(row!.sealed).not.toContain("secret");
    expect(unseal(row!.sealed, `order:${order.id}`)).toBe("secret login");
    expect(() => unseal(row!.sealed, "order:someone-else")).toThrow();
  });

  it("only lets each side do their own steps", async () => {
    const { seller, buyer, order } = await paidOrder();
    await expect(startHandover(order.id, buyer.id, "x".repeat(10), "instagram")).rejects.toThrow(EscrowError);
    await startHandover(order.id, seller.id, "x".repeat(10), "instagram");
    await expect(confirmReceived(order.id, seller.id)).rejects.toThrow(EscrowError);
    const stranger = await makeUser();
    await expect(openDispute(order.id, stranger.id, "x", "y")).rejects.toThrow(EscrowError);
  });

  it("does not count the same payment twice", async () => {
    const { order } = await paidOrder();
    const again = await markPaid(order.id, "sandbox", `ref-${order.id}`, order.buyerTotalCents);
    expect(again.duplicate).toBe(true);
    expect(await accountBalance("escrow")).toBe(order.buyerTotalCents);
  });

  it("rejects a payment for the wrong amount", async () => {
    const seller = await makeUser();
    const buyer = await makeUser();
    const listing = await makeListing(seller.id);
    const order = await createOrder(listing.id, buyer.id);
    await expect(markPaid(order.id, "sandbox", "r1", order.buyerTotalCents - 1)).rejects.toThrow(EscrowError);
    expect(await statusOf(order.id)).toBe("awaiting_payment");
  });

  it("returns a payment that arrives after the order was cancelled", async () => {
    const seller = await makeUser();
    const buyer = await makeUser();
    const listing = await makeListing(seller.id);
    const order = await createOrder(listing.id, buyer.id);
    await cancelOrder(order.id, buyer.id);
    const late = await markPaid(order.id, "sandbox", "late-1", order.buyerTotalCents);
    expect(late.refund).toBe(true);
    expect(await accountBalance("escrow")).toBe(0);
    expect(await books()).toBe(0);
  });

  it("lets only one buyer reserve a listing", async () => {
    const seller = await makeUser();
    const listing = await makeListing(seller.id);
    const buyers = await Promise.all([makeUser(), makeUser(), makeUser()]);
    const results = await Promise.allSettled(buyers.map((b) => createOrder(listing.id, b.id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("refuses to sell to the seller", async () => {
    const seller = await makeUser();
    const listing = await makeListing(seller.id);
    await expect(createOrder(listing.id, seller.id)).rejects.toThrow(EscrowError);
  });
});

describe("timers", () => {
  it("cancels unpaid orders and puts the listing back", async () => {
    const seller = await makeUser();
    const buyer = await makeUser();
    const listing = await makeListing(seller.id);
    const order = await createOrder(listing.id, buyer.id);
    await sweep(new Date(Date.now() + 25 * 3_600_000));
    expect(await statusOf(order.id)).toBe("cancelled");
    const [row] = await db.select().from(listings).where(eq(listings.id, listing.id));
    expect(row!.status).toBe("live");
  });

  it("releases the money when the inspection window runs out", async () => {
    const { seller, order } = await paidOrder();
    await startHandover(order.id, seller.id, "login details", "instagram");
    await markHandedOver(order.id, seller.id);
    await sweep(new Date(Date.now() + 73 * 3_600_000));
    expect(await statusOf(order.id)).toBe("completed");
    expect(await walletBalance(seller.id)).toBe(order.sellerNetCents);
  });

  it("lets the buyer cancel and get refunded when the seller is late", async () => {
    const { buyer, order } = await paidOrder();
    await expect(cancelOrder(order.id, buyer.id)).rejects.toThrow(EscrowError);
    await db.update(orders).set({ sellerDueAt: new Date(Date.now() - 1000) }).where(eq(orders.id, order.id));
    const result = await cancelOrder(order.id, buyer.id);
    expect(result.payment).not.toBeNull();
    expect(await statusOf(order.id)).toBe("refunded");
    expect(await accountBalance("escrow")).toBe(0);
  });
});

describe("disputes", () => {
  it("splits the escrow as the admin decides", async () => {
    const { seller, buyer, order } = await paidOrder();
    const admin = await makeUser("admin");
    await openDispute(order.id, buyer.id, "Not as described", "Follower count was half of what was listed.");
    expect(await statusOf(order.id)).toBe("disputed");
    await expect(confirmReceived(order.id, buyer.id)).rejects.toThrow(EscrowError);

    const share = 40_000;
    await resolveDispute(order.id, admin.id, "split", "Partial refund for the missing followers.", share);
    expect(await accountBalance("escrow")).toBe(0);
    expect(await walletBalance(seller.id)).toBe(order.buyerTotalCents - share);
    expect(await books()).toBe(0);
  });

  it("refunds in full", async () => {
    const { buyer, order } = await paidOrder();
    const admin = await makeUser("admin");
    await openDispute(order.id, buyer.id, "No access", "The password never worked at all.");
    await resolveDispute(order.id, admin.id, "refund", "Seller never handed over.");
    expect(await statusOf(order.id)).toBe("refunded");
    expect(await accountBalance("escrow")).toBe(0);
  });
});

describe("payouts", () => {
  async function sellerWithMoney() {
    const { seller, buyer, order } = await paidOrder();
    await startHandover(order.id, seller.id, "login details", "instagram");
    await confirmReceived(order.id, buyer.id);
    return { seller, net: order.sellerNetCents };
  }

  it("cannot spend the same balance twice", async () => {
    const { seller, net } = await sellerWithMoney();
    const attempts = await Promise.allSettled([1, 2, 3].map(() => requestPayout(seller.id, net, "upi", "seller@upi")));
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(await walletBalance(seller.id)).toBe(0);
  });

  it("puts a rejected payout back in the wallet", async () => {
    const { seller, net } = await sellerWithMoney();
    const admin = await makeUser("admin");
    const payout = await requestPayout(seller.id, net, "bank", "GB33BUKB20201555555555");
    expect(payout.destination).not.toContain("GB33");
    expect(payout.destinationHint).toBe("••••5555");
    await decidePayout(payout.id, admin.id, "rejected", "Bank details incomplete");
    expect(await walletBalance(seller.id)).toBe(net);
    await expect(decidePayout(payout.id, admin.id, "paid", "x")).rejects.toThrow(PayoutError);
    expect(await books()).toBe(0);
  });
});
