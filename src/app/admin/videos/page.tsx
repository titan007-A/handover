import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { creations, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { LOOKS, labelOf } from "@/lib/studio/brief";
import { studioHealth } from "@/lib/studio/health";
import a from "@/app/account/account.module.css";

export const metadata = { title: "Videos" };

export default async function AdminVideos() {
  await requireAdmin();
  const [health, rows] = await Promise.all([
    studioHealth(),
    db
      .select({ id: creations.id, brief: creations.brief, title: creations.title, status: creations.status, deletedAt: creations.deletedAt, createdAt: creations.createdAt, username: users.username })
      .from(creations)
      .innerJoin(users, eq(users.id, creations.userId))
      .orderBy(desc(creations.createdAt))
      .limit(100),
  ]);

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Videos</h1>
      </div>
      <p>{health}</p>
      {rows.length === 0 ? (
        <p className="muted">Nobody has made a video yet.</p>
      ) : (
        <div className={a.rows}>
          {rows.map((v) => (
            <div key={v.id} className={a.row}>
              <div>
                <span className={a.rowTitle}>{v.title}</span>
                <p className="muted">
                  {v.username} · {labelOf(LOOKS, v.brief.look)} · {v.deletedAt ? "deleted" : v.status}
                  {v.title !== v.brief.idea && <> · “{v.brief.idea}”</>}
                </p>
              </div>
              <span className="mono muted">{v.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
