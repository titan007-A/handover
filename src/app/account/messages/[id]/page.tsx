import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { conversations, listings, users } from "@/db/schema";
import { Thread } from "@/components/chat/Thread";
import { Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { memberConversation } from "@/lib/deals/chat";
import { activeOrderFor } from "@/lib/escrow/orders";
import { formatUsd } from "@/lib/money";
import s from "../../account.module.css";

export const metadata = { title: "Conversation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ offer?: string }> }) {
  const { id } = await params;
  const { offer } = await searchParams;
  const user = await requireUser(`/account/messages/${id}`);
  if (!UUID.test(id)) notFound();
  const convo = await memberConversation(id, user.id);
  if (!convo) notFound();

  const isBuyer = convo.buyerId === user.id;
  await db
    .update(conversations)
    .set(isBuyer ? { buyerReadAt: new Date() } : { sellerReadAt: new Date() })
    .where(eq(conversations.id, id));

  const [listing] = await db.select().from(listings).where(eq(listings.id, convo.listingId));
  const [other] = await db.select({ username: users.username }).from(users).where(eq(users.id, isBuyer ? convo.sellerId : convo.buyerId));
  const order = await activeOrderFor(convo.listingId);
  const myOrder = order && (order.buyerId === user.id || order.sellerId === user.id) ? order : null;

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <div>
          <span className="kicker">{isBuyer ? "Seller" : "Buyer"}: {other?.username}</span>
          <h1>
            <Link href={`/listing/${listing!.publicId}`}>{listing!.title}</Link>
          </h1>
          <span className="mono muted">{formatUsd(listing!.priceCents)}</span>
        </div>
      </div>
      {offer && <Notice tone="ok">Offer sent. The seller has 48 hours to answer. You can follow it in <Link href="/account/offers">Offers</Link>.</Notice>}
      {myOrder && <Notice tone="info">There is an open order for this account. <Link href={`/orders/${myOrder.publicId}`}>Go to the deal room</Link></Notice>}
      <Notice tone="info">Never pay or share contact details outside Handover. Emails, phone numbers and links are hidden until the deal is paid into escrow.</Notice>
      <Thread conversationId={id} userId={user.id} />
    </div>
  );
}
