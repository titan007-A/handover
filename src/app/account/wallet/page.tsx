import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, payouts } from "@/db/schema";
import { Badge, Notice, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { walletBalance } from "@/lib/escrow/ledger";
import { MIN_PAYOUT_CENTS } from "@/lib/escrow/payouts";
import { formatUsd } from "@/lib/money";
import { WithdrawForm } from "./WithdrawForm";
import s from "../account.module.css";

export const metadata = { title: "Wallet" };

const METHOD = { bank: "Bank", upi: "UPI", paypal: "PayPal" };

export default async function WalletPage() {
  const user = await requireUser("/account/wallet");
  const balance = await walletBalance(user.id);
  const [pending] = await db
    .select({ total: sql<string>`coalesce(sum(${orders.sellerNetCents}), 0)` })
    .from(orders)
    .where(
      and(
        eq(orders.sellerId, user.id),
        inArray(orders.status, ["funded", "transferring", "inspecting", "disputed"]),
        sql`${orders.provider} is distinct from 'escrowcom'`,
      ),
    );
  const [direct] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.sellerId, user.id), eq(orders.provider, "escrowcom"), inArray(orders.status, ["funded", "transferring", "inspecting", "disputed", "completed"])))
    .limit(1);
  const history = await db.select().from(payouts).where(eq(payouts.userId, user.id)).orderBy(desc(payouts.createdAt)).limit(50);

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Wallet</h1>
      </div>
      <div className={`${s.stats} ${s.two}`}>
        <div className={s.stat}>
          <span className="kicker">Available</span>
          <b>{formatUsd(balance)}</b>
        </div>
        <div className={s.stat}>
          <span className="kicker">In escrow for you</span>
          <b>{formatUsd(Number(pending?.total ?? 0))}</b>
        </div>
      </div>

      {direct && <Notice tone="info">Sales paid through Escrow.com go straight from there to your bank account. They are not part of this balance.</Notice>}

      <div className={s.split}>
        <Panel title="Withdraw">
          {balance >= MIN_PAYOUT_CENTS ? (
            <WithdrawForm max={(balance / 100).toFixed(2)} />
          ) : (
            <p className="muted">You can withdraw once you have at least {formatUsd(MIN_PAYOUT_CENTS)}. Money from a sale arrives here when the buyer confirms.</p>
          )}
        </Panel>
        <Panel title="Payouts">
          {history.length === 0 ? (
            <p className="muted">No payouts yet.</p>
          ) : (
            <div className={s.rows}>
              {history.map((p) => (
                <div key={p.id} className={s.row}>
                  <div>
                    <span className={s.amount}>{formatUsd(p.amountCents)}</span>
                    <div className={s.rowMeta}>
                      <span>{METHOD[p.method]} {p.destinationHint}</span>
                      <span>{p.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                      {p.reference && <span className="mono">{p.reference}</span>}
                    </div>
                  </div>
                  <Badge tone={p.status === "paid" ? "money" : p.status === "rejected" ? "danger" : "brand"}>{p.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
