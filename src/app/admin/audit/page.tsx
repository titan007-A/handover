import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Audit log" };

export default async function AdminAudit() {
  await requireAdmin();
  const rows = await db
    .select({ log: auditLog, actor: users.username })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .orderBy(desc(auditLog.id))
    .limit(300);

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Audit log</h1>
      </div>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>IP</th><th>Data</th></tr>
          </thead>
          <tbody>
            {rows.map(({ log, actor }) => (
              <tr key={log.id}>
                <td className="mono">{log.createdAt.toLocaleString("en-GB")}</td>
                <td>{actor ?? "system"}</td>
                <td className="mono">{log.action}</td>
                <td className="mono">{log.target}</td>
                <td className="mono">{log.ip}</td>
                <td className="mono">{log.data ? JSON.stringify(log.data) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
