import { count, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import Link from "next/link";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { Loop } from "@/components/create/Loop";
import { Intro } from "@/components/motion/Intro";
import { Rosette } from "@/components/motion/Rosette";
import { platformLabel } from "@/lib/listings/platforms";
import { formatCount, formatUsd } from "@/lib/money";
import { parseParams } from "@/lib/search/parse";
import { search } from "@/lib/search/query";
import s from "@/components/start/start.module.css";

const Arrow = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <path d="M4 11h14M12 5l6 6-6 6" />
  </svg>
);

export default async function Start() {
  const [live] = await db.select({ n: count() }).from(listings).where(eq(listings.status, "live"));
  const cards = (await search({ ...parseParams({}), sort: "new" })).cards.slice(0, 3);
  const firstVisit = !(await cookies()).has("intro");

  return (
    <>
      {firstVisit && <Intro />}
      <section className={`wrap ${s.start}`} data-flush>
        <h1>What would you like to do?</h1>
        <div className={s.doors}>
          <Link href="/create" className={`jewel ${s.door}`} data-stone="create" data-glow>
            <div className={s.text}>
              <h2>Create content</h2>
              <p>Type an idea and get a finished animated video, with a voice, music and captions.</p>
              <span className={s.go}>Make a video <Arrow /></span>
            </div>
            <div className={s.phones} aria-hidden="true">
              {["story", "map", "glow"].map((look) => (
                <div key={look}><Loop look={look} eager /></div>
              ))}
            </div>
          </Link>

          <Link href="/market" className={`jewel ${s.door}`} data-stone="market" data-glow>
            <Rosette rings={14} className={s.rosette} />
            <div className={s.text}>
              <h2>Marketplace</h2>
              <p>Buy or sell an Instagram, YouTube or TikTok account, with the money held in escrow.</p>
              <span className={s.go}>{live?.n ? `See ${live.n} accounts` : "Open the market"} <Arrow /></span>
            </div>
            <div className={s.cards} aria-hidden="true">
              {cards.map((c) => (
                <div key={c.publicId}>
                  <span className={`jewel ${s.band}`} data-stone={c.platform}>{platformLabel(c.platform)}</span>
                  <b>{formatCount(c.followers)}</b>
                  <span>{c.platform === "youtube" ? "subscribers" : "followers"}</span>
                  <em>{formatUsd(c.priceCents)}</em>
                </div>
              ))}
            </div>
          </Link>
        </div>
      </section>
    </>
  );
}
