"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireVerifiedUser } from "@/lib/auth/session";
import { OfferError, replyToOffer } from "@/lib/deals/offers";
import type { FormState } from "@/lib/form";
import { parseUsd } from "@/lib/money";

export async function answerOffer(offerId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser("/account/offers");
  const action = String(form.get("do"));
  let result;
  try {
    if (action === "counter") {
      const amount = parseUsd(String(form.get("amount") ?? ""));
      if (amount === null) return { message: "Enter the counter amount in US dollars." };
      result = await replyToOffer(offerId, user.id, { action: "counter", amountCents: amount });
    } else if (action === "accept" || action === "decline" || action === "withdraw") {
      result = await replyToOffer(offerId, user.id, { action });
    } else {
      return { message: "Pick an action." };
    }
  } catch (err) {
    if (err instanceof OfferError) return { message: err.message };
    throw err;
  }
  if (result.order) redirect(`/orders/${result.order.publicId}`);
  revalidatePath("/account/offers");
  return { ok: true };
}
