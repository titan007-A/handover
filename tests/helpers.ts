import { sql } from "drizzle-orm";
import { db } from "@/db";
import { listings, users } from "@/db/schema";
import { publicId, verifyCode } from "@/lib/ids";

export async function reset() {
  await db.execute(sql`
    truncate users, listings, orders, offers, conversations, messages, payments, ledger, vault, disputes,
      reviews, payouts, notifications, outbox, webhook_events, rate_limits, order_events, audit_log cascade
  `);
}

let n = 0;

export async function makeUser(role: "user" | "admin" = "user") {
  n += 1;
  const [user] = await db
    .insert(users)
    .values({ email: `u${n}@test.dev`, username: `user${n}`, passwordHash: "x", role, emailVerifiedAt: new Date() })
    .returning();
  return user!;
}

export async function makeListing(sellerId: string, priceCents = 100_000, extra: Partial<typeof listings.$inferInsert> = {}) {
  n += 1;
  const [listing] = await db
    .insert(listings)
    .values({
      publicId: publicId(),
      sellerId,
      platform: "instagram",
      handle: `acct${n}`,
      title: `Test account ${n}`,
      niche: "fitness",
      followers: 50_000,
      priceCents,
      status: "live",
      verifyCode: verifyCode(),
      ...extra,
    })
    .returning();
  return listing!;
}
