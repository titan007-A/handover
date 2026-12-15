"use server";

import { and, count, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { favorites, listingImages, listings, PLATFORMS, priceHistory, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireVerifiedUser } from "@/lib/auth/session";
import { fail, parseForm, type FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { publicId, verifyCode } from "@/lib/ids";
import { liveEditSchema, listingSchema } from "@/lib/listings/form";
import { parseAccount, platformLabel } from "@/lib/listings/platforms";
import { missingForReview, ownListing, refreshSearchWords } from "@/lib/listings/queries";
import { formatUsd } from "@/lib/money";
import { notify } from "@/lib/notify";
import { hit, LIMITS, waitText } from "@/lib/rate-limit";
import { removeImage, storeImage, UploadError } from "@/lib/storage";

const MAX_IMAGES = 8;
const EDITABLE = ["draft", "rejected"] as const;

const startSchema = z.object({
  platform: z.enum(PLATFORMS, { message: "Pick a platform." }),
  account: z.string().trim().min(1, "Paste the profile link or @handle.").max(200),
});

export async function startListing(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser("/sell");
  const { data, errors } = parseForm(startSchema, form);
  if (!data) return fail(form, errors);

  const account = parseAccount(data.platform, data.account);
  if (!account) {
    return fail(form, { account: `That doesn't look like a ${platformLabel(data.platform)} profile link or handle.` });
  }

  const [existing] = await db
    .select({ publicId: listings.publicId, sellerId: listings.sellerId, status: listings.status })
    .from(listings)
    .where(
      and(
        eq(listings.platform, data.platform),
        eq(listings.handle, account.handle),
        inArray(listings.status, ["draft", "pending", "live", "reserved"]),
      ),
    );
  if (existing?.sellerId === user.id) redirect(`/sell/${existing.publicId}`);
  if (existing && existing.status !== "draft") {
    return fail(form, { account: "This account is already listed. If it is yours, contact support." });
  }

  const limit = await hit(`listing:${user.id}`, LIMITS.listing);
  if (!limit.ok) return fail(form, {}, `You have started a lot of listings today. Try again in ${waitText(limit.retryAfterSec)}.`);

  const id = publicId();
  await db.insert(listings).values({
    publicId: id,
    sellerId: user.id,
    platform: data.platform,
    handle: account.handle,
    title: `${platformLabel(data.platform)} account @${account.handle}`,
    niche: "other",
    followers: 0,
    priceCents: 1000,
    verifyCode: verifyCode(),
  });
  await audit(user.id, "listing.start", id, { platform: data.platform, handle: account.handle }, await clientIp());
  redirect(`/sell/${id}`);
}

export async function saveListing(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing) return { message: "Listing not found." };
  if (!(EDITABLE as readonly string[]).includes(listing.status)) {
    return { message: "This listing is under review or live, so its details are locked." };
  }

  const { data, errors } = parseForm(listingSchema, form);
  if (!data) return fail(form, errors, "Some fields need fixing.");

  await db
    .update(listings)
    .set({
      title: data.title,
      niche: data.niche,
      tags: data.tags,
      description: data.description,
      followers: data.followers,
      avgViews: data.avgViews ?? null,
      engagementBp: data.engagement ?? null,
      posts: data.posts ?? null,
      accountYear: data.accountYear ?? null,
      monetized: data.monetized,
      monthlyRevenueCents: data.monthlyRevenue ?? null,
      audienceCountries: data.audienceCountries,
      ogEmail: data.ogEmail,
      priceCents: data.price,
      openToOffers: data.openToOffers,
      minOfferCents: data.openToOffers ? (data.minOffer ?? null) : null,
      feePayer: data.feePayer,
      showHandle: data.showHandle,
      updatedAt: new Date(),
    })
    .where(eq(listings.id, listing.id));

  revalidatePath(`/sell/${id}`);
  return { ok: true, message: "Saved." };
}

export async function uploadProof(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing || !(EDITABLE as readonly string[]).includes(listing.status)) return { message: "You can't add images to this listing now." };

  const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { message: "Choose at least one image." };

  const [row] = await db.select({ n: count() }).from(listingImages).where(eq(listingImages.listingId, listing.id));
  const n = row?.n ?? 0;
  if (n + files.length > MAX_IMAGES) return { message: `A listing can have up to ${MAX_IMAGES} images.` };

  const limit = await hit(`upload:${user.id}`, LIMITS.upload);
  if (!limit.ok) return { message: `Too many uploads. Try again in ${waitText(limit.retryAfterSec)}.` };

  try {
    let position = n;
    for (const file of files) {
      const stored = await storeImage(file, `listings/${listing.publicId}`);
      await db.insert(listingImages).values({ listingId: listing.id, ...stored, position: position++ });
    }
  } catch (err) {
    if (err instanceof UploadError) return { message: err.message };
    throw err;
  }
  revalidatePath(`/sell/${id}`);
  return { ok: true, message: files.length === 1 ? "Image added." : `${files.length} images added.` };
}

export async function removeProof(id: string, imageId: string) {
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing || !(EDITABLE as readonly string[]).includes(listing.status)) return;
  const [image] = await db
    .delete(listingImages)
    .where(and(eq(listingImages.id, imageId), eq(listingImages.listingId, listing.id)))
    .returning();
  if (image) await removeImage(image.key);
  revalidatePath(`/sell/${id}`);
}

export async function submitListing(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing || !(EDITABLE as readonly string[]).includes(listing.status)) return { message: "This listing can't be submitted." };
  if (form.get("confirm") !== "on") return { errors: { confirm: "Please confirm you own this account." } };

  const missing = await missingForReview(listing.id);
  if (missing.length) return { message: `Add ${missing.join(" and ")} first.` };

  const [taken] = await db
    .select({ id: listings.id })
    .from(listings)
    .where(
      and(
        eq(listings.platform, listing.platform),
        eq(listings.handle, listing.handle),
        ne(listings.id, listing.id),
        inArray(listings.status, ["pending", "live", "reserved"]),
      ),
    );
  if (taken) return { message: "This account is already listed by someone else. Contact support if it is yours." };

  await db
    .update(listings)
    .set({ status: "pending", submittedAt: new Date(), rejectReason: null, updatedAt: new Date() })
    .where(eq(listings.id, listing.id));
  await audit(user.id, "listing.submit", listing.publicId, undefined, await clientIp());

  const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  for (const admin of admins) {
    await notify(admin.id, { title: "Listing waiting for review", body: listing.title, href: "/admin/queue" });
  }
  redirect(`/account/listings?submitted=${listing.publicId}`);
}

export async function archiveListing(id: string) {
  const user = await requireVerifiedUser("/account/listings");
  const listing = await ownListing(id, user.id);
  if (!listing || !["draft", "pending", "live", "rejected"].includes(listing.status)) return;
  await db.update(listings).set({ status: "archived", updatedAt: new Date() }).where(eq(listings.id, listing.id));
  if (listing.status === "live") await refreshSearchWords();
  await audit(user.id, "listing.archive", listing.publicId);
  revalidatePath("/account/listings");
}

export async function reopenListing(id: string) {
  const user = await requireVerifiedUser("/account/listings");
  const listing = await ownListing(id, user.id);
  if (!listing || listing.status !== "archived") return;
  await db.update(listings).set({ status: "draft", updatedAt: new Date() }).where(eq(listings.id, listing.id));
  redirect(`/sell/${id}`);
}

export async function updateLiveListing(id: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing || listing.status !== "live") return { message: "Only live listings can be changed here." };

  const { data, errors } = parseForm(liveEditSchema, form);
  if (!data) return fail(form, errors);

  const dropped = data.price < listing.priceCents;
  await db.transaction(async (tx) => {
    await tx
      .update(listings)
      .set({
        priceCents: data.price,
        openToOffers: data.openToOffers,
        minOfferCents: data.openToOffers ? (data.minOffer ?? null) : null,
        description: data.description,
        updatedAt: new Date(),
      })
      .where(eq(listings.id, listing.id));
    if (data.price !== listing.priceCents) {
      await tx.insert(priceHistory).values({ listingId: listing.id, priceCents: data.price });
    }
    if (dropped) {
      const watchers = await tx
        .select({ userId: favorites.userId })
        .from(favorites)
        .where(eq(favorites.listingId, listing.id));
      for (const w of watchers) {
        await notify(
          w.userId,
          { title: "Price drop on a saved listing", body: `${listing.title} is now ${formatUsd(data.price)}.`, href: `/listing/${listing.publicId}` },
          tx,
        );
      }
    }
  });

  revalidatePath(`/listing/${id}`);
  return { ok: true, message: dropped ? "Saved. People who saved this listing were told about the lower price." : "Saved." };
}
