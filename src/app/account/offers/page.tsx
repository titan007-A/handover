import { desc, eq, or } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { listings, offers, users } from "@/db/schema";
import { Badge } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { formatUsd } from "@/lib/money";
import { OfferActions } from "./OfferActions";
import s from "../account.module.css";

export const metadata = { title: "Offers" };

const LABEL = { open: "Open", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn", expired: "Expired" } as const;

export default async function OffersPage() {
  const user = await requireUser("/account/offers");
  const rows = await db
    .select({ offer: offers, listing: { publicId: listings.publicId, title: listings.title, priceCents: listings.priceCents, sellerId: listings.sellerId }, buyer: users.username })
    .from(offers)
    .innerJoin(listings, eq(listings.id, offers.listingId))
    .innerJoin(users, eq(users.id, offers.buyerId))
    .where(or(eq(offers.buyerId, user.id), eq(listings.sellerId, user.id)))
    .orderBy(desc(offers.updatedAt))
    .limit(100);

  const received = rows.filter((r) => r.listing.sellerId === user.id);
  const sent = rows.filter((r) => r.offer.buyerId === user.id);

  const list = (items: typeof rows, isBuyer: boolean) =>
    items.length === 0 ? (
      <p className="muted">Nothing here yet.</p>
    ) : (
      <div className={s.rows}>
        {items.map(({ offer, listing, buyer }) => {
          const mine = offer.lastBy === (isBuyer ? "buyer" : "seller");
          const open = offer.status === "open" && offer.expiresAt > new Date();
          return (
            <div key={offer.id} className={`${s.row} ${open && !mine ? s.unread : ""}`}>
              <div>
                <Link className={s.rowTitle} href={`/listing/${listing.publicId}`}>{listing.title}</Link>
                <div className={s.rowMeta}>
                  <span className={s.amount}>{formatUsd(offer.amountCents)}</span>
                  <span>of {formatUsd(listing.priceCents)}</span>
                  {!isBuyer && <span>from {buyer}</span>}
                  <Badge tone={open ? "brand" : offer.status === "accepted" ? "money" : "plain"}>
                    {open ? (mine ? "Waiting for reply" : "Your move") : LABEL[offer.status as keyof typeof LABEL] ?? offer.status}
                  </Badge>
                  {open && <span>expires {offer.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
                </div>
              </div>
              {open && <OfferActions id={offer.id} canAnswer={!mine} isBuyer={isBuyer} />}
            </div>
          );
        })}
      </div>
    );

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Offers</h1>
      </div>
      <section className={s.section}>
        <h2>On your listings</h2>
        {list(received, false)}
      </section>
      <section className={s.section}>
        <h2>You made</h2>
        {list(sent, true)}
      </section>
    </div>
  );
}
