"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { listings, orderEvents, orders, payments, reviews, vault } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { unseal } from "@/lib/crypto";
import { isSandbox } from "@/lib/env";
import {
  cancelOrder,
  confirmReceived,
  EscrowError,
  markHandedOver,
  markPaid,
  openDispute,
  startHandover,
  updateCredentials,
  type Order,
} from "@/lib/escrow/orders";
import { refundPayment } from "@/lib/escrow/refunds";
import type { FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { randomToken } from "@/lib/crypto";
import { HANDOVER } from "@/lib/listings/handover";
import { provider } from "@/lib/payments";
import { checkoutSignatureValid, fetchPayment } from "@/lib/payments/razorpay";
import type { Checkout } from "@/lib/payments/types";

async function orderFor(publicId: string, userId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.publicId, publicId));
  if (!order || (order.buyerId !== userId && order.sellerId !== userId)) return null;
  return order;
}

type Attempt<T> = { ok: true; value: T } | { ok: false; message: string };

async function attempt<T>(fn: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    if (err instanceof EscrowError) return { ok: false, message: err.message };
    throw err;
  }
}

const done = (order: Order, message: string): FormState => {
  revalidatePath(`/orders/${order.publicId}`);
  return { ok: true, message };
};

export async function startPayment(id: string, providerName: string): Promise<FormState & { checkout?: Checkout }> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || order.buyerId !== user.id) return { message: "Order not found." };
  if (order.status !== "awaiting_payment") return { message: "This order is not waiting for payment." };
  if (order.paymentDueAt < new Date()) return { message: "The time to pay has run out." };

  const chosen = provider(providerName);
  if (!chosen) return { message: "That payment method is not available." };
  const [listing] = await db.select({ title: listings.title }).from(listings).where(eq(listings.id, order.listingId));

  const checkout = await chosen.checkout(order, listing?.title ?? "Account");
  if (checkout.kind === "razorpay") {
    await db
      .insert(payments)
      .values({ orderId: order.id, provider: "razorpay", providerRef: checkout.orderId, amountCents: order.buyerTotalCents })
      .onConflictDoNothing();
    return { checkout };
  }
  redirect(checkout.url);
}

export async function confirmRazorpay(id: string, rpOrderId: string, paymentId: string, signature: string): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || order.buyerId !== user.id) return { message: "Order not found." };

  const [created] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.providerRef, rpOrderId), eq(payments.orderId, order.id)));
  if (!created || !checkoutSignatureValid(rpOrderId, paymentId, signature)) return { message: "We could not verify that payment." };

  const payment = await fetchPayment(paymentId);
  if (payment.order_id !== rpOrderId || !["captured", "authorized"].includes(payment.status)) {
    return { message: "The payment is not complete yet. We will update the order when Razorpay confirms it." };
  }
  const result = await attempt(() => markPaid(order.id, "razorpay", paymentId, Number(payment.amount)));
  if (!result.ok) return { message: result.message };
  if (result.value.refund) await refundPayment("razorpay", paymentId, Number(payment.amount), order.id);
  return done(order, "Payment received.");
}

// Test mode only: stands in for the card form.
export async function payInSandbox(id: string) {
  if (!isSandbox()) redirect(`/orders/${id}`);
  const user = await requireUser(`/pay/test/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || order.buyerId !== user.id) redirect("/account/orders");
  const result = await attempt(() => markPaid(order.id, "sandbox", `sbx_${randomToken(12)}`, order.buyerTotalCents));
  if (!result.ok) redirect(`/orders/${id}?error=${encodeURIComponent(result.message)}`);
  redirect(`/orders/${id}?paid=1`);
}

export async function beginHandover(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const [listing] = await db.select({ platform: listings.platform }).from(listings).where(eq(listings.id, order.listingId));
  const result = await attempt(() => startHandover(order.id, user.id, String(form.get("credentials") ?? "").slice(0, 4000), listing!.platform));
  return result.ok ? done(order, "Handover started. The buyer has been told.") : { message: result.message };
}

export async function replaceCredentials(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const text = String(form.get("credentials") ?? "").slice(0, 4000);
  if (text.trim().length < 6) return { message: "Add the login details." };
  const result = await attempt(() => updateCredentials(order.id, user.id, text));
  return result.ok ? done(order, "Updated.") : { message: result.message };
}

// The only way to read the sealed login details. Every read is logged.
export async function revealCredentials(id: string): Promise<{ text?: string; message?: string }> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || order.buyerId !== user.id) return { message: "Only the buyer can open this." };
  if (!["transferring", "inspecting", "disputed"].includes(order.status)) return { message: "The details are not available at this stage." };
  const [row] = await db.select().from(vault).where(eq(vault.orderId, order.id));
  if (!row) return { message: "The seller has not added login details." };
  await db.insert(orderEvents).values({ orderId: order.id, actorId: user.id, kind: "credentials_viewed" });
  await audit(user.id, "vault.reveal", order.publicId, undefined, await clientIp());
  return { text: unseal(row.sealed, `order:${order.id}`) };
}

export async function handedOver(id: string): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const result = await attempt(() => markHandedOver(order.id, user.id));
  return result.ok ? done(order, "Marked as handed over. The buyer has 72 hours to check it.") : { message: result.message };
}

export async function confirmAccount(id: string): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const result = await attempt(() => confirmReceived(order.id, user.id));
  return result.ok ? done(order, "Confirmed. The seller has been paid.") : { message: result.message };
}

export async function cancel(id: string): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const result = await attempt(() => cancelOrder(order.id, user.id));
  if (!result.ok) return { message: result.message };
  const { payment } = result.value;
  if (payment) await refundPayment(payment.provider, payment.providerRef, order.buyerTotalCents, order.id);
  return done(order, payment ? "Cancelled. Your payment is being refunded." : "Order cancelled.");
}

const disputeSchema = z.object({
  reason: z.enum(["not_as_described", "no_access", "taken_back", "seller_unresponsive", "buyer_unresponsive", "other"]),
  details: z.string().trim().min(20, "Describe what happened in at least 20 characters.").max(3000),
});

const REASONS: Record<string, string> = {
  not_as_described: "Not as described",
  no_access: "No access to the account",
  taken_back: "Account taken back",
  seller_unresponsive: "Seller not responding",
  buyer_unresponsive: "Buyer not responding",
  other: "Other",
};

export async function dispute(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order) return { message: "Order not found." };
  const parsed = disputeSchema.safeParse({ reason: form.get("reason"), details: form.get("details") });
  if (!parsed.success) return { errors: { details: parsed.error.issues[0]!.message } };
  const result = await attempt(() => openDispute(order.id, user.id, REASONS[parsed.data.reason]!, parsed.data.details));
  return result.ok ? done(order, "Dispute opened. The money stays in escrow while we look at it.") : { message: result.message };
}

export async function tickStep(id: string, key: string) {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || !["transferring", "inspecting"].includes(order.status)) return;
  const [listing] = await db.select({ platform: listings.platform }).from(listings).where(eq(listings.id, order.listingId));
  const step = HANDOVER[listing!.platform].find((s) => s.key === key);
  if (!step || (step.who === "buyer") !== (user.id === order.buyerId)) return;
  const checklist = { ...order.checklist, [key]: !order.checklist[key] };
  await db.update(orders).set({ checklist }).where(eq(orders.id, order.id));
  revalidatePath(`/orders/${id}`);
}

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().trim().max(1000).default(""),
});

export async function review(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/orders/${id}`);
  const order = await orderFor(id, user.id);
  if (!order || order.status !== "completed") return { message: "You can review once the order is complete." };
  const parsed = reviewSchema.safeParse({ rating: form.get("rating"), body: form.get("body") ?? "" });
  if (!parsed.success) return { message: "Pick a rating from 1 to 5." };
  const subjectId = user.id === order.buyerId ? order.sellerId : order.buyerId;
  const inserted = await db
    .insert(reviews)
    .values({ orderId: order.id, authorId: user.id, subjectId, ...parsed.data })
    .onConflictDoNothing()
    .returning();
  return inserted.length ? done(order, "Thanks for the review.") : { message: "You already reviewed this order." };
}
