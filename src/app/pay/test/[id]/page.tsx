import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { listings, orders } from "@/db/schema";
import { Button, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { isSandbox } from "@/lib/env";
import { formatUsd } from "@/lib/money";
import { payInSandbox } from "@/app/orders/[id]/actions";
import s from "./pay.module.css";

export const metadata = { title: "Test checkout", robots: { index: false } };

export default async function TestCheckout({ params }: { params: Promise<{ id: string }> }) {
  if (!isSandbox()) notFound();
  const { id } = await params;
  const user = await requireUser(`/pay/test/${id}`);
  const [order] = await db.select().from(orders).where(eq(orders.publicId, id));
  if (!order || order.buyerId !== user.id) notFound();
  const [listing] = await db.select({ title: listings.title }).from(listings).where(eq(listings.id, order.listingId));

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.card}>
        <span className="kicker">Test mode</span>
        <h1>Test checkout</h1>
        <p className="muted">This stands in for the card or UPI form. No money moves. On the live site this step goes to Stripe or Razorpay.</p>
        <dl className={s.lines}>
          <dt>{listing?.title}</dt>
          <dd>{formatUsd(order.priceCents)}</dd>
          <dt>Escrow fee</dt>
          <dd>{formatUsd(order.buyerTotalCents - order.priceCents)}</dd>
          <dt className={s.total}>Total</dt>
          <dd className={s.total}>{formatUsd(order.buyerTotalCents)}</dd>
        </dl>
        {order.status === "awaiting_payment" ? (
          <form action={payInSandbox.bind(null, order.publicId)}>
            <Button type="submit" variant="primary" block>
              Pay {formatUsd(order.buyerTotalCents)} (test)
            </Button>
          </form>
        ) : (
          <Notice tone="info">This order is already paid or closed.</Notice>
        )}
        <Link href={`/orders/${order.publicId}`}>Back to the order</Link>
      </div>
    </div>
  );
}
