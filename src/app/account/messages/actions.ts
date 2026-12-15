"use server";

import { revalidatePath } from "next/cache";
import { requireVerifiedUser } from "@/lib/auth/session";
import { ChatError, postMessage } from "@/lib/deals/chat";
import type { FormState } from "@/lib/form";
import { hit, LIMITS, waitText } from "@/lib/rate-limit";

export async function sendMessage(conversationId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireVerifiedUser("/account/messages");
  const limit = await hit(`message:${user.id}`, LIMITS.message);
  if (!limit.ok) return { message: `Slow down a little. Try again in ${waitText(limit.retryAfterSec)}.` };
  try {
    const { masked } = await postMessage(conversationId, user.id, String(form.get("body") ?? ""));
    revalidatePath(`/account/messages/${conversationId}`);
    return masked ? { ok: true, message: "Sent. Contact details were hidden: keep the deal inside escrow until it is paid." } : { ok: true };
  } catch (err) {
    if (err instanceof ChatError) return { message: err.message };
    throw err;
  }
}
