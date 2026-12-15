"use client";

import { useActionState } from "react";
import { Button, Field, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { withdraw } from "./actions";
import s from "../account.module.css";

export function WithdrawForm({ max }: { max: string }) {
  const [state, action, pending] = useActionState(withdraw, {} as FormState);
  return (
    <form action={action} className={s.form} noValidate>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <Field label="Amount (USD)" name="amount" inputMode="decimal" placeholder={max} error={state.errors?.amount} />
      <Field label="Send to" name="method" error={state.errors?.method}>
        <select id="f-method" name="method" className={inputClass} defaultValue="bank">
          <option value="bank">Bank transfer (SWIFT / IBAN)</option>
          <option value="upi">UPI (India)</option>
          <option value="paypal">PayPal</option>
        </select>
      </Field>
      <Field label="Account details" name="destination" error={state.errors?.destination} hint="Bank name, account number and SWIFT, or your UPI ID, or PayPal email. Stored encrypted." autoComplete="off" />
      <Field label="Your password" name="password" type="password" autoComplete="current-password" error={state.errors?.password} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Sending…" : "Request payout"}
      </Button>
    </form>
  );
}
