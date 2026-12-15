"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { favorites, reports } from "@/db/schema";
import { requireUser, requireVerifiedUser } from "@/lib/auth/session";
import { ChatError, conversationFor } from "@/lib/deals/chat";
import { makeOffer, OfferError } from "@/lib/deals/offers";
import { createOrder, EscrowError } from "@/lib/escrow/orders";
import type { FormState } from "@/lib/form";
import { listingByPublicId } from "@/lib/listings/queries";
import { parseUsd } from "@/lib/money";
import { hit, LIMITS, waitText } from "@/lib/rate-limit";

export async function toggleFavorite(id: string) {
  const user = await requireUser(`/listing/${id}`);
  const listing = await listingByPublicId(id);
  if (!listing) return;
  const removed = await db
    .delete(favorites)
    .where(and(eq(favorites.userId, user.id), eq(favorites.listingId, listing.id)))
    .returning();
  if (removed.length === 0) {
    await db.insert(favorites).values({ userId: user.id, listingId: listing.id, priceAtSaveCents: listing.priceCents }).onConflictDoNothing();
  }
  revalidatePath(`/listing/${id}`);
  revalidatePath("/account/saved");
}

export async function buyNow(id: string, _: FormState): Promise<FormState> {
  const user = await requireVerifiedUser(`/listing/${id}`);
  const listing = await listingByPublicId(id);
  if (!listing) return { message: "Listing not found." };
  let orderId: string;
  try {
    orderId = (await createOrder(listing.id, user.id)).publicId;
  } catch (err) {
    if (err instanceof EscrowError) return { message: err.message };
    throw err;
  }
  redirect(`/orders/${orderId}`);
}

export async function sendOffer(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser(`/listing/${id}`);
  const listing = await listingByPublicId(id);
  if (!listing) return { message: "Listing not found." };
  const amount = parseUsd(String(form.get("amount") ?? ""));
  if (amount === null) return { errors: { amount: "Enter an amount in US dollars." } };

  const limit = await hit(`offer:${user.id}`, LIMITS.offer);
  if (!limit.ok) return { message: `Too many offers. Try again in ${waitText(limit.retryAfterSec)}.` };

  let conversationId: string;
  try {
    conversationId = (await makeOffer(listing.id, user.id, amount)).id;
  } catch (err) {
    if (err instanceof OfferError || err instanceof ChatError) return { errors: { amount: err.message } };
    throw err;
  }
  redirect(`/account/messages/${conversationId}?offer=1`);
}

export async function contactSeller(id: string) {
  const user = await requireVerifiedUser(`/listing/${id}`);
  const listing = await listingByPublicId(id);
  if (!listing || listing.sellerId === user.id) redirect(`/listing/${id}`);
  const convo = await conversationFor(listing.id, user.id);
  redirect(`/account/messages/${convo.id}`);
}

const reportSchema = z.object({
  reason: z.enum(["not_owner", "fake_numbers", "scam", "prohibited", "other"]),
  details: z.string().trim().max(1000).default(""),
});

export async function reportListing(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(`/listing/${id}`);
  const listing = await listingByPublicId(id);
  const parsed = reportSchema.safeParse({ reason: form.get("reason"), details: form.get("details") ?? "" });
  if (!listing || !parsed.success) return { message: "Pick a reason." };
  const limit = await hit(`report:${user.id}`, { limit: 10, windowSec: 86_400 });
  if (!limit.ok) return { message: "You have sent a lot of reports today." };
  await db.insert(reports).values({ reporterId: user.id, listingId: listing.id, ...parsed.data });
  return { ok: true, message: "Thanks. Our team will look at it." };
}
