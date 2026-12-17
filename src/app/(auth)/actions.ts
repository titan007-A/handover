"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { checkPassword, hashPassword, passwordProblem } from "@/lib/auth/password";
import { currentSession, endOtherSessions, endSession, markSecondFactor, requireUser, startSession } from "@/lib/auth/session";
import { checkCode, openSecret } from "@/lib/auth/totp";
import { issueToken, consumeToken } from "@/lib/auth/tokens";
import { isSandbox } from "@/lib/env";
import { fail, parseForm, type FormState } from "@/lib/form";
import { clientIp, safeNext } from "@/lib/http";
import { link, sendMail } from "@/lib/mail";
import { clear, hit, LIMITS, waitText } from "@/lib/rate-limit";

const email = z.string().trim().toLowerCase().max(254).email("Enter a valid email address.");

const signUpSchema = z.object({
  email,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "3–24 characters: letters, numbers and _ only."),
  password: z.string(),
  terms: z.literal("on", { message: "You need to accept the terms to continue." }),
  next: z.string().optional(),
});

const RESERVED = new Set(["admin", "handover", "support", "help", "escrow", "system", "root", "staff"]);

async function sendVerification(userId: string, to: string) {
  const token = await issueToken(userId, "verify");
  const url = link(`/verify?token=${token}`);
  await sendMail(to, "Confirm your email for Handover", `Confirm your email address:\n\n${url}\n\nThe link works for 48 hours.`);
  return url;
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const { data, errors } = parseForm(signUpSchema, form);
  if (!data) return fail(form, errors);

  const weak = passwordProblem(data.password, data.email);
  if (weak) return fail(form, { password: weak });
  if (RESERVED.has(data.username)) return fail(form, { username: "That username is taken." });

  const ip = await clientIp();
  const limit = await hit(`signup:${ip}`, LIMITS.signup);
  if (!limit.ok) return fail(form, {}, `Too many sign-ups from this network. Try again in ${waitText(limit.retryAfterSec)}.`);

  const passwordHash = await hashPassword(data.password);
  const [user] = await db
    .insert(users)
    .values({ email: data.email, username: data.username, passwordHash })
    .onConflictDoNothing()
    .returning({ id: users.id });

  if (!user) {
    const [taken] = await db.select({ email: users.email }).from(users).where(eq(users.email, data.email));
    return fail(form, taken ? { email: "There is already an account with this email." } : { username: "That username is taken." });
  }

  await audit(user.id, "user.signup", user.id, undefined, ip);
  const url = await sendVerification(user.id, data.email);
  await startSession(user.id, { secondFactorDone: true });

  if (isSandbox()) return { ok: true, link: url, message: "Account created." };
  redirect(safeNext(data.next, "/account?welcome=1"));
}

const signInSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(200), next: z.string().optional() });

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const { data, errors } = parseForm(signInSchema, form);
  if (!data) return fail(form, errors);

  const ip = await clientIp();
  const byEmail = await hit(`login:${data.email}`, LIMITS.login);
  const byIp = await hit(`login-ip:${ip}`, LIMITS.loginIp);
  if (!byEmail.ok || !byIp.ok) {
    const wait = Math.max(byEmail.ok ? 0 : byEmail.retryAfterSec, byIp.ok ? 0 : byIp.retryAfterSec);
    return fail(form, {}, `Too many attempts. Try again in ${waitText(wait)}.`);
  }

  const [user] = await db.select().from(users).where(eq(users.email, data.email));
  const valid = await checkPassword(user?.passwordHash ?? null, data.password);
  if (!user || !valid) {
    await audit(user?.id ?? null, "user.login_failed", data.email, undefined, ip);
    return fail(form, {}, "Email or password is wrong.");
  }
  if (user.bannedAt) return fail(form, {}, "This account has been suspended. Contact support if you think this is a mistake.");

  await clear(`login:${data.email}`);
  await startSession(user.id, { secondFactorDone: !user.totpEnabledAt });
  await audit(user.id, "user.login", user.id, undefined, ip);

  const next = safeNext(data.next);
  if (user.totpEnabledAt) redirect(`/login/code?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function signOut() {
  await endSession();
  redirect("/");
}

export async function resendVerification(): Promise<FormState> {
  const user = await requireUser();
  if (user.emailVerified) return { ok: true, message: "Your email is already confirmed." };
  const limit = await hit(`verify:${user.id}`, LIMITS.reset);
  if (!limit.ok) return { message: `Please wait ${waitText(limit.retryAfterSec)} before asking again.` };
  const url = await sendVerification(user.id, user.email);
  return { ok: true, message: `We sent a new link to ${user.email}.`, link: isSandbox() ? url : undefined };
}

export async function confirmEmail(_: FormState, form: FormData): Promise<FormState> {
  const userId = await consumeToken(String(form.get("token") ?? ""), "verify");
  if (!userId) return { message: "This link has expired or was already used. Sign in and ask for a new one." };
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
  await audit(userId, "user.email_verified", userId);
  return { ok: true, message: "Your email is confirmed." };
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return fail(form, { email: "Enter a valid email address." });

  const ip = await clientIp();
  const limit = await hit(`reset:${ip}`, LIMITS.reset);
  if (!limit.ok) return fail(form, {}, `Too many requests. Try again in ${waitText(limit.retryAfterSec)}.`);

  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, parsed.data));
  if (user) {
    const token = await issueToken(user.id, "reset");
    await sendMail(
      parsed.data,
      "Reset your Handover password",
      `Someone asked to reset the password for this account. If it was you, open:\n\n${link(`/reset?token=${token}`)}\n\nThe link works for one hour. If it wasn't you, ignore this email.`,
    );
    await audit(user.id, "user.reset_requested", user.id, undefined, ip);
  }
  // same answer either way, so the form can't be used to find out who has an account
  return { ok: true, message: "If that email has an account, a reset link is on its way." };
}

const resetSchema = z.object({ token: z.string().min(10).max(64), password: z.string() });

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const { data } = parseForm(resetSchema, form);
  if (!data) return { message: "This reset link is not valid." };

  const weak = passwordProblem(data.password);
  if (weak) return { errors: { password: weak } };

  const userId = await consumeToken(data.token, "reset");
  if (!userId) return { message: "This reset link has expired or was already used. Ask for a new one." };

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(data.password), emailVerifiedAt: new Date() })
    .where(eq(users.id, userId));
  await endOtherSessions(userId);
  await audit(userId, "user.password_reset", userId, undefined, await clientIp());
  await startSession(userId, { secondFactorDone: false });
  redirect("/account");
}

const changeSchema = z.object({ password: z.string().min(1, "Enter your current password."), newPassword: z.string() });

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const session = await currentSession();
  if (!session || session.needsSecondFactor) redirect("/login");
  const { data, errors } = parseForm(changeSchema, form);
  if (!data) return { errors };

  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, session.user.id));
  if (!(await checkPassword(row?.hash ?? null, data.password))) return { errors: { password: "That is not your current password." } };
  const weak = passwordProblem(data.newPassword, session.user.email);
  if (weak) return { errors: { newPassword: weak } };

  await db.update(users).set({ passwordHash: await hashPassword(data.newPassword) }).where(eq(users.id, session.user.id));
  await endOtherSessions(session.user.id, session.id);
  await audit(session.user.id, "user.password_changed", session.user.id, undefined, await clientIp());
  return { ok: true, message: "Password changed. Other devices were signed out." };
}

export async function verifySecondFactor(_: FormState, form: FormData): Promise<FormState> {
  const session = await currentSession();
  if (!session) redirect("/login");
  const next = safeNext(String(form.get("next") ?? ""));
  if (!session.needsSecondFactor) redirect(next);

  const limit = await hit(`2fa:${session.user.id}`, LIMITS.twoFactor);
  if (!limit.ok) return { message: `Too many tries. Wait ${waitText(limit.retryAfterSec)}.` };
  const [row] = await db.select({ secret: users.totpSecret }).from(users).where(eq(users.id, session.user.id));
  const ok = row?.secret && (await checkCode(openSecret(row.secret, session.user.id), session.user.id, String(form.get("code") ?? "")));
  if (!ok) {
    await audit(session.user.id, "user.2fa_failed", session.user.id, undefined, await clientIp());
    return { errors: { code: "That code is not right. Codes change every 30 seconds." } };
  }
  await markSecondFactor(session.id);
  await clear(`2fa:${session.user.id}`);
  redirect(next);
}
