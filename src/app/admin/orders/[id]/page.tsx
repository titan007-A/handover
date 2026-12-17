import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { disputes, listings, orderEvents, orders, payments, users } from "@/db/schema";
import { Thread } from "@/components/chat/Thread";
import { Badge, Panel } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { conversationFor } from "@/lib/deals/chat";
import { agreementFor } from "@/lib/escrow/agreement";
import { heldElsewhere } from "@/lib/escrow/orders";
import { formatUsd } from "@/lib/money";
import { DecideDispute } from "./DecideDispute";
import a from "@/app/account/account.module.css";
import s from "../../admin.module.css";

export const metadata = { title: "Order" };

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const [order] = await db.select().from(orders).where(eq(orders.publicId, id));
  if (!order) notFound();
  const [listing] = await db.select().from(listings).where(eq(listings.id, order.listingId));
  const [buyer] = await db.select().from(users).where(eq(users.id, order.buyerId));
  const [seller] = await db.select().from(users).where(eq(users.id, order.sellerId));
  const [dispute] = await db.select().from(disputes).where(eq(disputes.orderId, order.id));
  const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(asc(orderEvents.createdAt));
  const paid = await db.select().from(payments).where(eq(payments.orderId, order.id));
  const convo = await conversationFor(order.listingId, order.buyerId);
  const agreement = await agreementFor(order.id);

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <div>
          <span className="kicker">Order {order.publicId}</span>
          <h1>{listing?.title}</h1>
        </div>
        <Badge tone={order.status === "disputed" ? "danger" : "plain"}>{order.status}</Badge>
      </div>

      <div className={a.split}>
        <div className={a.section}>
          <Panel title="Deal">
            <dl className={s.facts}>
              <dt>Buyer</dt><dd>{buyer?.username} · {buyer?.email}</dd>
              <dt>Seller</dt><dd>{seller?.username} · {seller?.email}</dd>
              <dt>Listing</dt><dd><Link href={`/listing/${listing?.publicId}`}>{listing?.publicId}</Link></dd>
              <dt>Price</dt><dd>{formatUsd(order.priceCents)}</dd>
              <dt>Buyer paid</dt><dd>{formatUsd(order.buyerTotalCents)}</dd>
              <dt>Seller gets</dt><dd>{formatUsd(order.sellerNetCents)}</dd>
              <dt>Payments</dt>
              <dd>{paid.map((p) => `${p.provider} ${p.providerRef} ${p.status}`).join("; ") || "—"}</dd>
              {agreement && (
                <>
                  <dt>Agreement</dt>
                  <dd>
                    version {agreement.version} · buyer {agreement.buyerSignature?.name ?? "not signed"} · seller {agreement.sellerSignature?.name ?? "not signed"} · handed in {agreement.sent.filter((d) => d.version === agreement.version).length} of 2
                    {agreement.wanted.length > 0 && ` · Escrow.com waits for: ${agreement.wanted.map((w) => `${w.type} (${w.from})`).join(", ")}`}
                    {agreement.buyerSignature && agreement.sellerSignature && <> · <a href={`/orders/${order.publicId}/agreement`} target="_blank">PDF</a></>}
                  </dd>
                </>
              )}
            </dl>
          </Panel>
          {dispute && (
            <Panel title={`Dispute · ${dispute.status}`}>
              <div className={a.section}>
                <p><b>{dispute.reason}</b> · opened by {dispute.openedBy === order.buyerId ? "buyer" : "seller"}</p>
                <p className={s.pre}>{dispute.details}</p>
                {dispute.decisionNote && <p>Decision ({dispute.outcome}): {dispute.decisionNote}</p>}
                {order.status === "disputed" && <DecideDispute id={order.publicId} total={formatUsd(order.buyerTotalCents)} held={heldElsewhere(order)} />}
              </div>
            </Panel>
          )}
          <Panel title="History">
            <div className={a.rows}>
              {events.map((e) => (
                <div key={e.id} className={a.row}>
                  <span>{e.kind}{e.note ? `: ${e.note}` : ""}</span>
                  <span className="mono muted">{e.createdAt.toLocaleString("en-GB")}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <Panel title="Messages (read only)">
          <Thread conversationId={convo.id} userId={admin.id} canWrite={false} />
        </Panel>
      </div>
    </div>
  );
}
