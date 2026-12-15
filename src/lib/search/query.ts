import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Platform } from "@/db/schema";
import { maskHandle } from "@/lib/listings/platforms";
import { hasText, type SearchQuery } from "./parse";

export const PAGE_SIZE = 24;

export type Card = {
  publicId: string;
  platform: Platform;
  // "@name" when the seller shows it, a masked form otherwise; the real handle never leaves the server
  handle: string;
  title: string;
  niche: string;
  followers: number;
  avgViews: number | null;
  engagementBp: number | null;
  monetized: boolean;
  ogEmail: boolean;
  priceCents: number;
  openToOffers: boolean;
  liveAt: Date;
  featured: boolean;
  country: string | null;
  sellerName: string;
  sellerVerified: boolean;
  sellerSales: number;
};

// Builds "fit:* & home:* & !crypto" from words that parse.ts already reduced to letters and digits.
function tsquery(q: SearchQuery, words = q.words): SQL | null {
  const parts: SQL[] = [];
  if (words.length) parts.push(sql`to_tsquery('simple', unaccent(${words.map((w) => `${w}:*`).join(" & ")}))`);
  for (const phrase of q.phrases) parts.push(sql`phraseto_tsquery('simple', unaccent(${phrase}))`);
  if (parts.length === 0) return null;
  let query = sql.join(parts, sql` && `);
  if (q.exclude.length) query = sql`(${query}) && !!to_tsquery('simple', unaccent(${q.exclude.join(" | ")}))`;
  return sql`(${query})`;
}

type Skip = "platform" | "niche";

function filters(q: SearchQuery, tsq: SQL | null, skip?: Skip): SQL {
  const where: SQL[] = [sql`l.status = 'live'`];
  if (tsq) where.push(sql`l.search @@ ${tsq}`);
  else if (q.exclude.length) where.push(sql`not (l.search @@ to_tsquery('simple', unaccent(${q.exclude.join(" | ")})))`);
  if (q.platform && skip !== "platform") where.push(sql`l.platform = ${q.platform}`);
  if (q.niches.length && skip !== "niche") where.push(sql`l.niche in (${sql.join(q.niches.map((n) => sql`${n}`), sql`, `)})`);
  if (q.followers.min !== undefined) where.push(sql`l.followers >= ${q.followers.min}`);
  if (q.followers.max !== undefined) where.push(sql`l.followers <= ${q.followers.max}`);
  if (q.price.min !== undefined) where.push(sql`l.price_cents >= ${q.price.min}`);
  if (q.price.max !== undefined) where.push(sql`l.price_cents <= ${q.price.max}`);
  if (q.engagementMin !== undefined) where.push(sql`l.engagement_bp >= ${q.engagementMin}`);
  if (q.monetized) where.push(sql`l.monetized`);
  if (q.ogEmail) where.push(sql`l.og_email`);
  if (q.offers) where.push(sql`l.open_to_offers`);
  if (q.country) where.push(sql`${q.country} = any(l.audience_countries)`);
  if (q.verified) where.push(sql`u.kyc_status = 'verified'`);
  if (q.sellerId) where.push(sql`l.seller_id = ${q.sellerId}`);
  return sql.join(where, sql` and `);
}

// Listing quality, 0 to about 1.6. Featured listings get a flat boost on top.
const QUALITY = sql`(
  case when l.ownership_verified_at is not null then 0.2 else 0 end
  + case when u.kyc_status = 'verified' then 0.2 else 0 end
  + least(coalesce(st.sales, 0), 10) * 0.03
  + case when l.avg_views is not null and l.engagement_bp is not null then 0.1 else 0 end
  + 0.3 * exp(-extract(epoch from now() - l.live_at) / 86400 / 30)
  + case when l.featured_until > now() then 1 else 0 end
)`;

function order(q: SearchQuery, tsq: SQL | null): SQL {
  switch (q.sort) {
    case "new":
      return sql`l.live_at desc`;
    case "price_asc":
      return sql`l.price_cents asc, l.live_at desc`;
    case "price_desc":
      return sql`l.price_cents desc, l.live_at desc`;
    case "followers":
      return sql`l.followers desc`;
    case "value":
      return sql`l.price_cents::float / greatest(l.followers, 1) asc`;
    case "engagement":
      return sql`l.engagement_bp desc nulls last, l.live_at desc`;
    default: {
      if (!tsq) return sql`${QUALITY} desc, l.live_at desc`;
      const text = [...q.words, ...q.phrases].join(" ");
      return sql`(ts_rank_cd(l.search, ${tsq}, 32) * 3 + word_similarity(${text}, l.title) * 2 + ${QUALITY}) desc, l.live_at desc`;
    }
  }
}

const FROM = sql`
  listings l
  join users u on u.id = l.seller_id
  left join (
    select seller_id, count(*)::int as sales from orders where status = 'completed' group by seller_id
  ) st on st.seller_id = l.seller_id
`;

async function run(q: SearchQuery, words: string[]) {
  const tsq = tsquery(q, words);
  const offset = (q.page - 1) * PAGE_SIZE;
  const rows = await db.execute<Card & { total: number; showHandle: boolean }>(sql`
    select
      l.public_id as "publicId", l.platform, l.handle::text as handle, l.show_handle as "showHandle",
      l.title, l.niche, l.followers, l.avg_views as "avgViews", l.engagement_bp as "engagementBp",
      l.monetized, l.og_email as "ogEmail", l.price_cents as "priceCents", l.open_to_offers as "openToOffers",
      l.live_at as "liveAt", coalesce(l.featured_until > now(), false) as featured,
      l.audience_countries[1] as country,
      u.username::text as "sellerName", u.kyc_status = 'verified' as "sellerVerified",
      coalesce(st.sales, 0) as "sellerSales",
      count(*) over ()::int as total
    from ${FROM}
    where ${filters(q, tsq)}
    order by ${order(q, tsq)}
    limit ${PAGE_SIZE} offset ${offset}
  `);
  return { rows: [...rows], tsq };
}

// When the words match nothing, swap each one for the closest word that does occur in live listings.
async function correct(words: string[]) {
  const fixed: string[] = [];
  let changed = false;
  for (const word of words) {
    const [hit] = await db.execute<{ word: string }>(sql`
      select word from search_words
      where word % ${word} or word like ${word + "%"}
      order by word = ${word} desc, similarity(word, ${word}) desc, ndoc desc
      limit 1
    `);
    const next = hit?.word ?? word;
    if (next !== word) changed = true;
    fixed.push(next);
  }
  return changed ? fixed : null;
}

export async function search(q: SearchQuery) {
  let { rows, tsq } = await run(q, q.words);
  let correctedTo: string[] | null = null;

  if (rows.length === 0 && q.words.length && q.page === 1) {
    correctedTo = await correct(q.words);
    if (correctedTo) ({ rows, tsq } = await run(q, correctedTo));
    if (rows.length === 0) correctedTo = null;
  }

  const total = rows[0]?.total ?? 0;
  const facetWords = correctedTo ?? q.words;
  const facetTsq = hasText(q) ? tsquery(q, facetWords) : tsq;
  const [platforms, niches] = await Promise.all([
    db.execute<{ key: string; n: number }>(sql`
      select l.platform as key, count(*)::int as n from ${FROM}
      where ${filters(q, facetTsq, "platform")} group by 1 order by 2 desc`),
    db.execute<{ key: string; n: number }>(sql`
      select l.niche as key, count(*)::int as n from ${FROM}
      where ${filters(q, facetTsq, "niche")} group by 1 order by 2 desc limit 30`),
  ]);

  return {
    cards: rows.map(({ total, showHandle, ...card }) => ({ ...card, handle: showHandle ? `@${card.handle}` : maskHandle(card.handle) })),
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    correctedTo,
    facets: { platforms: [...platforms], niches: [...niches] },
  };
}

// Does one listing match a saved query? Used for alerts when a listing goes live.
export async function matches(q: SearchQuery, listingId: string) {
  const tsq = tsquery(q);
  const [row] = await db.execute<{ ok: number }>(sql`
    select 1 as ok from ${FROM} where l.id = ${listingId} and ${filters(q, tsq)} limit 1`);
  return Boolean(row);
}

export async function suggest(prefix: string) {
  const p = prefix.trim().toLowerCase().slice(0, 40);
  if (p.length < 2) return { words: [], titles: [] };
  const [words, titles] = await Promise.all([
    db.execute<{ word: string }>(sql`
      select word from search_words where word like ${p.replace(/[%_\\]/g, "") + "%"} order by ndoc desc limit 5`),
    db.execute<{ title: string; publicId: string }>(sql`
      select title, public_id as "publicId" from listings
      where status = 'live' and (title ilike ${"%" + p.replace(/[%_\\]/g, "") + "%"} or title % ${p})
      order by word_similarity(${p}, title) desc limit 5`),
  ]);
  return { words: words.map((w) => w.word), titles: [...titles] };
}
