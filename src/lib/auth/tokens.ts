import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { emailTokens } from "@/db/schema";
import { randomToken, sha256 } from "@/lib/crypto";

const TTL = { verify: 48 * 60 * 60 * 1000, reset: 60 * 60 * 1000 };

export async function issueToken(userId: string, kind: keyof typeof TTL) {
  const token = randomToken();
  // a new link replaces older ones of the same kind
  await db.delete(emailTokens).where(and(eq(emailTokens.userId, userId), eq(emailTokens.kind, kind)));
  await db.insert(emailTokens).values({ id: sha256(token), userId, kind, expiresAt: new Date(Date.now() + TTL[kind]) });
  return token;
}

// Marks the token used and returns its user, or null if it is unknown, used or expired.
export async function consumeToken(token: string, kind: keyof typeof TTL) {
  if (!token || token.length > 64) return null;
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(emailTokens.id, sha256(token)),
        eq(emailTokens.kind, kind),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: emailTokens.userId });
  return row?.userId ?? null;
}
