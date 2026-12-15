"use client";

import { useActionState, useState } from "react";
import { Button, Field, Notice, checkClass, errorClass, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import type { FeePayer } from "@/lib/money";
import { submitListing, updateLiveListing, uploadProof } from "../actions";
import { FeePreview } from "./ListingForm";
import s from "../sell.module.css";

export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={s.code}>
      <span>{code}</span>
      <Button
        size="small"
        onClick={async () => {
          await navigator.clipboard.writeText(code).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function ProofUpload({ id }: { id: string }) {
  const [state, action, pending] = useActionState(uploadProof.bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.fieldset}>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple className={inputClass} required />
      <Button type="submit" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
    </form>
  );
}

export function SubmitForm({ id, ready }: { id: string; ready: boolean }) {
  const [state, action, pending] = useActionState(submitListing.bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.fieldset}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <label className={checkClass}>
        <input type="checkbox" name="confirm" />
        <span>I own this account, the numbers are true, and the code is in the bio or description.</span>
      </label>
      {state.errors?.confirm && <span className={errorClass}>{state.errors.confirm}</span>}
      <Button type="submit" variant="primary" block disabled={pending || !ready}>
        {pending ? "Sending…" : "Send for review"}
      </Button>
    </form>
  );
}

export function LiveEditForm({
  id,
  defaults,
}: {
  id: string;
  defaults: { price: string; openToOffers: boolean; minOffer: string; description: string; feePayer: FeePayer };
}) {
  const [state, action, pending] = useActionState(updateLiveListing.bind(null, id), {} as FormState);
  const [price, setPrice] = useState(defaults.price);
  const [offers, setOffers] = useState(defaults.openToOffers);
  const err = state.errors ?? {};
  return (
    <form action={action} className={s.fieldset} noValidate>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <Field label="Price (USD)" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} error={err.price} />
      <FeePreview price={price} payer={defaults.feePayer} />
      <label className={checkClass}>
        <input type="checkbox" name="openToOffers" checked={offers} onChange={(e) => setOffers(e.target.checked)} />
        <span>Accept offers below the price</span>
      </label>
      {offers && <Field label="Lowest offer (USD, optional)" name="minOffer" inputMode="decimal" defaultValue={defaults.minOffer} error={err.minOffer} />}
      <Field label="Description" name="description" error={err.description}>
        <textarea id="f-description" name="description" className={inputClass} defaultValue={defaults.description} rows={6} maxLength={4000} />
      </Field>
      <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}
