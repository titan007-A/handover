import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { listings, savedSearches } from "@/db/schema";
import { notify } from "@/lib/notify";
import { parseParams } from "./parse";
import { matches } from "./query";

// Called when a listing goes live: tell everyone whose saved search it matches.
export async function alertSavedSearches(listingId: string) {
  const [listing] = await db
    .select({ sellerId: listings.sellerId, title: listings.title, publicId: listings.publicId })
    .from(listings)
    .where(eq(listings.id, listingId));
  if (!listing) return;

  const saved = await db
    .select()
    .from(savedSearches)
    .where(and(eq(savedSearches.alerts, true), ne(savedSearches.userId, listing.sellerId)));

  const told = new Set<string>();
  for (const s of saved) {
    if (told.has(s.userId)) continue;
    const query = parseParams(Object.fromEntries(new URLSearchParams(s.query)));
    if (!(await matches(query, listingId))) continue;
    told.add(s.userId);
    await notify(s.userId, {
      title: "New listing for a saved search",
      body: listing.title,
      href: `/listing/${listing.publicId}`,
      email: true,
    });
    await db.update(savedSearches).set({ lastAlertAt: new Date() }).where(eq(savedSearches.id, s.id));
  }
}
