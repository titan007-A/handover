"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { checkPassword } from "@/lib/auth/password";
import { requireVerifiedUser } from "@/lib/auth/session";
import { PayoutError, requestPayout } from "@/lib/escrow/payouts";
import { parseForm, type FormState } from "@/lib/form";
import { clientIp } from "@/lib/http";
import { parseUsd } from "@/lib/money";
import { hit, LIMITS, waitText } from "@/lib/rate-limit";

const schema = z.object({
  amount: z.string().transform((v, ctx) => {
    const cents = parseUsd(v);
    if (cents === null) ctx.addIssue({ code: "custom", message: "Enter an amount in US dollars." });
    return cents ?? 0;
  }),
  method: z.enum(["bank", "upi", "paypal"]),
  destination: z.string().trim().min(5, "Add where the money should go.").max(300),
  password: z.string().min(1, "Enter your password to confirm."),
});

export async function withdraw(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser("/account/wallet");
  const { data, errors } = parseForm(schema, form);
  if (!data) return { errors };

  const limit = await hit(`payout:${user.id}`, LIMITS.twoFactor);
  if (!limit.ok) return { message: `Too many attempts. Try again in ${waitText(limit.retryAfterSec)}.` };
  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.id));
  if (!(await checkPassword(row?.hash ?? null, data.password))) return { errors: { password: "That is not your password." } };

  try {
    const payout = await requestPayout(user.id, data.amount, data.method, data.destination);
    await audit(user.id, "payout.requested", payout.id, { amountCents: data.amount, method: data.method }, await clientIp());
  } catch (err) {
    if (err instanceof PayoutError) return { errors: { amount: err.message } };
    throw err;
  }
  revalidatePath("/account/wallet");
  return { ok: true, message: "Payout requested. We send payouts within two working days." };
}
