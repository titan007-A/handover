import { desc, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { db } from "@/db";
import { listings, PLATFORMS } from "@/db/schema";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env().APP_URL;
  const live = await db
    .select({ publicId: listings.publicId, updatedAt: listings.updatedAt })
    .from(listings)
    .where(eq(listings.status, "live"))
    .orderBy(desc(listings.updatedAt))
    .limit(5000);
  const pages = ["", "/create", "/market", "/browse", ...PLATFORMS.map((p) => `/${p}`), "/how-it-works", "/fees", "/help", "/terms", "/privacy"];
  return [
    ...pages.map((path) => ({ url: `${base}${path}`, changeFrequency: "daily" as const })),
    ...live.map((l) => ({ url: `${base}/listing/${l.publicId}`, lastModified: l.updatedAt })),
  ];
}
