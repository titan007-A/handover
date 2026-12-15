import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { favorites, listings, PLATFORMS, savedSearches } from "@/db/schema";
import { Badge, Button, LinkButton, Notice } from "@/components/ui";
import { deleteSavedSearch } from "@/app/browse/actions";
import { requireUser } from "@/lib/auth/session";
import { platformLabel } from "@/lib/listings/platforms";
import { formatCount, formatUsd } from "@/lib/money";
import { parseParams, textOf } from "@/lib/search/parse";
import { toggleFavorite } from "@/app/listing/[id]/actions";
import s from "../account.module.css";

export const metadata = { title: "Saved" };

function describe(query: string) {
  const params = Object.fromEntries(new URLSearchParams(query));
  const q = parseParams(params);
  const text = textOf(q);
  const platform = PLATFORMS.find((p) => p === params.platform);
  return [platform && platformLabel(platform), text].filter(Boolean).join(" · ") || "All accounts";
}

export default async function SavedPage({ searchParams }: { searchParams: Promise<{ added?: string; full?: string }> }) {
  const user = await requireUser("/account/saved");
  const { added, full } = await searchParams;
  const searches = await db.select().from(savedSearches).where(eq(savedSearches.userId, user.id)).orderBy(desc(savedSearches.createdAt));
  const saved = await db
    .select({ listing: listings, priceAtSave: favorites.priceAtSaveCents })
    .from(favorites)
    .innerJoin(listings, eq(listings.id, favorites.listingId))
    .where(eq(favorites.userId, user.id))
    .orderBy(desc(favorites.createdAt));

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Saved</h1>
      </div>
      {added && <Notice tone="ok">Search saved. We will email you when a new account matches it.</Notice>}
      {full && <Notice tone="err">You can keep up to 20 saved searches. Delete one to add another.</Notice>}

      <section className={s.section}>
        <h2>Searches</h2>
        {searches.length === 0 ? (
          <p className="muted">Save a search from the browse page to get an email when new accounts match.</p>
        ) : (
          <div className={s.rows}>
            {searches.map((row) => (
              <div key={row.id} className={s.row}>
                <div>
                  <Link className={s.rowTitle} href={`/browse?${row.query}`}>{describe(row.query)}</Link>
                  <div className={s.rowMeta}>
                    <span>Email alerts on</span>
                    {row.lastAlertAt && <span>last alert {row.lastAlertAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
                  </div>
                </div>
                <form action={deleteSavedSearch.bind(null, row.id)}>
                  <Button type="submit" size="small" variant="ghost">Delete</Button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={s.section}>
        <h2>Accounts</h2>
        {saved.length === 0 ? (
          <div className={s.empty}>
            <p>Press Save on a listing to keep it here and see price drops.</p>
            <LinkButton href="/browse">Browse accounts</LinkButton>
          </div>
        ) : (
          <div className={s.rows}>
            {saved.map(({ listing, priceAtSave }) => (
              <div key={listing.id} className={s.row}>
                <div>
                  <Link className={s.rowTitle} href={`/listing/${listing.publicId}`}>{listing.title}</Link>
                  <div className={s.rowMeta}>
                    <span>{platformLabel(listing.platform)}</span>
                    <span className="mono">{formatCount(listing.followers)}</span>
                    <span className={s.amount}>{formatUsd(listing.priceCents)}</span>
                    {listing.priceCents < priceAtSave && <Badge tone="money">Down from {formatUsd(priceAtSave)}</Badge>}
                    {listing.status !== "live" && <Badge tone="dark">{listing.status === "reserved" ? "In a deal" : listing.status}</Badge>}
                  </div>
                </div>
                <form action={toggleFavorite.bind(null, listing.publicId)}>
                  <Button type="submit" size="small" variant="ghost">Remove</Button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
