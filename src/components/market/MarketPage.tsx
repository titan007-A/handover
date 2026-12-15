import Form from "next/form";
import Link from "next/link";
import type { Platform } from "@/db/schema";
import { Button, LinkButton, Notice, inputClass } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { COUNTRIES, countryName } from "@/lib/listings/countries";
import { nicheLabel } from "@/lib/listings/niches";
import { platformLabel } from "@/lib/listings/platforms";
import { formatCount, formatUsd } from "@/lib/money";
import { parseParams, textOf, toParams, type SearchQuery } from "@/lib/search/parse";
import { search } from "@/lib/search/query";
import { saveSearch } from "@/app/browse/actions";
import { CardGrid } from "./ListingCard";
import { SearchBox } from "./SearchBox";
import { SortSelect } from "./SortSelect";
import s from "./market.module.css";

type Params = Record<string, string | string[] | undefined>;

const INTRO: Record<Platform | "all", { title: string; text: string }> = {
  all: {
    title: "Creator accounts for sale",
    text: "Every listing has passed an ownership check. Search by niche, size, engagement or price, or type a filter straight into the box.",
  },
  instagram: {
    title: "Instagram accounts for sale",
    text: "Pages checked for ownership before they go live. Filter by followers, engagement, audience country and OG email.",
  },
  youtube: {
    title: "YouTube channels for sale",
    text: "Monetised and growing channels. Ownership moves through YouTube's own manager-then-owner transfer inside escrow.",
  },
  tiktok: {
    title: "TikTok accounts for sale",
    text: "Accounts with Creator Rewards, TikTok Shop and big audiences. Pay into escrow, get the login, then release the money.",
  },
};

const omit = (obj: Record<string, string>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

const FOLLOWER_STEPS = [1_000, 10_000, 50_000, 100_000, 500_000, 1_000_000];

function href(base: string, q: SearchQuery, change: Partial<SearchQuery>, withPlatform: boolean) {
  const next = { ...q, page: 1, ...change };
  const params = toParams(next, { withPlatform });
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export async function MarketPage({ params, platform }: { params: Params; platform?: Platform }) {
  const q = parseParams(params, platform);
  const base = platform ? `/${platform}` : "/browse";
  const withPlatform = !platform;
  const result = await search(q);
  const user = await currentUser();
  const intro = INTRO[platform ?? "all"];

  const current = Object.fromEntries(toParams(q, { withPlatform }));
  const forSort = omit(current, "sort", "page");
  const forSearch = omit(current, "q", "page");

  const chips: { label: string; href: string }[] = [];
  if (!platform && q.platform) chips.push({ label: platformLabel(q.platform), href: href(base, q, { platform: undefined }, withPlatform) });
  for (const n of q.niches) chips.push({ label: nicheLabel(n), href: href(base, q, { niches: q.niches.filter((x) => x !== n) }, withPlatform) });
  if (q.followers.min !== undefined || q.followers.max !== undefined) {
    const lo = q.followers.min !== undefined ? formatCount(q.followers.min) : "0";
    const hi = q.followers.max !== undefined ? formatCount(q.followers.max) : "∞";
    chips.push({ label: `${lo}–${hi} followers`, href: href(base, q, { followers: {} }, withPlatform) });
  }
  if (q.price.min !== undefined || q.price.max !== undefined) {
    const lo = q.price.min !== undefined ? formatUsd(q.price.min) : "$0";
    const hi = q.price.max !== undefined ? formatUsd(q.price.max) : "any";
    chips.push({ label: `${lo}–${hi}`, href: href(base, q, { price: {} }, withPlatform) });
  }
  if (q.engagementMin !== undefined) chips.push({ label: `≥ ${q.engagementMin / 100}% engagement`, href: href(base, q, { engagementMin: undefined }, withPlatform) });
  if (q.monetized) chips.push({ label: "Monetised", href: href(base, q, { monetized: undefined }, withPlatform) });
  if (q.ogEmail) chips.push({ label: "OG email", href: href(base, q, { ogEmail: undefined }, withPlatform) });
  if (q.offers) chips.push({ label: "Takes offers", href: href(base, q, { offers: undefined }, withPlatform) });
  if (q.verified) chips.push({ label: "ID-verified seller", href: href(base, q, { verified: undefined }, withPlatform) });
  if (q.country) chips.push({ label: countryName(q.country), href: href(base, q, { country: undefined }, withPlatform) });
  if (textOf(q)) chips.push({ label: `“${textOf(q)}”`, href: href(base, q, { words: [], phrases: [], exclude: [] }, withPlatform) });

  const facetCount = (key: string) => result.facets.niches.find((f) => f.key === key)?.n;
  const nicheOptions = [...new Set([...q.niches, ...result.facets.niches.map((f) => f.key)])];

  return (
    <>
      <section className={`jewel ${s.top}`} data-stone={platform} data-glow>
        <div className="wrap">
          <p className="kicker">Marketplace{platform ? ` · ${platformLabel(platform)}` : ""}</p>
          <h1>{intro.title}</h1>
          <p>{intro.text}</p>
          <div className={s.searchRow}>
            <SearchBox key={textOf(q)} action={base} defaultValue={textOf(q)} hidden={forSearch} />
            <p className={s.hint}>
              Try <code>fitness followers:&gt;50k</code> <code>price:&lt;2000</code> <code>monetized</code> <code>&quot;street food&quot;</code> <code>-crypto</code>
            </p>
          </div>
        </div>
      </section>

      <div className={`wrap ${s.layout}`}>
        <input type="checkbox" id="filters-open" className={`${s.toggleInput} visually-hidden`} aria-label="Show filters" />
        <div className={s.toolbar}>
          <span className={s.count}>
            {result.total} {result.total === 1 ? "listing" : "listings"}
          </span>
          <label htmlFor="filters-open" className={s.filterToggle}>
            Filters{chips.length ? ` (${chips.length})` : ""}
          </label>
          <SortSelect key={q.sort} action={base} value={q.sort} hidden={forSort} />
        </div>

        <aside className={s.panel} aria-label="Filters">
          <Form key={toParams(q).toString()} action={base}>
            {textOf(q) && <input type="hidden" name="q" value={textOf(q)} />}
            {q.sort !== "best" && <input type="hidden" name="sort" value={q.sort} />}

            {!platform && (
              <div className={s.group}>
                <h2>Platform</h2>
                <label className={s.opt}>
                  <input type="radio" name="platform" value="" defaultChecked={!q.platform} /> All
                </label>
                {(["instagram", "youtube", "tiktok"] as const).map((p) => (
                  <label key={p} className={s.opt}>
                    <input type="radio" name="platform" value={p} defaultChecked={q.platform === p} /> {platformLabel(p)}
                    <em>{result.facets.platforms.find((f) => f.key === p)?.n ?? 0}</em>
                  </label>
                ))}
              </div>
            )}

            <div className={s.group}>
              <h2>Niche</h2>
              <div className={s.niches}>
                {nicheOptions.map((n) => (
                  <label key={n} className={s.opt}>
                    <input type="checkbox" name="niche" value={n} defaultChecked={q.niches.includes(n)} /> {nicheLabel(n)}
                    <em>{facetCount(n) ?? 0}</em>
                  </label>
                ))}
                {nicheOptions.length === 0 && <span className="muted">No niches in these results.</span>}
              </div>
            </div>

            <div className={s.group}>
              <h2>{platform === "youtube" ? "Subscribers" : "Followers"}</h2>
              <div className={s.pair}>
                <select name="fmin" className={inputClass} defaultValue={q.followers.min ?? ""} aria-label="Minimum followers">
                  <option value="">Min</option>
                  {FOLLOWER_STEPS.map((n) => <option key={n} value={n}>{formatCount(n)}</option>)}
                </select>
                <select name="fmax" className={inputClass} defaultValue={q.followers.max ?? ""} aria-label="Maximum followers">
                  <option value="">Max</option>
                  {FOLLOWER_STEPS.map((n) => <option key={n} value={n}>{formatCount(n)}</option>)}
                </select>
              </div>
            </div>

            <div className={s.group}>
              <h2>Price (USD)</h2>
              <div className={s.pair}>
                <input name="pmin" className={inputClass} inputMode="numeric" placeholder="Min" defaultValue={q.price.min !== undefined ? q.price.min / 100 : ""} aria-label="Minimum price" />
                <input name="pmax" className={inputClass} inputMode="numeric" placeholder="Max" defaultValue={q.price.max !== undefined ? q.price.max / 100 : ""} aria-label="Maximum price" />
              </div>
            </div>

            <div className={s.group}>
              <h2>Engagement</h2>
              <select name="er" className={inputClass} defaultValue={q.engagementMin !== undefined ? q.engagementMin / 100 : ""} aria-label="Minimum engagement">
                <option value="">Any</option>
                {[1, 2, 3, 5, 8].map((n) => <option key={n} value={n}>{n}% or more</option>)}
              </select>
            </div>

            <div className={s.group}>
              <h2>Audience</h2>
              <select name="country" className={inputClass} defaultValue={q.country ?? ""} aria-label="Top audience country">
                <option value="">Any country</option>
                {Object.entries(COUNTRIES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </div>

            <div className={s.group}>
              <h2>Extras</h2>
              <label className={s.opt}><input type="checkbox" name="mon" value="1" defaultChecked={q.monetized} /> Monetised</label>
              <label className={s.opt}><input type="checkbox" name="og" value="1" defaultChecked={q.ogEmail} /> Original email included</label>
              <label className={s.opt}><input type="checkbox" name="offers" value="1" defaultChecked={q.offers} /> Takes offers</label>
              <label className={s.opt}><input type="checkbox" name="verified" value="1" defaultChecked={q.verified} /> ID-verified seller</label>
            </div>

            <div className={s.panelActions}>
              <Button type="submit" variant="primary" size="small">Show results</Button>
              <LinkButton href={base} size="small" variant="ghost">Clear</LinkButton>
            </div>
          </Form>
        </aside>

        <section className={s.results} aria-label="Results">
          {result.correctedTo && (
            <Notice tone="info">
              Nothing matched “{q.words.join(" ")}”. Showing results for <b>{result.correctedTo.join(" ")}</b>.
            </Notice>
          )}
          {chips.length > 0 && (
            <div className={s.chips}>
              {chips.map((c) => (
                <Link key={c.label} className={s.chip} href={c.href} aria-label={`Remove filter ${c.label}`}>
                  {c.label}
                </Link>
              ))}
              {user && (
                <form action={saveSearch}>
                  <input type="hidden" name="query" value={toParams({ ...q, page: 1 }).toString()} />
                  <Button type="submit" size="small" variant="ghost">Save search &amp; alert me</Button>
                </form>
              )}
            </div>
          )}

          {result.cards.length > 0 ? (
            <CardGrid cards={result.cards} />
          ) : (
            <div className={s.empty}>
              <h2>No listings match</h2>
              <p>Try fewer filters, or save this search and we will tell you when something matching is listed.</p>
              <LinkButton href={base}>Clear all filters</LinkButton>
            </div>
          )}

          {result.pages > 1 && (
            <nav className={s.pager} aria-label="Pages">
              {q.page > 1 && <Link href={href(base, q, { page: q.page - 1 }, withPlatform)}>←</Link>}
              {Array.from({ length: result.pages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === result.pages || Math.abs(p - q.page) <= 2)
                .map((p) =>
                  p === q.page ? (
                    <span key={p} aria-current="page">{p}</span>
                  ) : (
                    <Link key={p} href={href(base, q, { page: p }, withPlatform)}>{p}</Link>
                  ),
                )}
              {q.page < result.pages && <Link href={href(base, q, { page: q.page + 1 }, withPlatform)}>→</Link>}
            </nav>
          )}
        </section>
      </div>
    </>
  );
}
