import { eq } from "drizzle-orm";
import { db } from "@/db";
import { outbox } from "@/db/schema";
import { env } from "./env";

// Every email is written to the outbox first. With RESEND_API_KEY set it is also sent;
// without it an admin can read it under Admin > Outbox.
export async function sendMail(to: string, subject: string, body: string) {
  const [row] = await db.insert(outbox).values({ to, subject, body }).returning({ id: outbox.id });
  const key = env().RESEND_API_KEY;
  if (!key || !row) return;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env().MAIL_FROM, to, subject, text: body }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`resend ${res.status}`);
    await db.update(outbox).set({ sentAt: new Date() }).where(eq(outbox.id, row.id));
  } catch (err) {
    await db.update(outbox).set({ error: String(err).slice(0, 300) }).where(eq(outbox.id, row.id));
  }
}

export const link = (path: string) => new URL(path, env().APP_URL).toString();
