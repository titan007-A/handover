import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { syncDeal } from "@/lib/escrow/held";
import { hit } from "@/lib/rate-limit";

const schema = z.object({ transaction_id: z.coerce.number().int().positive() });

// Escrow.com does not sign webhooks. Nothing in the body is trusted except which deal to look up.
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Bad request", { status: 400 });
  const ref = String(parsed.data.transaction_id);

  const [known] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.providerRef, ref), eq(payments.provider, "escrowcom")));
  if (!known) return new Response("Unknown deal");

  const turn = await hit(`escrowcom:${ref}`, { limit: 30, windowSec: 60 });
  if (!turn.ok) return new Response("Too many requests", { status: 429, headers: { "retry-after": String(turn.retryAfterSec) } });

  await syncDeal(ref);
  return new Response("OK");
}
