"use client";

import { useActionState } from "react";
import { Button, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { answerOffer } from "./actions";
import s from "../account.module.css";

export function OfferActions({ id, canAnswer, isBuyer }: { id: string; canAnswer: boolean; isBuyer: boolean }) {
  const [state, action, pending] = useActionState(answerOffer.bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.offerForm}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      {canAnswer && (
        <>
          <Button type="submit" name="do" value="accept" variant="primary" size="small" disabled={pending}>
            Accept
          </Button>
          <span className={s.counter}>
            <input name="amount" className={inputClass} inputMode="decimal" placeholder="Counter, USD" aria-label="Counter amount in USD" />
            <Button type="submit" name="do" value="counter" size="small" disabled={pending}>
              Counter
            </Button>
          </span>
        </>
      )}
      <Button type="submit" name="do" value={isBuyer ? "withdraw" : "decline"} variant="ghost" size="small" disabled={pending}>
        {isBuyer ? "Withdraw" : "Decline"}
      </Button>
    </form>
  );
}
