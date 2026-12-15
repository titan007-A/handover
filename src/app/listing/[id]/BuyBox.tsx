"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { buyNow, sendOffer } from "./actions";
import s from "./listing.module.css";

type Props = {
  id: string;
  canOffer: boolean;
  available: boolean;
  own: boolean;
};

export function BuyActions({ id, canOffer, available, own }: Props) {
  const [buyState, buy, buying] = useActionState(buyNow.bind(null, id), {} as FormState);
  const [offerState, offer, offering] = useActionState(sendOffer.bind(null, id), {} as FormState);

  if (own) return <Notice tone="info">This is your listing. <Link href={`/sell/${id}`}>Manage it</Link></Notice>;
  if (!available) return <Notice tone="info">This account is not available right now.</Notice>;
  return (
    <>
      {buyState.message && <Notice tone="err">{buyState.message}</Notice>}
      <form action={buy} id="buy">
        <Button type="submit" variant="primary" block disabled={buying}>
          {buying ? "Reserving…" : "Buy now through escrow"}
        </Button>
      </form>
      {canOffer && (
        <form action={offer} className={s.offerRow} noValidate>
          <Field
            label="Or make an offer (USD)"
            name="amount"
            inputMode="decimal"
            placeholder="e.g. 1200"
            error={offerState.errors?.amount}
          />
          <Button type="submit" disabled={offering}>
            Offer
          </Button>
        </form>
      )}
    </>
  );
}
