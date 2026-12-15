import { and, eq, gt, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { randomToken, sha256 } from "@/lib/crypto";
import { clientIp, userAgent } from "@/lib/http";

const secure = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = secure ? "__Host-hv" : "hv";
const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  role: "user" | "admin";
  emailVerified: boolean;
  totpEnabled: boolean;
};

export async function startSession(userId: string, { secondFactorDone = false } = {}) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    expiresAt,
    secondFactorAt: secondFactorDone ? new Date() : null,
    ip: await clientIp(),
    userAgent: await userAgent(),
  });
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", expires: expiresAt });
}

export const currentSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 64) return null;

  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.user.bannedAt) return null;

  const { session, user } = row;
  return {
    id: session.id,
    needsSecondFactor: Boolean(user.totpEnabledAt) && !session.secondFactorAt,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      emailVerified: Boolean(user.emailVerifiedAt),
      totpEnabled: Boolean(user.totpEnabledAt),
    } satisfies SessionUser,
  };
});

export async function currentUser() {
  const session = await currentSession();
  return session && !session.needsSecondFactor ? session.user : null;
}

export async function requireUser(next = "/account") {
  const session = await currentSession();
  if (session?.needsSecondFactor) redirect(`/login/code?next=${encodeURIComponent(next)}`);
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  return session.user;
}

export async function requireAdmin() {
  const user = await currentUser();
  // a 404, not a 403: the admin area should not announce itself
  if (!user || user.role !== "admin") notFound();
  return user;
}

export async function markSecondFactor(sessionId: string) {
  await db.update(sessions).set({ secondFactorAt: new Date() }).where(eq(sessions.id, sessionId));
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

export async function endOtherSessions(userId: string, keepSessionId?: string) {
  await db
    .delete(sessions)
    .where(keepSessionId ? and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)) : eq(sessions.userId, userId));
}

// Listing, offering and buying need a confirmed email.
export async function requireVerifiedUser(next = "/account") {
  const user = await requireUser(next);
  if (!user.emailVerified) redirect("/account?verify=1");
  return user;
}
