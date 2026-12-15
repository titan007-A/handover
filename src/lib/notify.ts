import { and, count, eq, isNull } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { notifications, users } from "@/db/schema";
import { link, sendMail } from "./mail";

type Note = { title: string; body?: string; href?: string; email?: boolean };

export async function notify(userId: string, note: Note, tx: DbOrTx = db) {
  await tx.insert(notifications).values({ userId, title: note.title, body: note.body ?? "", href: note.href });
  if (!note.email) return;
  const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (user) {
    const lines = [note.body, note.href && link(note.href)].filter(Boolean).join("\n\n");
    await sendMail(user.email, note.title, lines);
  }
}

export async function unreadCount(userId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row?.n ?? 0;
}
