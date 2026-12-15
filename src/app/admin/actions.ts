"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { listings, priceHistory } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/session";
import type { FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { refreshSearchWords } from "@/lib/listings/queries";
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
