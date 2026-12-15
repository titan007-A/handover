"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { listings, orders, priceHistory, reports, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { endOtherSessions, requireAdmin } from "@/lib/auth/session";
import { decideHeldDispute } from "@/lib/escrow/held";
import { EscrowError, heldElsewhere, resolveDispute } from "@/lib/escrow/orders";
import { decidePayout, PayoutError } from "@/lib/escrow/payouts";
import { refundPayment } from "@/lib/escrow/refunds";
import type { FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { refreshSearchWords } from "@/lib/listings/queries";
import { parseUsd } from "@/lib/money";
import { notify } from "@/lib/notify";
import { alertSavedSearches } from "@/lib/search/alerts";

export async function approveListing(listingId: string, _: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (form.get("ownership") !== "on") return { message: "Tick the ownership check first." };

  const now = new Date();
  const [row] = await db
    .update(listings)
    .set({ status: "live", liveAt: now, ownershipVerifiedAt: now, rejectReason: null, updatedAt: now })
    .where(and(eq(listings.id, listingId), eq(listings.status, "pending")))
    .returning();
  if (!row) return { message: "This listing is no longer waiting for review." };

  await db.insert(priceHistory).values({ listingId: row.id, priceCents: row.priceCents });
  await refreshSearchWords();
  await audit(admin.id, "listing.approve", row.publicId, undefined, await clientIp());
  await notify(row.sellerId, {
    title: "Your listing is live",
    body: `${row.title} is now on the market. You can remove the verification code from the bio.`,
    href: `/listing/${row.publicId}`,
    email: true,
  });
  await alertSavedSearches(row.id);
  revalidatePath("/admin/queue");
  return { ok: true, message: "Approved." };
}

const rejectSchema = z.string().trim().min(10, "Write a reason the seller can act on.").max(1000);

export async function rejectListing(listingId: string, _: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const reason = rejectSchema.safeParse(form.get("reason"));
  if (!reason.success) return { errors: { reason: reason.error.issues[0]!.message } };

  const [row] = await db
    .update(listings)
    .set({ status: "rejected", rejectReason: reason.data, updatedAt: new Date() })
    .where(and(eq(listings.id, listingId), eq(listings.status, "pending")))
    .returning();
  if (!row) return { message: "This listing is no longer waiting for review." };

  await audit(admin.id, "listing.reject", row.publicId, { reason: reason.data }, await clientIp());
  await notify(row.sellerId, {
    title: "Your listing needs changes",
    body: reason.data,
    href: `/sell/${row.publicId}`,
    email: true,
  });
  revalidatePath("/admin/queue");
  return { ok: true, message: "Sent back to the seller." };
}

const decisionSchema = z.object({
  outcome: z.enum(["refund", "release", "split"]),
  note: z.string().trim().min(10, "Explain the decision to both sides.").max(2000),
});

export async function decideDispute(orderPublicId: string, _: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = decisionSchema.safeParse({ outcome: form.get("outcome"), note: form.get("note") });
  if (!parsed.success) return { errors: { note: parsed.error.issues[0]!.message } };
  const { outcome, note } = parsed.data;
  const share = outcome === "split" ? parseUsd(String(form.get("share") ?? "")) : 0;
  if (share === null) return { errors: { share: "Enter the buyer's share in US dollars." } };

  const [order] = await db.select().from(orders).where(eq(orders.publicId, orderPublicId));
  if (!order) return { message: "Order not found." };
  try {
    if (heldElsewhere(order)) {
      if (outcome === "split") return { message: "Escrow.com can't split a payment. Refund the buyer or side with the seller." };
      await decideHeldDispute(order, admin.id, outcome, note);
    } else {
      const result = await resolveDispute(order.id, admin.id, outcome, note, share);
      if (result.payment && result.refundCents > 0) {
        await refundPayment(result.payment.provider, result.payment.providerRef, result.refundCents, order.id);
      }
    }
  } catch (err) {
    if (err instanceof EscrowError) return { message: err.message };
    throw err;
  }
  await audit(admin.id, "dispute.decide", order.publicId, { outcome, share }, await clientIp());
  revalidatePath(`/admin/orders/${orderPublicId}`);
  return { ok: true, message: "Decided." };
}

export async function settlePayout(payoutId: string, _: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const decision = form.get("decision") === "paid" ? "paid" : "rejected";
  const reference = String(form.get("reference") ?? "").trim().slice(0, 200);
  if (reference.length < 3) return { message: decision === "paid" ? "Add the transfer reference." : "Add a reason for the seller." };
  try {
    await decidePayout(payoutId, admin.id, decision, reference);
  } catch (err) {
    if (err instanceof PayoutError) return { message: err.message };
    throw err;
  }
  await audit(admin.id, `payout.${decision}`, payoutId, { reference }, await clientIp());
  revalidatePath("/admin/payouts");
  return { ok: true };
}

export async function setBan(userId: string, _: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (userId === admin.id) return { message: "You can't ban yourself." };
  const ban = form.get("ban") === "1";
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (ban && reason.length < 5) return { message: "Add a reason." };

  await db.update(users).set(ban ? { bannedAt: new Date(), banReason: reason } : { bannedAt: null, banReason: null }).where(eq(users.id, userId));
  if (ban) {
    await endOtherSessions(userId);
    // a banned seller's live listings come off the market; deals already paid go on
    await db.update(listings).set({ status: "archived", updatedAt: new Date() }).where(and(eq(listings.sellerId, userId), inArray(listings.status, ["live", "pending"])));
  }
  await audit(admin.id, ban ? "user.ban" : "user.unban", userId, { reason }, await clientIp());
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function closeReport(reportId: string, takeDown: boolean) {
  const admin = await requireAdmin();
  const [report] = await db.update(reports).set({ status: "closed" }).where(eq(reports.id, reportId)).returning();
  if (report?.listingId && takeDown) {
    const [row] = await db
      .update(listings)
      .set({ status: "archived", updatedAt: new Date() })
      .where(and(eq(listings.id, report.listingId), inArray(listings.status, ["live", "pending"])))
      .returning();
    if (row) {
      await notify(row.sellerId, { title: "Your listing was taken down", body: "It was reported and did not meet our rules. Reply to support if you think this is wrong.", email: true });
    }
  }
  await audit(admin.id, takeDown ? "report.take_down" : "report.close", reportId, undefined, await clientIp());
  revalidatePath("/admin/reports");
}
