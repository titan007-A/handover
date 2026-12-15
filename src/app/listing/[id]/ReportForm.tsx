"use client";

import { useActionState } from "react";
import { Button, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { reportListing } from "./actions";
import s from "./listing.module.css";

export function ReportForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reportListing.bind(null, id), {} as FormState);
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <details>
      <summary className={`muted ${s.small}`}>Report this listing</summary>
      <form action={action} className={s.seller}>
        {state.message && <Notice tone="err">{state.message}</Notice>}
        <select name="reason" className={inputClass} aria-label="Reason" defaultValue="not_owner">
          <option value="not_owner">The seller doesn&apos;t own it</option>
          <option value="fake_numbers">The numbers are fake</option>
          <option value="scam">Asked to pay outside Handover</option>
          <option value="prohibited">Not allowed on the market</option>
          <option value="other">Something else</option>
        </select>
        <textarea name="details" className={inputClass} rows={3} maxLength={1000} placeholder="What did you notice?" aria-label="Details" />
        <Button type="submit" size="small" disabled={pending}>Send report</Button>
      </form>
    </details>
  );
}
