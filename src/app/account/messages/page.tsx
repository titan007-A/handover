import { desc, eq, or, sql } from "drizzle-orm";
import Link from "next/link";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { conversations, listings, messages, users } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import s from "../account.module.css";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const user = await requireUser("/account/messages");
  const buyer = alias(users, "buyer");
  const seller = alias(users, "seller");
  const readAt = sql`case when ${conversations.buyerId} = ${user.id} then ${conversations.buyerReadAt} else ${conversations.sellerReadAt} end`;

  const rows = await db
    .select({
      id: conversations.id,
      title: listings.title,
      buyer: buyer.username,
      seller: seller.username,
      buyerId: conversations.buyerId,
      lastMessageAt: conversations.lastMessageAt,
      unread: sql<boolean>`${readAt} is null or ${conversations.lastMessageAt} > ${readAt}`,
      last: sql<string | null>`(select body from ${messages} m where m.conversation_id = ${conversations.id} order by m.created_at desc limit 1)`,
    })
    .from(conversations)
    .innerJoin(listings, eq(listings.id, conversations.listingId))
    .innerJoin(buyer, eq(buyer.id, conversations.buyerId))
    .innerJoin(seller, eq(seller.id, conversations.sellerId))
    .where(or(eq(conversations.buyerId, user.id), eq(conversations.sellerId, user.id)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(100);

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Messages</h1>
      </div>
      {rows.length === 0 ? (
        <div className={s.empty}>
          <p>No conversations yet. Ask a seller a question from any listing page.</p>
        </div>
      ) : (
        <div className={s.rows}>
          {rows.map((c) => (
            <Link key={c.id} href={`/account/messages/${c.id}`} className={`${s.row} ${s.rowLink} ${c.unread ? s.unread : ""}`}>
              <div>
                <span className={s.rowTitle}>{c.buyerId === user.id ? c.seller : c.buyer}</span>
                <div className={s.rowMeta}>
                  <span>{c.title}</span>
                </div>
                {c.last && <p className={s.preview}>{c.last}</p>}
              </div>
              <span className="mono muted">{c.lastMessageAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
