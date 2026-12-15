"use client";

import { useActionState } from "react";
import { Button, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { setBan } from "../actions";
import s from "../admin.module.css";

export function Ban({ id, banned }: { id: string; banned: boolean }) {
  const [state, action, pending] = useActionState(setBan.bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.inline}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <input type="hidden" name="ban" value={banned ? "0" : "1"} />
      {!banned && <input name="reason" className={inputClass} placeholder="Reason" aria-label="Ban reason" maxLength={500} />}
      <Button type="submit" size="small" variant={banned ? undefined : "danger"} disabled={pending}>
        {banned ? "Lift ban" : "Ban"}
      </Button>
    </form>
  );
}
