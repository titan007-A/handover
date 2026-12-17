import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { disputes, orders, payments, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { actFor, cancelDeal, chooseFeeBank, EscrowComError, fetchDeal, type Deal } from "@/lib/payments/escrowcom";
import { provider } from "@/lib/payments";
import { askToSign, sendAgreement } from "./agreement";
import {
  ACTIVE,
  askForDetails,
  cancelOrder,
  canCancel,
  closeHeld,
  EscrowError,
  heldElsewhere,
  markHandedOver,
  markPaid,
  openDispute,
  startHeldCheck,
  type Order,
} from "./orders";
import { refundPayment } from "./refunds";

// Orders whose money sits at Escrow.com. Their webhooks are not signed, so a webhook is only
// a hint to look: every change here comes from a deal we fetched ourselves.

type Payment = typeof payments.$inferSelect;

export async function heldPayment(orderId: string) {
  const [row] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, orderId), eq(payments.provider, "escrowcom")))
    .orderBy(asc(payments.createdAt))
    .limit(1);
  return row ?? null;
}

const orderById = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!;

// The two sides can change a deal on escrow.com, so compare it with what they agreed here.
const asAgreed = (deal: Deal, order: Order) =>
  deal.reference === order.publicId &&
  deal.currency === "usd" &&
  deal.buyerPaysCents === order.buyerTotalCents &&
  deal.sellerGetsCents === order.sellerNetCents;

async function follow(payment: Payment, deal: Deal) {
  const ref = payment.providerRef;
  // a deal cancelled after the buyer paid goes back to looking like a new one
  const reverted = deal.draft && (payment.status === "succeeded" || deal.paymentSent || Boolean(payment.deal?.paymentSent));
  const gone = deal.cancelled || deal.returned || reverted;
  const unpaid = payment.status === "created" || payment.status === "failed";
  let order = await orderById(payment.orderId);

  if (unpaid && deal.secured && !gone) {
    if (!asAgreed(deal, order)) {
      if (!payment.deal?.secured) await audit(null, "payment.rejected", order.id, { provider: "escrowcom", ref, reason: "The deal on Escrow.com is not the one agreed here." });
      return;
    }
    const result = await markPaid(order.id, "escrowcom", ref, deal.buyerPaysCents);
    if (result.refund) await refundPayment("escrowcom", ref, deal.buyerPaysCents, order.id);
    order = await orderById(order.id);
  } else if (unpaid && !(heldElsewhere(order) && order.status === "awaiting_payment")) {
    // paid another way, or closed: nobody should be able to pay this deal any more
    if (!gone) await cancelDeal(ref, "The order was closed.");
    await db.update(payments).set({ status: "failed" }).where(eq(payments.id, payment.id));
    return;
  }

  if (!heldElsewhere(order) || !ACTIVE.includes(order.status)) return;
  if (order.status === "awaiting_payment" && deal.paymentSent && !gone) {
    if (deal.buyer.needsDetails) await askForDetails(order.id, order.buyerId);
    if (deal.seller.needsDetails || !deal.bankChosen) await askForDetails(order.id, order.sellerId);
  }
  if (gone) return closeHeld(order.id, "returned");
  if (deal.accepted) return closeHeld(order.id, "accepted");
  if (deal.shipped && (order.status === "funded" || order.status === "transferring")) order = await markHandedOver(order.id, order.sellerId);
  if (deal.received) await startHeldCheck(order.id);
  if (deal.rejected && order.status === "inspecting") {
    await openDispute(order.id, order.buyerId, "Rejected on Escrow.com", "The buyer rejected the account on Escrow.com.");
  }
}

// Our fee must not hold up the deal, so a failure here is noted and tried again at the next look.
async function routeFee(payment: Payment, deal: Deal) {
  if (deal.feeBankChosen || !deal.secured || deal.rejected || deal.cancelled || deal.returned) return;
  try {
    deal.feeBankChosen = await chooseFeeBank(payment.providerRef);
  } catch (err) {
    if (!payment.deal?.secured) await audit(null, "escrowcom.fee_bank_failed", payment.orderId, { ref: payment.providerRef, error: String(err).slice(0, 300) });
  }
}

// The same goes for the paperwork.
async function followAgreement(payment: Payment, deal: Deal) {
  const order = await orderById(payment.orderId);
  if (!heldElsewhere(order) || !ACTIVE.includes(order.status)) return;
  try {
    if (deal.paymentSent || deal.secured) {
      for (const userId of [order.buyerId, order.sellerId]) await askToSign(order, userId);
    }
    await sendAgreement(order, payment.providerRef, deal);
  } catch (err) {
    await audit(null, "escrowcom.agreement_failed", order.id, { ref: payment.providerRef, error: String(err).slice(0, 300) });
  }
}

// paid deals whose fee has no bank account to go to yet
export const feeWaiting = and(
  eq(payments.provider, "escrowcom"),
  eq(payments.status, "succeeded"),
  sql`${payments.deal}->>'feeBankChosen' = 'false'`,
  sql`${payments.deal}->>'rejected' = 'false'`,
);

export async function syncDeal(ref: string) {
  const [payment] = await db.select().from(payments).where(and(eq(payments.providerRef, ref), eq(payments.provider, "escrowcom")));
  if (!payment) return null;
  const deal = await fetchDeal(ref, payment.deal);
  try {
    await follow(payment, deal);
  } catch (err) {
    // a webhook and a page view can arrive together; the second one finds the work done
    if (!(err instanceof EscrowError)) throw err;
  }
  await routeFee(payment, deal);
  await followAgreement(payment, deal);
  await db.update(payments).set({ deal, updatedAt: new Date() }).where(eq(payments.id, payment.id));
  return deal;
}

// For page views and timers: a problem at Escrow.com is noted, not shown as a broken page.
export async function refreshDeal(payment: Payment, maxAgeSec: number) {
  if (Date.now() - payment.updatedAt.getTime() < maxAgeSec * 1000) return payment.deal;
  try {
    return await syncDeal(payment.providerRef);
  } catch (err) {
    await db.update(payments).set({ updatedAt: new Date() }).where(eq(payments.id, payment.id));
    await audit(null, "escrowcom.sync_failed", payment.orderId, { ref: payment.providerRef, error: String(err).slice(0, 300) });
    return payment.deal;
  }
}

async function cancelThere(ref: string, orderId: string, reason: string) {
  try {
    await cancelDeal(ref, reason);
  } catch (err) {
    if (!(err instanceof EscrowComError)) throw err;
    await audit(null, "escrowcom.cancel_failed", orderId, { ref, error: err.message });
    throw new EscrowError("Escrow.com could not cancel this deal. If a payment is already on its way, wait until it arrives.");
  }
}

// Escrow.com first: if it refuses, nothing changes here.
export async function cancelHeld(order: Order, userId: string) {
  if (!canCancel(order, userId)) throw new EscrowError("This order can't be cancelled now. Open a dispute if something is wrong.");
  const payment = await heldPayment(order.id);
  if (!payment) throw new EscrowError("Order not found.");
  await cancelThere(payment.providerRef, order.id, order.status === "funded" ? "The seller did not start the handover in time." : "Cancelled before payment.");
  try {
    await cancelOrder(order.id, userId);
  } catch (err) {
    if (!(err instanceof EscrowError)) throw err;
  }
  await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(and(eq(payments.id, payment.id), eq(payments.status, "created")));
}

export async function decideHeldDispute(order: Order, adminId: string, outcome: "refund" | "release", note: string) {
  if (order.status !== "disputed") throw new EscrowError("This order is not in dispute.");
  const payment = await heldPayment(order.id);
  if (!payment) throw new EscrowError("Order not found.");
  if (outcome === "refund") await cancelThere(payment.providerRef, order.id, note);
  await db
    .update(disputes)
    .set({ status: "resolved", outcome, decidedBy: adminId, decisionNote: note, resolvedAt: new Date() })
    .where(eq(disputes.orderId, order.id));
  for (const u of [order.buyerId, order.sellerId]) {
    await notify(u, { title: "Your dispute was decided", body: note, href: `/orders/${order.publicId}`, email: true });
  }
  if (outcome === "refund") await closeHeld(order.id, "returned");
}

// Does a step on Escrow.com for someone, where our account may. Tells the caller whether the
// person still has to do it there.
export async function stepThere(order: Order, userId: string, ...actions: Parameters<typeof actFor>[2][]) {
  const payment = await heldPayment(order.id);
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!payment || !user) return false;
  let ok = true;
  for (const action of actions) ok &&= await actFor(payment.providerRef, user.email, action);
  await refreshDeal(payment, 0);
  return ok;
}

const SYNC_EVERY_MIN = 10;

// Catches what a missed webhook would have told us, and closes deals nobody paid.
export async function sweepHeld(now = new Date()) {
  if (!provider("escrowcom")) return { synced: 0 };
  const open = await db
    .select({ payment: payments })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(
      and(
        eq(payments.provider, "escrowcom"),
        lt(payments.updatedAt, new Date(now.getTime() - SYNC_EVERY_MIN * 60_000)),
        or(
          eq(payments.status, "created"),
          and(eq(payments.status, "succeeded"), inArray(orders.status, ACTIVE)),
          and(feeWaiting, eq(orders.status, "completed")),
        ),
      ),
    )
    .orderBy(asc(payments.updatedAt))
    .limit(20);

  for (const { payment } of open) {
    const deal = await refreshDeal(payment, 0);
    const order = await orderById(payment.orderId);
    if (order.status !== "awaiting_payment" || order.paymentDueAt > now || deal?.paymentSent || deal?.secured) continue;
    try {
      await cancelThere(payment.providerRef, order.id, "Not paid in time.");
      await closeHeld(order.id, "returned");
    } catch (err) {
      if (!(err instanceof EscrowError)) throw err;
    }
  }
  return { synced: open.length };
}
