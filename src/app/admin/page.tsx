import { count, eq, inArray, sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { creations, ledger, listings, orders, payments, payouts, reports, users } from "@/db/schema";
import { Notice } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { feeWaiting } from "@/lib/escrow/held";
import { ACTIVE } from "@/lib/escrow/orders";
import { formatUsd } from "@/lib/money";
import s from "@/app/account/account.module.css";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  await requireAdmin();
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const [queue, active, disputed, payoutsDue, openReports, members, feesWaiting, videos] = await Promise.all([
    n(db.select({ n: count() }).from(listings).where(eq(listings.status, "pending"))),
    n(db.select({ n: count() }).from(orders).where(inArray(orders.status, ACTIVE))),
    n(db.select({ n: count() }).from(orders).where(eq(orders.status, "disputed"))),
    n(db.select({ n: count() }).from(payouts).where(eq(payouts.status, "requested"))),
    n(db.select({ n: count() }).from(reports).where(eq(reports.status, "open"))),
    n(db.select({ n: count() }).from(users)),
    n(db.select({ n: count() }).from(payments).where(feeWaiting)),
    n(db.select({ n: count() }).from(creations)),
  ]);
  const balances = await db
    .select({ account: ledger.account, total: sql<string>`sum(${ledger.amountCents})` })
    .from(ledger)
    .groupBy(ledger.account);
  const balance = (a: string) => Number(balances.find((b) => b.account === a)?.total ?? 0);
  const off = balances.reduce((sum, b) => sum + Number(b.total), 0);

  const tiles: [string, string | number, string][] = [
    ["Waiting for review", queue, "/admin/queue"],
    ["Open disputes", disputed, "/admin/disputes"],
    ["Payouts to send", payoutsDue, "/admin/payouts"],
    ["Open reports", openReports, "/admin/reports"],
    ["Active orders", active, "/admin/orders"],
    ["Members", members, "/admin/users"],
    ["Videos made", videos, "/admin/videos"],
    ["Held in escrow", formatUsd(balance("escrow")), "/admin/orders"],
    ["Fees earned", formatUsd(balance("fees")), "/admin/audit"],
  ];

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Admin</h1>
      </div>
      {off !== 0 ? (
        <Notice tone="err">The ledger is off by {formatUsd(off)}. Stop payouts and check the audit log.</Notice>
      ) : (
        <Notice tone="ok">Books balance. Seller wallets hold {formatUsd(balance("wallet"))}; {formatUsd(balance("payouts"))} is waiting to be paid out.</Notice>
      )}
      {feesWaiting > 0 && (
        <Notice tone="err">
          Escrow.com is keeping our fee on {feesWaiting} {feesWaiting === 1 ? "deal" : "deals"} because it has no bank account to send it to. Save one in our Escrow.com account; the rest happens by itself.
        </Notice>
      )}
      <div className={s.stats}>
        {tiles.map(([label, value, href]) => (
          <Link key={label} className={s.stat} href={href}>
            <span className="kicker">{label}</span>
            <b>{value}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
