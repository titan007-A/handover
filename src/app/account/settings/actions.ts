"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { checkPassword } from "@/lib/auth/password";
import { currentSession, endOtherSessions, requireUser } from "@/lib/auth/session";
import { checkCode, dropSecret, holdSecret, newSecret, openSecret, pendingSecret, sealSecret } from "@/lib/auth/totp";
import { parseForm, type FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { COUNTRIES } from "@/lib/listings/countries";
import { hit, LIMITS, waitText } from "@/lib/rate-limit";

const profileSchema = z.object({
  displayName: z.string().trim().max(60).transform((v) => v || null),
  bio: z.string().trim().max(500).transform((v) => v || null),
  country: z
    .string()
    .transform((v) => v || null)
    .refine((v) => v === null || Object.hasOwn(COUNTRIES, v), "Pick a country from the list."),
});

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/settings");
  const { data, errors } = parseForm(profileSchema, form);
  if (!data) return { errors };
  await db.update(users).set(data).where(eq(users.id, user.id));
  revalidatePath("/account/settings");
  return { ok: true, message: "Saved." };
}

export async function signOutOthers(): Promise<FormState> {
  const session = await currentSession();
  if (!session || session.needsSecondFactor) return { message: "Sign in again." };
  await endOtherSessions(session.user.id, session.id);
  await audit(session.user.id, "user.signed_out_others", session.user.id, undefined, await clientIp());
  revalidatePath("/account/settings");
  return { ok: true, message: "Other devices were signed out." };
}

export async function beginTwoFactor() {
  const user = await requireUser("/account/settings");
  if (user.totpEnabled) return;
  await holdSecret(newSecret(), user.id);
  revalidatePath("/account/settings");
}

export async function enableTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/settings");
  const secret = await pendingSecret(user.id);
  if (!secret) return { message: "The setup timed out. Start again." };
  const limit = await hit(`2fa:${user.id}`, LIMITS.twoFactor);
  if (!limit.ok) return { message: `Too many tries. Wait ${waitText(limit.retryAfterSec)}.` };
  if (!(await checkCode(secret, user.id, String(form.get("code") ?? "")))) return { errors: { code: "That code doesn't match. Check the time on your phone." } };

  await db.update(users).set({ totpSecret: sealSecret(secret, user.id), totpEnabledAt: new Date() }).where(eq(users.id, user.id));
  await dropSecret();
  await audit(user.id, "user.2fa_enabled", user.id, undefined, await clientIp());
  revalidatePath("/account/settings");
  return { ok: true, message: "Two-step login is on." };
}

export async function disableTwoFactor(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/settings");
  const limit = await hit(`2fa:${user.id}`, LIMITS.twoFactor);
  if (!limit.ok) return { message: `Too many tries. Wait ${waitText(limit.retryAfterSec)}.` };
  const [row] = await db.select().from(users).where(eq(users.id, user.id));
  if (!row?.totpSecret) return { message: "Two-step login is already off." };
  const passwordOk = await checkPassword(row.passwordHash, String(form.get("password") ?? ""));
  const codeOk = passwordOk && (await checkCode(openSecret(row.totpSecret, user.id), user.id, String(form.get("code") ?? "")));
  if (!codeOk) return { message: "The password or the code is wrong." };

  await db.update(users).set({ totpSecret: null, totpEnabledAt: null }).where(eq(users.id, user.id));
  await audit(user.id, "user.2fa_disabled", user.id, undefined, await clientIp());
  revalidatePath("/account/settings");
  return { ok: true, message: "Two-step login is off." };
}
