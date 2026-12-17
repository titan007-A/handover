import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Limit = { limit: number; windowSec: number };

export const LIMITS = {
  login: { limit: 8, windowSec: 15 * 60 },
  loginIp: { limit: 40, windowSec: 15 * 60 },
  signup: { limit: 5, windowSec: 60 * 60 },
  reset: { limit: 3, windowSec: 60 * 60 },
  message: { limit: 30, windowSec: 60 },
  offer: { limit: 10, windowSec: 60 * 60 },
  listing: { limit: 10, windowSec: 24 * 60 * 60 },
  search: { limit: 120, windowSec: 60 },
  upload: { limit: 40, windowSec: 60 * 60 },
  videoChange: { limit: 40, windowSec: 24 * 60 * 60 },
  videoSave: { limit: 12, windowSec: 24 * 60 * 60 },
  twoFactor: { limit: 6, windowSec: 10 * 60 },
} satisfies Record<string, Limit>;

// Fixed window counter kept in Postgres, so it holds across server instances.
export async function hit(key: string, { limit, windowSec }: Limit) {
  const [row] = await db.execute<{ hits: number; reset_at: Date }>(sql`
    insert into rate_limits (key, hits, reset_at)
    values (${key}, 1, now() + make_interval(secs => ${windowSec}))
    on conflict (key) do update set
      hits = case when rate_limits.reset_at < now() then 1 else rate_limits.hits + 1 end,
      reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
    returning hits, reset_at
  `);
  const hits = Number(row?.hits ?? 0);
  const resetAt = new Date(row?.reset_at ?? Date.now());
  return { ok: hits <= limit, retryAfterSec: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)) };
}

export async function clear(key: string) {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}

export function waitText(seconds: number) {
  return seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
}
