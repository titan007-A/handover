import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { Composer } from "./Composer";
import s from "./chat.module.css";

const time = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export async function Thread({ conversationId, userId, canWrite = true }: { conversationId: string; userId: string; canWrite?: boolean }) {
  const rows = await db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(asc(messages.createdAt)).limit(300);
  return (
    <div>
      <div className={s.thread} aria-live="polite">
        {rows.length === 0 && <p className={s.empty}>No messages yet.</p>}
        {rows.map((m) =>
          m.kind === "event" ? (
            <p key={m.id} className={`${s.msg} ${s.event}`}>{m.body}</p>
          ) : (
            <div key={m.id} className={`${s.msg} ${m.senderId === userId ? s.mine : ""}`}>
              {m.body}
              <time dateTime={m.createdAt.toISOString()}>{time(m.createdAt)}</time>
            </div>
          ),
        )}
      </div>
      {canWrite && <Composer conversationId={conversationId} />}
    </div>
  );
}
