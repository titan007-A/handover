import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agreements, listings, orderEvents, orders, users } from "@/db/schema";
import { env } from "@/lib/env";
import { PLATFORM_RULES } from "@/lib/listings/platforms";
import { notify } from "@/lib/notify";
import { uploadDocument, wantedDocuments, type Deal } from "@/lib/payments/escrowcom";
import { agreementPdf } from "./agreement-pdf";
import { ACTIVE, EscrowError, heldElsewhere, type Order } from "./orders";

// Escrow.com wants a written agreement from the buyer and the seller of a social account.
// Both sign it here, and we hand it in for them: one PDF for both of their document requests.

export type Side = "buyer" | "seller";
export type Signature = { name: string; at: string; ip: string };
export type Sent = { documentId: number; side: Side; version: number; at: string };
export type Terms = {
  order: string;
  title: string;
  platform: string;
  account: string;
  followers: number;
  priceCents: number;
  feeCents: number;
  buyerTotalCents: number;
  sellerNetCents: number;
  buyer: { username: string; email: string };
  seller: { username: string; email: string };
  broker: string;
};

export type Agreement = typeof agreements.$inferSelect;

export const nameSchema = z
  .string()
  .trim()
  .min(3, "Write your full name.")
  .max(80, "That name is too long.")
  .regex(/^[\p{Script=Latin}\p{M}' .’-]+$/u, "Use Latin letters, as in the machine-readable part of a passport.");

export const isAgreement = (type: string) => /agreement/i.test(type);

export async function agreementFor(orderId: string): Promise<Agreement | null> {
  const [row] = await db.select().from(agreements).where(eq(agreements.orderId, orderId));
  return row ?? null;
}

export async function termsOf(order: Order): Promise<Terms> {
  const [listing] = await db.select().from(listings).where(eq(listings.id, order.listingId));
  const person = async (id: string) => (await db.select({ username: users.username, email: users.email }).from(users).where(eq(users.id, id)))[0]!;
  return {
    order: order.publicId,
    title: listing!.title,
    platform: listing!.platform,
    account: PLATFORM_RULES[listing!.platform].profileUrl(listing!.handle),
    followers: listing!.followers,
    priceCents: order.priceCents,
    feeCents: order.feeCents,
    buyerTotalCents: order.buyerTotalCents,
    sellerNetCents: order.sellerNetCents,
    buyer: await person(order.buyerId),
    seller: await person(order.sellerId),
    broker: env().BROKER_NAME,
  };
}

// Answers true once both have signed.
export async function signAgreement(order: Order, userId: string, name: string, ip: string) {
  if (!heldElsewhere(order) || !ACTIVE.includes(order.status)) throw new EscrowError("There is nothing to sign on this order.");
  const side: Side | null = userId === order.buyerId ? "buyer" : userId === order.sellerId ? "seller" : null;
  if (!side) throw new EscrowError("Order not found.");
  const column = side === "buyer" ? "buyerSignature" : "sellerSignature";

  await db.insert(agreements).values({ orderId: order.id, terms: await termsOf(order) }).onConflictDoNothing();
  const row = await db.transaction(async (tx) => {
    const [now] = await tx.select().from(agreements).where(eq(agreements.orderId, order.id)).for("update");
    if (now![column]) throw new EscrowError("You already signed this agreement.");
    const signature: Signature = { name, at: new Date().toISOString(), ip };
    const [next] = await tx
      .update(agreements)
      .set({ [column]: signature, updatedAt: new Date() })
      .where(eq(agreements.orderId, order.id))
      .returning();
    await tx.insert(orderEvents).values({ orderId: order.id, actorId: userId, kind: "agreement_signed" });
    return next!;
  });

  const both = Boolean(row.buyerSignature && row.sellerSignature);
  if (!both) await askToSign(order, side === "buyer" ? order.sellerId : order.buyerId);
  return both;
}

// Once per person and version, however often the deal is looked at.
export async function askToSign(order: Order, userId: string) {
  const row = await agreementFor(order.id);
  if (row?.[userId === order.buyerId ? "buyerSignature" : "sellerSignature"]) return;
  const kind = `agreement_asked_${row?.version ?? 1}`;
  const [asked] = await db
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, order.id), eq(orderEvents.kind, kind), eq(orderEvents.actorId, userId)));
  if (asked) return;
  await db.insert(orderEvents).values({ orderId: order.id, actorId: userId, kind });
  await notify(userId, {
    title: "Sign the sale agreement",
    body: "Escrow.com needs a written agreement from the buyer and the seller before it pays out. Read it and sign it in your deal room; it takes a minute.",
    href: `/orders/${order.publicId}`,
    email: true,
  });
}

// They turned down a copy we sent. A name that does not match the ID is the usual reason, so
// both sign a fresh one.
async function startOver(order: Order, row: Agreement) {
  const [next] = await db
    .update(agreements)
    .set({ version: row.version + 1, buyerSignature: null, sellerSignature: null, updatedAt: new Date() })
    .where(and(eq(agreements.orderId, order.id), eq(agreements.version, row.version)))
    .returning();
  if (!next) return;
  await db.insert(orderEvents).values({ orderId: order.id, kind: "agreement_rejected" });
  for (const userId of [order.buyerId, order.sellerId]) await askToSign(order, userId);
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  for (const a of admins) {
    await notify(a.id, { title: "Escrow.com turned down an agreement", body: `Order ${order.publicId}. Both sides were asked to sign again.`, href: `/admin/orders/${order.publicId}` });
  }
}

// Looks at what Escrow.com still asks for on this deal and hands in the signed agreement.
export async function sendAgreement(order: Order, ref: string, deal: Deal) {
  if (deal.draft && !deal.paymentSent) return;
  if (deal.cancelled || deal.returned) return;
  const wanted = await wantedDocuments(ref);
  let row = await agreementFor(order.id);
  if (!row) {
    if (!wanted.length) return;
    await db.insert(agreements).values({ orderId: order.id, terms: await termsOf(order) }).onConflictDoNothing();
    row = (await agreementFor(order.id))!;
  }
  await db.update(agreements).set({ wanted }).where(eq(agreements.orderId, order.id));

  const known = new Set(row.sent.map((s) => s.documentId));
  const open = wanted.filter((w) => isAgreement(w.type) && (w.from === "buyer" || w.from === "seller") && !known.has(w.id));
  if (!open.length) return;
  if (!row.buyerSignature || !row.sellerSignature) {
    for (const w of open) await askToSign(order, w.from === "buyer" ? order.buyerId : order.sellerId);
    return;
  }
  const { version } = row;
  if (open.some((w) => row.sent.some((s) => s.side === w.from && s.version === version))) return startOver(order, row);

  const pdf = await agreementPdf(row);
  for (const w of open) {
    const side = w.from as Side;
    if (!(await claim(order.id, { documentId: w.id, side, version, at: new Date().toISOString() }))) continue;
    try {
      await uploadDocument(ref, w.id, row.terms[side].email, pdf);
    } catch (err) {
      await unclaim(order.id, w.id);
      throw err;
    }
    await db.insert(orderEvents).values({ orderId: order.id, actorId: side === "buyer" ? order.buyerId : order.sellerId, kind: "agreement_sent" });
  }
  await db.update(agreements).set({ wanted: wanted.filter((w) => !open.includes(w)) }).where(eq(agreements.orderId, order.id));
}

// A webhook and a page view can get here together; only one of them may send a document.
async function claim(orderId: string, entry: Sent) {
  const [row] = await db
    .update(agreements)
    .set({ sent: sql`${agreements.sent} || ${JSON.stringify([entry])}::jsonb`, updatedAt: new Date() })
    .where(and(eq(agreements.orderId, orderId), sql`not ${agreements.sent} @> ${JSON.stringify([{ documentId: entry.documentId }])}::jsonb`))
    .returning({ id: agreements.orderId });
  return Boolean(row);
}

async function unclaim(orderId: string, documentId: number) {
  await db
    .update(agreements)
    .set({ sent: sql`(select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(${agreements.sent}) e where (e->>'documentId')::int <> ${documentId})` })
    .where(eq(agreements.orderId, orderId));
}

export async function agreementOrder(publicId: string, userId: string, admin = false) {
  const [order] = await db.select().from(orders).where(eq(orders.publicId, publicId));
  if (!order || (!admin && order.buyerId !== userId && order.sellerId !== userId)) return null;
  return order;
}
