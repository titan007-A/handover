"use client";

import { useActionState, useState } from "react";
import { Button, Field, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { decideDispute } from "../../actions";
import s from "../../admin.module.css";

export function DecideDispute({ id, total }: { id: string; total: string }) {
  const [state, action, pending] = useActionState(decideDispute.bind(null, id), {} as FormState);
  const [outcome, setOutcome] = useState("refund");
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <form
      action={action}
      className={s.decide}
      onSubmit={(e) => {
        if (!window.confirm("Move the money now? This can't be undone.")) e.preventDefault();
      }}
    >
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <Field label="Decision" name="outcome">
        <select id="f-outcome" name="outcome" className={inputClass} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="refund">Refund the buyer in full ({total})</option>
          <option value="release">Release to the seller</option>
          <option value="split">Split</option>
        </select>
      </Field>
      {outcome === "split" && <Field label="Buyer gets back (USD)" name="share" inputMode="decimal" error={state.errors?.share} />}
      <Field label="Note to both sides" name="note" error={state.errors?.note}>
        <textarea id="f-note" name="note" className={inputClass} rows={4} maxLength={2000} />
      </Field>
      <Button type="submit" variant="dark" disabled={pending}>Decide</Button>
    </form>
  );
}
