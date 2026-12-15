import { desc, eq, or } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { listings, orders } from "@/db/schema";
import { Badge, LinkButton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { platformLabel } from "@/lib/listings/platforms";
import { formatUsd } from "@/lib/money";
import s from "../account.module.css";

export const metadata = { title: "Orders" };

const LABEL: Record<string, string> = {
  awaiting_payment: "Waiting for payment",
  funded: "Paid into escrow",
  transferring: "Handover",
  inspecting: "Buyer checking",
  disputed: "In dispute",
  completed: "Complete",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

// whose move it is, so the list can point at the orders that need you
function yourMove(status: string, isBuyer: boolean) {
  if (status === "awaiting_payment") return isBuyer;
  if (status === "funded" || status === "transferring") return !isBuyer;
  if (status === "inspecting") return isBuyer;
  return false;
}

export default async function OrdersPage() {
  const user = await requireUser("/account/orders");
  const rows = await db
    .select({ order: orders, title: listings.title, platform: listings.platform })
    .from(orders)
    .innerJoin(listings, eq(listings.id, orders.listingId))
    .where(or(eq(orders.buyerId, user.id), eq(orders.sellerId, user.id)))
    .orderBy(desc(orders.updatedAt))
    .limit(100);

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Orders</h1>
      </div>
      {rows.length === 0 ? (
        <div className={s.empty}>
          <p>No orders yet. When you buy or sell an account, the deal room lives here.</p>
          <LinkButton href="/browse" variant="primary">Browse accounts</LinkButton>
        </div>
      ) : (
        <div className={s.rows}>
          {rows.map(({ order, title, platform }) => {
            const isBuyer = order.buyerId === user.id;
            const move = yourMove(order.status, isBuyer);
            return (
              <div key={order.id} className={`${s.row} ${move ? s.unread : ""}`}>
                <div>
                  <Link className={s.rowTitle} href={`/orders/${order.publicId}`}>{title}</Link>
                  <div className={s.rowMeta}>
                    <Badge tone={order.status === "completed" ? "money" : order.status === "disputed" ? "danger" : move ? "brand" : "plain"}>
                      {LABEL[order.status]}
                    </Badge>
                    <span>{isBuyer ? "Buying" : "Selling"}</span>
                    <span>{platformLabel(platform)}</span>
                    <span className="mono">{formatUsd(isBuyer ? order.buyerTotalCents : order.sellerNetCents)}</span>
                    <span className="mono">{order.publicId}</span>
                  </div>
                </div>
                <div className={s.rowActions}>
                  <LinkButton href={`/orders/${order.publicId}`} size="small" variant={move ? "primary" : undefined}>
                    {move ? "Your move" : "Open"}
                  </LinkButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
