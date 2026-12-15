import { and, asc, avg, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { listingImages, listings, orders, reviews, users } from "@/db/schema";

export type ListingRow = typeof listings.$inferSelect;

export async function listingByPublicId(publicId: string) {
  if (!/^[0-9a-z]{10}$/.test(publicId)) return null;
  const [row] = await db.select().from(listings).where(eq(listings.publicId, publicId));
  return row ?? null;
}

// For pages that change a listing: null unless it belongs to this user.
export async function ownListing(publicId: string, userId: string) {
  const row = await listingByPublicId(publicId);
  return row && row.sellerId === userId ? row : null;
}

export function imagesOf(listingId: string) {
  return db
    .select()
    .from(listingImages)
    .where(eq(listingImages.listingId, listingId))
    .orderBy(asc(listingImages.position), asc(listingImages.createdAt));
}

export async function sellerCard(userId: string) {
  const [user] = await db
    .select({
      username: users.username,
      displayName: users.displayName,
      country: users.country,
      kycStatus: users.kycStatus,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  const [sales] = await db
    .select({ n: count() })
    .from(orders)
    .where(and(eq(orders.sellerId, userId), eq(orders.status, "completed")));
  const [rating] = await db
    .select({ avg: avg(reviews.rating), n: count() })
    .from(reviews)
    .where(eq(reviews.subjectId, userId));
  return {
    ...user!,
    sales: sales?.n ?? 0,
    rating: rating?.avg ? Number(rating.avg) : null,
    reviews: rating?.n ?? 0,
  };
}

export async function refreshSearchWords() {
  await db.execute(sql`select refresh_search_words()`);
}

// What still blocks a draft from going to review; empty when it can be submitted.
export async function missingForReview(listingId: string) {
  const [row] = await db.select().from(listings).where(eq(listings.id, listingId));
  if (!row) return ["listing"];
  const images = await imagesOf(listingId);
  const missing: string[] = [];
  if (row.followers < 100 || row.description.length < 30) missing.push("the account details");
  if (images.length === 0) missing.push("at least one proof screenshot");
  return missing;
}
