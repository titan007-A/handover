import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { PLATFORMS } from "@/db/schema";
import { CardGrid } from "@/components/market/ListingCard";
import { SearchBox } from "@/components/market/SearchBox";
import { CountUp } from "@/components/motion/CountUp";
import { Rosette } from "@/components/motion/Rosette";
import { LinkButton } from "@/components/ui";
import { platformLabel, PLATFORM_RULES } from "@/lib/listings/platforms";
import { dealAmounts, escrowFee, formatUsd } from "@/lib/money";
import { parseParams } from "@/lib/search/parse";
import { search } from "@/lib/search/query";
import s from "@/components/home/home.module.css";

const EXAMPLES = ["fitness followers:>50k", "monetized platform:yt", "price:<1000 og", "country:IN er:>4"];

const STEPS = [
  ["Agree a price", "Buy at the listed price or make an offer. Chat stays on Handover; contact details are hidden until payment."],
  ["Pay into escrow", "Card, Apple Pay, Google Pay or UPI. The money sits in escrow, not with the seller."],
  ["Take the account over", "The seller puts the login in a sealed box only you can open. You change the email, phone and password."],
  ["Release the payment", "Confirm within 72 hours and the seller is paid. If something is wrong, open a dispute and we decide."],
];

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Buy and sell Instagram, YouTube and TikTok accounts. Ownership checked before listing, payment held in escrow until the account is yours.",
};

export default async function Market() {
  const [stats] = await db.execute<{ live: number; followers: string; sold: number }>(sql`
    select
      count(*) filter (where status = 'live')::int as live,
      coalesce(sum(followers) filter (where status = 'live'), 0)::text as followers,
      count(*) filter (where status = 'sold')::int as sold
    from listings
  `);
  const perPlatform = await db.execute<{ platform: string; n: number; min: number }>(sql`
    select platform, count(*)::int as n, min(price_cents)::int as min from listings where status = 'live' group by platform
  `);
  const fresh = (await search({ ...parseParams({}), sort: "new" })).cards.slice(0, 8);
  const sample = dealAmounts(240_000, "buyer");

  return (
    <>
      <section className={s.hero} data-glow>
        <Rosette className={s.heroRosette} />
        <div className={`wrap ${s.heroGrid}`}>
          <div className={s.heroText}>
            <span className="kicker">Escrow marketplace for creator accounts</span>
            <h1>
              Buy and sell Instagram, YouTube and TikTok accounts. <span className={s.promise}>The money waits in escrow.</span>
            </h1>
            <p className={s.lede}>
              Every listing passes an ownership check before it goes live. You pay into escrow, take the account over, and only then is the seller paid.
            </p>
            <SearchBox action="/browse" defaultValue="" hidden={{}} />
            <div className={s.examples}>
              <span>Try</span>
              {EXAMPLES.map((e) => (
                <Link key={e} href={`/browse?q=${encodeURIComponent(e)}`}>
                  {e}
                </Link>
              ))}
            </div>
          </div>

          <figure className={s.ticket} aria-label="Example escrow order" data-tilt>
            <div className={`jewel ${s.ticketHead}`} data-stone="instagram">
              <span>Order 7k2qm4xd9p</span>
              <span>Instagram · Fitness</span>
            </div>
            <dl>
              <dt>Price</dt>
              <dd>{formatUsd(sample.priceCents)}</dd>
              <dt>Escrow fee</dt>
              <dd>{formatUsd(sample.feeCents)}</dd>
              <dt className={s.total}>Held in escrow</dt>
              <dd className={s.total}>{formatUsd(sample.buyerTotalCents)}</dd>
            </dl>
            <ol className={s.ticketSteps}>
              <li data-done>Paid</li>
              <li data-done>Login handed over</li>
              <li data-now>Buyer checking · 61 h left</li>
              <li>Released to seller</li>
            </ol>
            <figcaption>Example order</figcaption>
          </figure>
        </div>
      </section>

      <section className={`wrap ${s.platforms}`} data-reveal-each>
        {PLATFORMS.map((p) => {
          const row = perPlatform.find((r) => r.platform === p);
          return (
            <Link key={p} href={`/${p}`} className={`jewel ${s.platform}`} data-stone={p} data-tilt>
              <span className="kicker">{PLATFORM_RULES[p].audience === "subscribers" ? "Channels" : "Accounts"}</span>
              <b>{platformLabel(p)}</b>
              <span>
                {row ? `${row.n} for sale · from ${formatUsd(row.min)}` : "Nothing for sale yet"}
              </span>
              <svg className={s.arrow} width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
                <circle cx="23" cy="23" r="22.25" />
                <path d="M15 23h16M25 17l6 6-6 6" />
              </svg>
            </Link>
          );
        })}
      </section>

      <section className={`wrap ${s.section}`}>
        <div className={s.counts} data-reveal-each>
          <div>
            <b><CountUp value={stats?.live ?? 0} /></b>
            <span>accounts for sale now</span>
          </div>
          <div>
            <b><CountUp value={Number(stats?.followers ?? 0)} short /></b>
            <span>followers and subscribers listed</span>
          </div>
          <div>
            <b>72 hours</b>
            <span>to check an account before the seller is paid</span>
          </div>
        </div>
      </section>

      {fresh.length > 0 && (
        <section className={`wrap ${s.section}`}>
          <div className={s.sectionHead}>
            <h2>Just listed</h2>
            <Link href="/browse?sort=new">See all</Link>
          </div>
          <div className={s.fresh}>
            <CardGrid cards={fresh} />
          </div>
        </section>
      )}

      <section className={s.how}>
        <div className={`wrap ${s.section}`}>
          <div className={s.sectionHead}>
            <h2>How a deal works</h2>
            <Link href="/how-it-works">Read the details</Link>
          </div>
          <ol className={s.steps} data-reveal-each>
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <b>{title}</b>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={`wrap ${s.section} ${s.split}`} data-reveal-each>
        <div>
          <h2>One fee, shown up front</h2>
          <p className={s.lede}>
            7% of the first $2,000 and 4% above that, at least $10. The buyer pays it unless the seller chooses to pay or split it. No listing fees, no fee if the deal is refunded.
          </p>
          <LinkButton href="/fees">Fee calculator</LinkButton>
        </div>
        <table className={s.fees}>
          <thead>
            <tr>
              <th>Price</th>
              <th>Fee</th>
            </tr>
          </thead>
          <tbody>
            {[25_000, 100_000, 500_000, 2_500_000].map((p) => (
              <tr key={p}>
                <td>{formatUsd(p)}</td>
                <td>{formatUsd(escrowFee(p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={`jewel ${s.sell}`} data-flush data-glow>
        <Rosette rings={16} className={s.sellRosette} />
        <div className={`wrap ${s.sellInner}`}>
          <h2>Have an account to sell?</h2>
          <p>List it in ten minutes. Put a short code in your bio so we can see it is yours, add screenshots of your analytics, and set your price.</p>
          <LinkButton href="/sell" variant="gold">List an account</LinkButton>
        </div>
      </section>
    </>
  );
}
