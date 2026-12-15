"use client";

import { useActionState, useState } from "react";
import { Button, Field, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { decideDispute } from "../../actions";
import s from "../../admin.module.css";

export function DecideDispute({ id, total, held }: { id: string; total: string; held: boolean }) {
  const [state, action, pending] = useActionState(decideDispute.bind(null, id), {} as FormState);
  const [outcome, setOutcome] = useState("refund");
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <form
      action={action}
      className={s.decide}
      onSubmit={(e) => {
        const ask = held && outcome === "release" ? "Send this decision to both sides?" : "Move the money now? This can't be undone.";
        if (!window.confirm(ask)) e.preventDefault();
      }}
    >
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <Field label="Decision" name="outcome">
        <select id="f-outcome" name="outcome" className={inputClass} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="refund">Refund the buyer in full ({total})</option>
          <option value="release">{held ? "Side with the seller" : "Release to the seller"}</option>
          {!held && <option value="split">Split</option>}
        </select>
      </Field>
      {held && (
        <p className="muted">
          Escrow.com holds this money. A refund cancels the deal there. Siding with the seller only records the decision: the seller is paid when the buyer accepts or the check period ends. If the buyer already rejected it there, Escrow.com decides who is paid.
        </p>
      )}
      {outcome === "split" && <Field label="Buyer gets back (USD)" name="share" inputMode="decimal" error={state.errors?.share} />}
      <Field label="Note to both sides" name="note" error={state.errors?.note}>
        <textarea id="f-note" name="note" className={inputClass} rows={4} maxLength={2000} />
      </Field>
      <Button type="submit" variant="dark" busy={pending}>Decide</Button>
    </form>
  );
}
