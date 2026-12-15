"use client";

import { useActionState } from "react";
import { Button, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { settlePayout } from "../actions";
import s from "../admin.module.css";

export function Settle({ id }: { id: string }) {
  const [state, action, pending] = useActionState(settlePayout.bind(null, id), {} as FormState);
  if (state.ok) return <Notice tone="ok">Done.</Notice>;
  return (
    <form action={action} className={s.inline}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <input name="reference" className={inputClass} placeholder="Transfer reference, or reason" aria-label="Reference or reason" maxLength={200} />
      <Button type="submit" name="decision" value="paid" variant="primary" size="small" disabled={pending}>Mark paid</Button>
      <Button type="submit" name="decision" value="rejected" variant="ghost" size="small" disabled={pending}>Return to wallet</Button>
    </form>
  );
}
