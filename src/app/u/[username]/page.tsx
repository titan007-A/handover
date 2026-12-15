import { and, desc, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { reviews, users } from "@/db/schema";
import { CardGrid } from "@/components/market/ListingCard";
import { Badge, Panel } from "@/components/ui";
import { countryName } from "@/lib/listings/countries";
import { sellerCard } from "@/lib/listings/queries";
import { parseParams } from "@/lib/search/parse";
import { search } from "@/lib/search/query";
import a from "@/app/account/account.module.css";

type Props = { params: Promise<{ username: string }> };

async function profile(username: string) {
  if (!/^[a-z0-9_]{3,24}$/i.test(username)) return null;
  const [user] = await db
    .select({ id: users.id, bio: users.bio })
    .from(users)
    .where(and(eq(users.username, username), isNull(users.bannedAt)));
  return user ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  return { title: `${username} on Handover` };
}

export default async function ProfilePage({ params }: Props) {
  const { username } = await params;
  const user = await profile(username);
  if (!user) notFound();
  const card = await sellerCard(user.id);
  const latest = await db
    .select({ rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt, author: users.username })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.authorId))
    .where(eq(reviews.subjectId, user.id))
    .orderBy(desc(reviews.createdAt))
    .limit(20);
  const live = (await search({ ...parseParams({}), sellerId: user.id })).cards;

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <div>
          <span className="kicker">Seller</span>
          <h1>{card.displayName ?? card.username}</h1>
          <div className={a.rowMeta}>
            <span className="mono">@{card.username}</span>
            {card.kycStatus === "verified" && <Badge tone="money">ID verified</Badge>}
            <Badge>{card.sales} sold</Badge>
            {card.rating !== null && <Badge>★ {card.rating.toFixed(1)} from {card.reviews}</Badge>}
            {card.country && <span>{countryName(card.country)}</span>}
            <span>Joined {card.createdAt.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
          </div>
        </div>
      </div>
      {user.bio && <p>{user.bio}</p>}

      <section className={a.section}>
        <h2>For sale</h2>
        {live.length ? <CardGrid cards={live} /> : <p className="muted">Nothing for sale right now.</p>}
      </section>

      <Panel title={`Reviews · ${latest.length}`}>
        {latest.length === 0 ? (
          <p className="muted">No reviews yet.</p>
        ) : (
          <div className={a.rows}>
            {latest.map((r, i) => (
              <div key={i} className={a.row}>
                <div>
                  <span className={a.rowTitle}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                  {r.body && <p>{r.body}</p>}
                  <div className={a.rowMeta}>
                    <span>{r.author}</span>
                    <span>{r.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
