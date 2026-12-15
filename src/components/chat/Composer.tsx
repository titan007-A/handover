"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { Button, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { sendMessage } from "@/app/account/messages/actions";
import s from "./chat.module.css";

export function Composer({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(sendMessage.bind(null, conversationId), {} as FormState);

  // pick up new messages while the tab is open
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <form action={action}>
      {state.message && <Notice tone={state.ok ? "info" : "err"}>{state.message}</Notice>}
      <div className={s.composer}>
        <textarea name="body" className={inputClass} placeholder="Write a message" aria-label="Message" maxLength={2000} required />
        <Button type="submit" variant="primary" disabled={pending}>Send</Button>
      </div>
    </form>
  );
}
