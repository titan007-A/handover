import { desc, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { Badge, Button, inputClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { walletBalance } from "@/lib/escrow/ledger";
import { formatUsd } from "@/lib/money";
import { Ban } from "./Ban";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db
    .select({
      user: users,
      sales: sql<number>`(select count(*)::int from orders o where o.seller_id = ${users.id} and o.status = 'completed')`,
      buys: sql<number>`(select count(*)::int from orders o where o.buyer_id = ${users.id} and o.status = 'completed')`,
    })
    .from(users)
    .where(q ? or(ilike(users.email, like), ilike(users.username, like)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(100);
  const wallets = await Promise.all(rows.map((r) => walletBalance(r.user.id)));

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Users</h1>
      </div>
      <form className={s.inline} role="search">
        <input name="q" defaultValue={q} className={inputClass} placeholder="Email or username" aria-label="Search users" />
        <Button type="submit" size="small">Search</Button>
      </form>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr><th>User</th><th>Joined</th><th>Sold</th><th>Bought</th><th>Wallet</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map(({ user: u, sales, buys }, i) => (
              <tr key={u.id}>
                <td>
                  <b>{u.username}</b>
                  <br />
                  <span className="muted">{u.email}</span>
                </td>
                <td className="mono">{u.createdAt.toLocaleDateString("en-GB")}</td>
                <td className="mono">{sales}</td>
                <td className="mono">{buys}</td>
                <td className="mono">{formatUsd(wallets[i] ?? 0)}</td>
                <td>
                  {u.role === "admin" && <Badge tone="brand">admin</Badge>} {u.bannedAt && <Badge tone="danger">banned</Badge>}{" "}
                  {u.emailVerifiedAt ? <Badge>verified email</Badge> : <Badge tone="dark">unverified</Badge>} {u.totpEnabledAt && <Badge>2FA</Badge>}
                  {u.banReason && <div className="muted">{u.banReason}</div>}
                </td>
                <td>{u.id !== admin.id && <Ban id={u.id} banned={Boolean(u.bannedAt)} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
