"use client";

import { useActionState } from "react";
import { Button, Notice } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { resendVerification } from "@/app/(auth)/actions";

export function ResendButton() {
  const [state, action, pending] = useActionState(async () => resendVerification(), {} as FormState);
  return (
    <form action={action}>
      {state.message ? (
        <Notice tone={state.ok ? "ok" : "err"}>
          {state.message}
          {state.link && (
            <>
              {" "}Test mode link: <a href={state.link}>confirm</a>
            </>
          )}
        </Notice>
      ) : (
        <Button type="submit" size="small" disabled={pending}>
          {pending ? "Sending…" : "Send the link again"}
        </Button>
      )}
    </form>
  );
}
