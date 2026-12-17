import { and, count, desc, eq, inArray, isNull, or } from "drizzle-orm";
import Link from "next/link";
import { after } from "next/server";
import { db } from "@/db";
import { listings, notifications, offers, orders } from "@/db/schema";
import { LinkButton, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { walletBalance } from "@/lib/escrow/ledger";
import { ACTIVE } from "@/lib/escrow/orders";
import { formatUsd } from "@/lib/money";
import { creationsOf } from "@/lib/studio/creations";
import { ResendButton } from "./ResendButton";
import s from "./account.module.css";

export const metadata = { title: "Your account" };

const ago = (d: Date) => {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ verify?: string }> }) {
  const user = await requireUser("/account");
  const { verify } = await searchParams;

  const [[activeOrders], [openOffers], [live], balance, feed, videos] = await Promise.all([
    db.select({ n: count() }).from(orders).where(and(or(eq(orders.buyerId, user.id), eq(orders.sellerId, user.id)), inArray(orders.status, ACTIVE))),
    db
      .select({ n: count() })
      .from(offers)
      .innerJoin(listings, eq(listings.id, offers.listingId))
      .where(and(eq(offers.status, "open"), or(eq(offers.buyerId, user.id), eq(listings.sellerId, user.id)))),
    db.select({ n: count() }).from(listings).where(and(eq(listings.sellerId, user.id), eq(listings.status, "live"))),
    walletBalance(user.id),
    db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(30),
    creationsOf(user.id, 1),
  ]);

  after(() =>
    db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
  );

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Hi, {user.displayName ?? user.username}</h1>
        <LinkButton href="/sell" variant="primary" size="small">Sell an account</LinkButton>
      </div>
      {!user.emailVerified && (
        <Notice tone={verify ? "err" : "info"}>
          {verify ? "Confirm your email first. " : ""}
          Confirm your email to list accounts, make offers or buy. We sent a link to {user.email}.
          <ResendButton />
        </Notice>
      )}

      <div className={s.stats}>
        <Link className={s.stat} href="/account/orders">
          <span className="kicker">Active orders</span>
          <b>{activeOrders?.n ?? 0}</b>
        </Link>
        <Link className={s.stat} href="/account/offers">
          <span className="kicker">Open offers</span>
          <b>{openOffers?.n ?? 0}</b>
        </Link>
        <Link className={s.stat} href="/account/listings">
          <span className="kicker">Live listings</span>
          <b>{live?.n ?? 0}</b>
        </Link>
        <Link className={s.stat} href="/account/wallet">
          <span className="kicker">Wallet</span>
          <b>{formatUsd(balance)}</b>
        </Link>
      </div>

      {videos.length > 0 && (
        <p>
          <Link href="/create/videos">Your videos</Link> are in the Create part of the site.
        </p>
      )}

      <section className={s.section}>
        <h2>Updates</h2>
        {feed.length === 0 ? (
          <p className="muted">Nothing yet. Offers, messages and order updates show up here.</p>
        ) : (
          <div className={s.rows}>
            {feed.map((n) => {
              const body = (
                <div>
                  <span className={s.rowTitle}>{n.title}</span>
                  {n.body && <p className={s.preview}>{n.body}</p>}
                </div>
              );
              return n.href ? (
                <Link key={n.id} href={n.href} className={`${s.row} ${s.rowLink} ${n.readAt ? "" : s.unread}`}>
                  {body}
                  <span className="mono muted">{ago(n.createdAt)}</span>
                </Link>
              ) : (
                <div key={n.id} className={`${s.row} ${n.readAt ? "" : s.unread}`}>
                  {body}
                  <span className="mono muted">{ago(n.createdAt)}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
