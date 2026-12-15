import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { payouts, users } from "@/db/schema";
import { Badge } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { unseal } from "@/lib/crypto";
import { formatUsd } from "@/lib/money";
import { Settle } from "./Settle";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Payouts" };

export default async function AdminPayouts() {
  await requireAdmin();
  const rows = await db
    .select({ payout: payouts, username: users.username, email: users.email })
    .from(payouts)
    .innerJoin(users, eq(users.id, payouts.userId))
    .orderBy(desc(payouts.createdAt))
    .limit(100);
  const open = rows.filter((r) => r.payout.status === "requested");
  const done = rows.filter((r) => r.payout.status !== "requested");

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Payouts</h1>
        <span className="mono muted">{formatUsd(open.reduce((n, r) => n + r.payout.amountCents, 0))} to send</span>
      </div>
      {open.length === 0 && <div className={a.empty}><p>No payouts waiting.</p></div>}
      {open.map(({ payout: p, username, email }) => (
        <article key={p.id} className={s.card}>
          <div className={s.cardHead}>
            <span className="kicker">{username} · {email} · {p.createdAt.toLocaleString("en-GB")}</span>
            <h2 className="mono">{formatUsd(p.amountCents)} by {p.method}</h2>
            <details>
              <summary>Show account details</summary>
              <p className={s.pre}>{unseal(p.destination, `payout:${p.userId}`)}</p>
            </details>
          </div>
          <div className={s.cardBody}>
            <Settle id={p.id} />
          </div>
        </article>
      ))}
      {done.length > 0 && (
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr><th>User</th><th>Amount</th><th>Method</th><th>Status</th><th>Reference</th><th>Decided</th></tr>
            </thead>
            <tbody>
              {done.map(({ payout: p, username }) => (
                <tr key={p.id}>
                  <td>{username}</td>
                  <td className="mono">{formatUsd(p.amountCents)}</td>
                  <td>{p.method} {p.destinationHint}</td>
                  <td><Badge tone={p.status === "paid" ? "money" : "danger"}>{p.status}</Badge></td>
                  <td>{p.reference}</td>
                  <td className="mono">{p.decidedAt?.toLocaleString("en-GB")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
