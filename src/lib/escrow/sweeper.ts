import { and, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, emailTokens, rateLimits, sessions, vault } from "@/db/schema";
import { expireOffers } from "@/lib/deals/offers";
import { refreshSearchWords } from "@/lib/listings/queries";
import { hit } from "@/lib/rate-limit";
import { studioSet } from "@/lib/studio/client";
import { followVideos } from "@/lib/studio/creations";
import { sweepHeld } from "./held";
import { sweep } from "./orders";

// Everything time-based in one place. Runs from the daily cron and, at most every five
// minutes, after page views, so deadlines hold on hosting plans with sparse cron.
export async function runTimers() {
  const orderResult = { ...(await sweep()), ...(await sweepHeld()) };
  const expiredOffers = await expireOffers();
  await refreshSearchWords();
  if (studioSet()) await followVideos();

  // login details are not kept once a deal is closed for a week
  await db.delete(vault).where(
    sql`${vault.orderId} in (select id from orders where status in ('completed', 'refunded') and closed_at < now() - interval '7 days')`,
  );
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
  await db.delete(auditLog).where(lt(auditLog.createdAt, sql`now() - interval '12 months'`));
  await db.delete(emailTokens).where(or(lt(emailTokens.expiresAt, new Date()), and(isNull(emailTokens.usedAt), lt(emailTokens.createdAt, sql`now() - interval '30 days'`))));
  return { ...orderResult, expiredOffers };
}

export async function maybeSweep() {
  const turn = await hit("timers", { limit: 1, windowSec: 300 });
  if (turn.ok) await runTimers();
}

