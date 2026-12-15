import { desc } from "drizzle-orm";
import { db } from "@/db";
import { outbox } from "@/db/schema";
import { Notice } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { isSandbox } from "@/lib/env";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Emails" };

export default async function AdminEmails() {
  await requireAdmin();
  const rows = await db.select().from(outbox).orderBy(desc(outbox.createdAt)).limit(100);
  // bodies hold sign-in and reset links, so they are only shown on the test site
  const showBodies = isSandbox();

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Emails</h1>
      </div>
      {!showBodies && <Notice tone="info">Email bodies are hidden on the live site because they contain sign-in links.</Notice>}
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr><th>When</th><th>To</th><th>Subject</th><th>Sent</th></tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td className="mono">{m.createdAt.toLocaleString("en-GB")}</td>
                <td>{m.to}</td>
                <td>
                  {showBodies ? (
                    <details>
                      <summary>{m.subject}</summary>
                      <p className={s.pre}>{m.body}</p>
                    </details>
                  ) : (
                    m.subject
                  )}
                </td>
                <td>{m.sentAt ? "yes" : m.error ? `failed: ${m.error}` : "kept here"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
