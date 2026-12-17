import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { disputes, listings, offers, orderEvents, orders, payments, users, vault, type OrderStatus } from "@/db/schema";
import { seal } from "@/lib/crypto";
import { publicId } from "@/lib/ids";
import { dealAmounts, formatUsd } from "@/lib/money";
import { notify } from "@/lib/notify";
import type { ProviderName } from "@/lib/payments/types";
import { post } from "./ledger";

export const PAYMENT_WINDOW_H = 24;
export const SELLER_WINDOW_H = 48;
export const INSPECTION_H = 72;
// bank transfers and ID checks at Escrow.com take longer than a card payment
export const HELD_PAYMENT_WINDOW_H = 72;

export type Order = typeof orders.$inferSelect;
type Note = Parameters<typeof notify>[1];

export class EscrowError extends Error {}

// Escrow.com keeps the money of these orders and pays the seller itself. Our ledger only
// records our fee, and they become paid, complete or refunded when Escrow.com says so.
export const heldElsewhere = (order: Pick<Order, "provider">) => order.provider === "escrowcom";

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000);
const orderLink = (o: Order) => `/orders/${o.publicId}`;

// Runs one state change in a transaction. Notifications are sent only after it commits,
// so nobody gets an email about a change that was rolled back.
async function change<T>(work: (tx: Tx, tell: (userId: string, note: Note) => void) => Promise<T>) {
  const outbox: [string, Note][] = [];
  const result = await db.transaction((tx) => work(tx, (userId, note) => outbox.push([userId, note])));
  for (const [userId, note] of outbox) await notify(userId, note);
  return result;
}

async function lock(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new EscrowError("Order not found.");
  return order;
}

function expect(order: Order, ...states: OrderStatus[]) {
  if (!states.includes(order.status)) throw new EscrowError(`This can't be done while the order is ${order.status.replace("_", " ")}.`);
}

async function setStatus(tx: Tx, order: Order, status: OrderStatus, extra: Partial<Order> = {}) {
  const [row] = await tx
    .update(orders)
    .set({ ...extra, status, updatedAt: new Date() })
    .where(eq(orders.id, order.id))
    .returning();
  return row!;
}

async function log(tx: Tx, orderId: string, actorId: string | null, kind: string, note?: string) {
  await tx.insert(orderEvents).values({ orderId, actorId, kind, note });
}

async function relist(tx: Tx, order: Order) {
  await tx
    .update(listings)
    .set({ status: "live", updatedAt: new Date() })
    .where(and(eq(listings.id, order.listingId), eq(listings.status, "reserved")));
}

export async function createOrder(listingId: string, buyerId: string, opts: { priceCents?: number; offerId?: string } = {}) {
  return change(async (tx, tell) => {
    const [listing] = await tx.select().from(listings).where(eq(listings.id, listingId)).for("update");
    if (!listing || listing.status !== "live") throw new EscrowError("This listing is not available any more.");
    if (listing.sellerId === buyerId) throw new EscrowError("You can't buy your own listing.");

    const amounts = dealAmounts(opts.priceCents ?? listing.priceCents, listing.feePayer);
    const [order] = await tx
      .insert(orders)
      .values({
        publicId: publicId(),
        listingId,
        buyerId,
        sellerId: listing.sellerId,
        offerId: opts.offerId,
        ...amounts,
        paymentDueAt: hoursFromNow(PAYMENT_WINDOW_H),
      })
      .returning();
    await tx.update(listings).set({ status: "reserved", updatedAt: new Date() }).where(eq(listings.id, listingId));
    // other open offers on this listing can't be accepted while it is in a deal
    await tx
      .update(offers)
      .set({ status: "declined", updatedAt: new Date() })
      .where(and(eq(offers.listingId, listingId), eq(offers.status, "open")));
    await log(tx, order!.id, buyerId, "created", `Price ${formatUsd(amounts.priceCents)}`);
    tell(listing.sellerId, {
      title: "A buyer is paying for your listing",
      body: `${listing.title}: ${formatUsd(amounts.priceCents)}. The buyer has ${PAYMENT_WINDOW_H} hours to pay into escrow.`,
      href: orderLink(order!),
      email: true,
    });
    return order!;
  });
}

// The buyer opened a checkout at Escrow.com. From here on this order is paid there or not at all.
export async function beginHeldCheckout(orderId: string, providerRef: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    expect(order, "awaiting_payment");
    const [known] = await tx.select().from(payments).where(eq(payments.providerRef, providerRef));
    if (known && known.orderId !== orderId) throw new EscrowError("This Escrow.com deal belongs to another order.");
    if (known) return order;
    await tx.insert(payments).values({ orderId, provider: "escrowcom", providerRef, amountCents: order.buyerTotalCents });
    const due = hoursFromNow(HELD_PAYMENT_WINDOW_H);
    const next = await setStatus(tx, order, "awaiting_payment", { provider: "escrowcom", paymentDueAt: due > order.paymentDueAt ? due : order.paymentDueAt });
    await log(tx, orderId, order.buyerId, "checkout_opened");
    tell(order.sellerId, {
      title: "The buyer is paying through Escrow.com",
      body: "Escrow.com holds the money and pays you directly. Sign in there with the email of your Handover account, fill in your details and choose your bank account. The payment only clears once you have. Then sign the sale agreement in your deal room.",
      href: orderLink(order),
      email: true,
    });
    return next;
  });
}

// Called by payment webhooks and the sandbox. Safe to call twice with the same reference.
// Returns refund: true when money arrived for an order that is no longer waiting for it.
export async function markPaid(orderId: string, provider: ProviderName, providerRef: string, amountCents: number) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    const [seen] = await tx.select().from(payments).where(eq(payments.providerRef, providerRef));
    if (seen?.status === "succeeded" || seen?.status === "refunded") return { order, refund: false, duplicate: true };
    if (amountCents !== order.buyerTotalCents) throw new EscrowError(`Paid ${amountCents}, expected ${order.buyerTotalCents}.`);

    const values = { orderId, provider, providerRef, amountCents, status: "succeeded" as const, updatedAt: new Date() };
    if (seen) await tx.update(payments).set(values).where(eq(payments.id, seen.id));
    else await tx.insert(payments).values(values);
    const held = provider === "escrowcom";
    if (!held) {
      await post(tx, "payment received", [
        { account: "gateway", amountCents: -amountCents },
        { account: "escrow", amountCents },
      ], { orderId });
    }

    if (order.status !== "awaiting_payment") {
      if (!held) {
        await post(tx, "late payment returned", [
          { account: "escrow", amountCents: -amountCents },
          { account: "gateway", amountCents },
        ], { orderId });
      }
      await tx.update(payments).set({ status: "refunded" }).where(eq(payments.providerRef, providerRef));
      await log(tx, orderId, null, "late_payment_refunded", "Payment arrived after the order closed and is being returned.");
      return { order, refund: true, duplicate: false };
    }

    const funded = await setStatus(tx, order, "funded", { provider, fundedAt: new Date(), sellerDueAt: hoursFromNow(SELLER_WINDOW_H) });
    await log(tx, orderId, null, "funded", `${formatUsd(amountCents)} held ${held ? "by Escrow.com" : "in escrow"}`);
    tell(order.sellerId, {
      title: "Payment is in escrow: start the handover",
      body: `The buyer paid ${formatUsd(amountCents)}. Start the handover within ${SELLER_WINDOW_H} hours.`,
      href: orderLink(order),
      email: true,
    });
    tell(order.buyerId, { title: "Payment received", body: `Your money is held ${held ? "by Escrow.com" : "in escrow"} until you confirm the account.`, href: orderLink(order) });
    return { order: funded, refund: false, duplicate: false };
  });
}

export async function startHandover(orderId: string, sellerId: string, credentials: string, platform: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.sellerId !== sellerId) throw new EscrowError("Only the seller can do this.");
    expect(order, "funded");
    const text = credentials.trim();
    if (platform !== "youtube" && text.length < 6) throw new EscrowError("Add the login details for the account.");
    if (text) {
      await tx
        .insert(vault)
        .values({ orderId, sealed: seal(text, `order:${orderId}`) })
        .onConflictDoUpdate({ target: vault.orderId, set: { sealed: seal(text, `order:${orderId}`), updatedAt: new Date() } });
    }
    const next = await setStatus(tx, order, "transferring", { transferStartedAt: new Date() });
    await log(tx, orderId, sellerId, "handover_started");
    tell(order.buyerId, {
      title: "The seller started the handover",
      body: platform === "youtube" ? "Accept the manager invite from YouTube, then follow the checklist." : "Login details are waiting in your deal room.",
      href: orderLink(order),
      email: true,
    });
    return next;
  });
}

export async function updateCredentials(orderId: string, sellerId: string, credentials: string) {
  const order = await db.transaction(async (tx) => {
    const o = await lock(tx, orderId);
    if (o.sellerId !== sellerId) throw new EscrowError("Only the seller can do this.");
    expect(o, "transferring", "inspecting", "disputed");
    const sealed = seal(credentials.trim(), `order:${orderId}`);
    await tx.insert(vault).values({ orderId, sealed }).onConflictDoUpdate({ target: vault.orderId, set: { sealed, updatedAt: new Date() } });
    await log(tx, orderId, sellerId, "credentials_updated");
    return o;
  });
  await notify(order.buyerId, { title: "The seller updated the login details", href: orderLink(order) });
}

export async function markHandedOver(orderId: string, sellerId: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.sellerId !== sellerId) throw new EscrowError("Only the seller can do this.");
    // at Escrow.com the seller can mark the account as sent without our first step
    expect(order, "transferring", ...(heldElsewhere(order) ? (["funded"] as const) : []));
    const next = await setStatus(tx, order, "inspecting", {
      transferStartedAt: order.transferStartedAt ?? new Date(),
      inspectionEndsAt: hoursFromNow(INSPECTION_H),
    });
    await log(tx, orderId, sellerId, "handed_over");
    tell(order.buyerId, {
      title: "Check the account and confirm",
      body: heldElsewhere(order)
        ? "The seller says the handover is done. Check the account, then accept or reject it on Escrow.com."
        : `The seller says the handover is done. You have ${INSPECTION_H} hours to confirm or open a dispute; after that the payment is released.`,
      href: orderLink(order),
      email: true,
    });
    return next;
  });
}

async function release(tx: Tx, order: Order, actorId: string | null, kind: string, tell: (u: string, n: Note) => void) {
  const held = heldElsewhere(order);
  const fee = order.buyerTotalCents - order.sellerNetCents;
  if (held) {
    await post(tx, "fee from Escrow.com", [
      { account: "gateway", amountCents: -fee },
      { account: "fees", amountCents: fee },
    ], { orderId: order.id });
  } else {
    await post(tx, "released to seller", [
      { account: "escrow", amountCents: -order.buyerTotalCents },
      { account: "wallet", userId: order.sellerId, amountCents: order.sellerNetCents },
      { account: "fees", amountCents: fee },
    ], { orderId: order.id });
  }
  const done = await setStatus(tx, order, "completed", { closedAt: new Date() });
  await tx.update(listings).set({ status: "sold", soldAt: new Date(), updatedAt: new Date() }).where(eq(listings.id, order.listingId));
  await log(tx, order.id, actorId, kind);
  tell(order.sellerId, held
    ? { title: "The buyer accepted: Escrow.com is paying you", body: "The money goes to the bank account you chose on Escrow.com.", href: orderLink(order), email: true }
    : {
        title: "Payment released to your wallet",
        body: `${formatUsd(order.sellerNetCents)} is in your wallet and can be withdrawn.`,
        href: "/account/wallet",
        email: true,
      });
  tell(order.buyerId, { title: "Deal complete", body: "Thanks for buying through escrow. You can leave a review for the seller.", href: orderLink(order) });
  return done;
}

export async function confirmReceived(orderId: string, buyerId: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.buyerId !== buyerId) throw new EscrowError("Only the buyer can do this.");
    if (heldElsewhere(order)) throw new EscrowError("Accept the account on Escrow.com. That is what pays the seller.");
    expect(order, "transferring", "inspecting");
    return release(tx, order, buyerId, "confirmed", tell);
  });
}

async function refund(tx: Tx, order: Order, actorId: string | null, kind: string, note?: string) {
  if (!heldElsewhere(order)) {
    await post(tx, "refunded to buyer", [
      { account: "escrow", amountCents: -order.buyerTotalCents },
      { account: "gateway", amountCents: order.buyerTotalCents },
    ], { orderId: order.id });
  }
  const [payment] = await tx
    .update(payments)
    .set({ status: "refunded", updatedAt: new Date() })
    .where(and(eq(payments.orderId, order.id), eq(payments.status, "succeeded")))
    .returning();
  const done = await setStatus(tx, order, "refunded", { closedAt: new Date() });
  await relist(tx, order);
  await log(tx, order.id, actorId, kind, note);
  return { order: done, payment: payment ?? null };
}

// Escrow.com closed the deal: follow it, whatever state we were in.
export async function closeHeld(orderId: string, end: "accepted" | "returned") {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (!heldElsewhere(order) || !ACTIVE.includes(order.status)) return order;

    if (order.status === "awaiting_payment") {
      if (end === "accepted") return order;
      const done = await setStatus(tx, order, "cancelled", { closedAt: new Date() });
      await tx.update(payments).set({ status: "failed", updatedAt: new Date() }).where(and(eq(payments.orderId, orderId), eq(payments.status, "created")));
      await relist(tx, order);
      await log(tx, orderId, null, "cancelled");
      for (const u of [order.buyerId, order.sellerId]) tell(u, { title: "The deal was cancelled on Escrow.com", href: orderLink(order) });
      return done;
    }

    await tx
      .update(disputes)
      .set({ status: "resolved", outcome: end === "accepted" ? "release" : "refund", decisionNote: "Settled on Escrow.com.", resolvedAt: new Date() })
      .where(and(eq(disputes.orderId, orderId), eq(disputes.status, "open")));
    if (end === "accepted") return release(tx, order, null, "held_released", tell);
    const { order: done } = await refund(tx, order, null, "held_refunded");
    for (const u of [order.buyerId, order.sellerId]) {
      tell(u, { title: "Escrow.com is refunding the buyer", body: "The deal is closed.", href: orderLink(order), email: true });
    }
    return done;
  });
}

// The buyer marked the account as received on Escrow.com, which starts their check period.
export async function startHeldCheck(orderId: string) {
  return change(async (tx) => {
    const order = await lock(tx, orderId);
    if (order.status !== "inspecting") return;
    const [seen] = await tx.select({ id: orderEvents.id }).from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.kind, "held_received")));
    if (seen) return;
    await setStatus(tx, order, "inspecting", { inspectionEndsAt: hoursFromNow(INSPECTION_H), remindersSent: 0 });
    await log(tx, orderId, order.buyerId, "held_received");
  });
}

// The payment is on its way, but Escrow.com wants something from this person before it clears.
export async function askForDetails(orderId: string, userId: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.status !== "awaiting_payment") return;
    const [asked] = await tx
      .select({ id: orderEvents.id })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.kind, "held_details"), eq(orderEvents.actorId, userId)));
    if (asked) return;
    await log(tx, orderId, userId, "held_details");
    tell(userId, {
      title: "Escrow.com needs something from you",
      body: userId === order.buyerId
        ? "Your payment is on its way, but it only clears once you have confirmed who you are on Escrow.com. Sign in there with the email of your Handover account."
        : "The buyer's payment is on its way, but it only clears once you have confirmed who you are and chosen a bank account on Escrow.com. Sign in there with the email of your Handover account.",
      href: orderLink(order),
      email: true,
    });
  });
}

// Before payment either side can walk away. After payment the buyer can cancel only if the
// seller missed the handover deadline.
export function canCancel(order: Order, userId: string) {
  if (order.status === "awaiting_payment") return true;
  return order.status === "funded" && userId === order.buyerId && Boolean(order.sellerDueAt && order.sellerDueAt < new Date());
}

export async function cancelOrder(orderId: string, userId: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.buyerId !== userId && order.sellerId !== userId) throw new EscrowError("Order not found.");
    if (!canCancel(order, userId)) throw new EscrowError("This order can't be cancelled now. Open a dispute if something is wrong.");
    const other = userId === order.buyerId ? order.sellerId : order.buyerId;

    if (order.status === "awaiting_payment") {
      const done = await setStatus(tx, order, "cancelled", { closedAt: new Date() });
      await relist(tx, order);
      await log(tx, orderId, userId, "cancelled");
      tell(other, { title: "An order was cancelled", body: "It was cancelled before payment.", href: orderLink(order) });
      return { order: done, payment: null };
    }
    const result = await refund(tx, order, userId, "cancelled_seller_late", "The seller did not start the handover in time.");
    tell(order.sellerId, { title: "Order cancelled: handover not started in time", href: orderLink(order), email: true });
    return result;
  });
}

export async function openDispute(orderId: string, userId: string, reason: string, details: string) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    if (order.buyerId !== userId && order.sellerId !== userId) throw new EscrowError("Order not found.");
    expect(order, "funded", "transferring", "inspecting");
    await tx.insert(disputes).values({ orderId, openedBy: userId, reason, details });
    const next = await setStatus(tx, order, "disputed");
    await log(tx, orderId, userId, "dispute_opened", reason);
    const other = userId === order.buyerId ? order.sellerId : order.buyerId;
    tell(other, { title: "A dispute was opened on your order", body: "The payment stays in escrow while our team looks at it.", href: orderLink(order), email: true });
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
    for (const a of admins) tell(a.id, { title: "New dispute", body: reason, href: `/admin/disputes` });
    return next;
  });
}

export type Outcome = "refund" | "release" | "split";

export async function resolveDispute(orderId: string, adminId: string, outcome: Outcome, note: string, buyerShareCents = 0) {
  return change(async (tx, tell) => {
    const order = await lock(tx, orderId);
    expect(order, "disputed");
    if (heldElsewhere(order)) throw new EscrowError("Escrow.com holds this money, so it can't be moved here.");
    let payment = null;
    let result: Order;

    if (outcome === "refund") {
      ({ order: result, payment } = await refund(tx, order, adminId, "dispute_refund", note));
    } else if (outcome === "release") {
      result = await release(tx, order, adminId, "dispute_release", tell);
    } else {
      if (!Number.isSafeInteger(buyerShareCents) || buyerShareCents <= 0 || buyerShareCents >= order.buyerTotalCents) {
        throw new EscrowError("The buyer's share has to be between zero and the amount paid.");
      }
      // no fee is kept on a split: the buyer gets their share back, the seller the rest
      await post(tx, "dispute split", [
        { account: "escrow", amountCents: -order.buyerTotalCents },
        { account: "gateway", amountCents: buyerShareCents },
        { account: "wallet", userId: order.sellerId, amountCents: order.buyerTotalCents - buyerShareCents },
      ], { orderId });
      [payment] = await tx.select().from(payments).where(and(eq(payments.orderId, orderId), eq(payments.status, "succeeded")));
      result = await setStatus(tx, order, "completed", { closedAt: new Date() });
      await tx.update(listings).set({ status: "sold", soldAt: new Date() }).where(eq(listings.id, order.listingId));
      await log(tx, orderId, adminId, "dispute_split", note);
    }

    await tx
      .update(disputes)
      .set({ status: "resolved", outcome, buyerShareCents: outcome === "split" ? buyerShareCents : null, decidedBy: adminId, decisionNote: note, resolvedAt: new Date() })
      .where(eq(disputes.orderId, orderId));
    for (const u of [order.buyerId, order.sellerId]) {
      tell(u, { title: "Your dispute was decided", body: note, href: orderLink(order), email: true });
    }
    return { order: result, payment, refundCents: outcome === "refund" ? order.buyerTotalCents : outcome === "split" ? buyerShareCents : 0 };
  });
}

const heldHere = sql`${orders.provider} is distinct from 'escrowcom'`;

// Run by the cron job: close unpaid orders, release after the inspection window, send reminders.
// Orders held by Escrow.com are closed in held.ts instead.
export async function sweep(now = new Date()) {
  const expired = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "awaiting_payment"), lt(orders.paymentDueAt, now), heldHere));
  for (const { id } of expired) {
    await change(async (tx, tell) => {
      const order = await lock(tx, id);
      if (order.status !== "awaiting_payment") return;
      await setStatus(tx, order, "cancelled", { closedAt: now });
      await relist(tx, order);
      await log(tx, id, null, "payment_expired");
      tell(order.buyerId, { title: "Your order expired", body: "It was not paid in time, so the listing is back on the market.", href: orderLink(order) });
    });
  }

  const due = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "inspecting"), lt(orders.inspectionEndsAt, now), heldHere));
  for (const { id } of due) {
    await change(async (tx, tell) => {
      const order = await lock(tx, id);
      if (order.status !== "inspecting" || !order.inspectionEndsAt || order.inspectionEndsAt > now) return;
      await release(tx, order, null, "auto_released", tell);
    });
  }

  // reminders at 24 h and 60 h into the inspection window
  const inspecting = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, "inspecting"), lt(orders.remindersSent, 2)));
  for (const order of inspecting) {
    if (!order.inspectionEndsAt) continue;
    const left = (order.inspectionEndsAt.getTime() - now.getTime()) / 3_600_000;
    const due = left <= 12 ? 2 : left <= 48 ? 1 : 0;
    if (due > order.remindersSent) {
      await db.update(orders).set({ remindersSent: due }).where(eq(orders.id, order.id));
      await notify(order.buyerId, {
        title: `Confirm your order: ${Math.max(1, Math.round(left))} hours left`,
        body: "If the account is not what was promised, open a dispute before the time runs out.",
        href: orderLink(order),
        email: true,
      });
    }
  }

  return { expired: expired.length, released: due.length };
}

export const ACTIVE: OrderStatus[] = ["awaiting_payment", "funded", "transferring", "inspecting", "disputed"];

export async function activeOrderFor(listingId: string) {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.listingId, listingId), inArray(orders.status, ACTIVE)));
  return row ?? null;
}

export async function hasFundedOrder(listingId: string, buyerId: string) {
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.listingId, listingId),
        eq(orders.buyerId, buyerId),
        inArray(orders.status, ["funded", "transferring", "inspecting", "disputed", "completed"]),
      ),
    )
    .limit(1);
  return Boolean(row);
}
