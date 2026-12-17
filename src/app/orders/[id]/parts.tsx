"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { Button, Field, Notice, checkClass, errorClass, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import type { Checkout } from "@/lib/payments/types";
import {
  beginHandover,
  confirmRazorpay,
  dispute,
  replaceCredentials,
  revealCredentials,
  review,
  sign,
  startPayment,
} from "./actions";
import s from "./order.module.css";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayCtor = new (opts: Record<string, unknown>) => { open: () => void };

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay did not load")));
    script.onerror = () => reject(new Error("Razorpay did not load"));
    document.head.appendChild(script);
  });
}

export function PayButtons({ id, methods }: { id: string; methods: { name: string; label: string; note: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const [busy, startBusy] = useTransition();

  function pay(name: string) {
    setMessage(undefined);
    startBusy(async () => {
      const result = (await startPayment(id, name)) as FormState & { checkout?: Checkout };
      if (result?.message) return setMessage(result.message);
      const checkout = result?.checkout;
      if (checkout?.kind !== "razorpay") return;
      try {
        const Razorpay = await loadRazorpay();
        new Razorpay({
          key: checkout.keyId,
          order_id: checkout.orderId,
          amount: checkout.amount,
          currency: checkout.currency,
          name: "Handover escrow",
          handler: async (r: RazorpayResponse) => {
            const done = await confirmRazorpay(id, r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature);
            if (done.message && !done.ok) setMessage(done.message);
            router.refresh();
          },
        }).open();
      } catch {
        setMessage("The payment window could not open. Check your connection and try again.");
      }
    });
  }

  if (methods.length === 0) return <Notice tone="err">Payments are not set up yet. Please try again later.</Notice>;
  return (
    <div className={s.methods}>
      {message && <Notice tone="err">{message}</Notice>}
      {methods.map((m) => (
        <div key={m.name} className={s.stack}>
          <Button variant="primary" block busy={busy} onClick={() => pay(m.name)}>
            {busy ? "Opening checkout…" : `Pay with ${m.label}`}
          </Button>
          <span className="muted">{m.note}</span>
        </div>
      ))}
    </div>
  );
}

// Buttons for one-step actions (cancel, confirm, handed over). Asks first when `confirm` is set.
export function ActionButton({
  action,
  label,
  confirm,
  variant,
}: {
  action: () => Promise<FormState>;
  label: string;
  confirm?: string;
  variant?: "primary" | "danger" | "dark";
}) {
  const [state, run, pending] = useActionState(async () => action(), {} as FormState);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={s.stack}
    >
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <Button type="submit" variant={variant} block busy={pending}>
        {pending ? "Working…" : label}
      </Button>
    </form>
  );
}

export function HandoverForm({ id, youtube, update }: { id: string; youtube: boolean; update?: boolean }) {
  const [state, action, pending] = useActionState((update ? replaceCredentials : beginHandover).bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.stack}>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <Field
        label={youtube ? "Notes for the buyer (optional)" : "Login details"}
        name="credentials"
        hint="Sealed with encryption. Only the buyer can open it, and every opening is logged."
      >
        <textarea
          id="f-credentials"
          name="credentials"
          className={inputClass}
          rows={5}
          maxLength={4000}
          autoComplete="off"
          spellCheck={false}
          placeholder={youtube ? "e.g. which Google account to invite" : "Username, password, email login, backup codes"}
        />
      </Field>
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Saving…" : update ? "Update the details" : "Start the handover"}
      </Button>
    </form>
  );
}

export function SignForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(sign.bind(null, id), {} as FormState);
  return (
    <form action={action} className={s.stack} noValidate>
      {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
      <Field label="Your full name" name="name" autoComplete="name" maxLength={80} defaultValue={state.values?.name} error={state.errors?.name} hint="Exactly as on your ID. It goes on the agreement, which Escrow.com and the other side get to see." />
      <label className={checkClass}>
        <input type="checkbox" name="agree" />
        <span>I have read the agreement and sign it electronically.</span>
      </label>
      {state.errors?.agree && <span className={errorClass}>{state.errors.agree}</span>}
      <Button type="submit" variant="primary" block busy={pending}>{pending ? "Signing…" : "Sign the agreement"}</Button>
    </form>
  );
}

export function SealedBox({ id }: { id: string }) {
  const [text, setText] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  if (text) return <pre className={s.secret}>{text}</pre>;
  return (
    <div className={s.stack}>
      {message && <Notice tone="err">{message}</Notice>}
      <Button
        variant="dark"
        busy={pending}
        onClick={() =>
          start(async () => {
            const r = await revealCredentials(id);
            if (r.text) setText(r.text);
            else setMessage(r.message);
          })
        }
      >
        {pending ? "Opening…" : "Open the sealed login details"}
      </Button>
      <span className="muted">Opening is logged in the order history.</span>
    </div>
  );
}

export function DisputeForm({ id, buyer }: { id: string; buyer: boolean }) {
  const [state, action, pending] = useActionState(dispute.bind(null, id), {} as FormState);
  return (
    <details>
      <summary className="muted">Something wrong? Open a dispute</summary>
      <form action={action} className={s.stack}>
        {state.message && <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>}
        <select name="reason" className={inputClass} aria-label="Reason" defaultValue={buyer ? "not_as_described" : "buyer_unresponsive"}>
          {buyer ? (
            <>
              <option value="not_as_described">Not as described</option>
              <option value="no_access">I can&apos;t get into the account</option>
              <option value="taken_back">The seller took it back</option>
              <option value="seller_unresponsive">The seller stopped answering</option>
            </>
          ) : (
            <option value="buyer_unresponsive">The buyer stopped answering</option>
          )}
          <option value="other">Something else</option>
        </select>
        <Field label="What happened" name="details" error={state.errors?.details}>
          <textarea id="f-details" name="details" className={inputClass} rows={4} maxLength={3000} />
        </Field>
        <Button type="submit" variant="danger" busy={pending}>Open dispute</Button>
      </form>
    </details>
  );
}

export function ReviewForm({ id, about }: { id: string; about: string }) {
  const [state, action, pending] = useActionState(review.bind(null, id), {} as FormState);
  if (state.ok) return <Notice tone="ok">{state.message}</Notice>;
  return (
    <form action={action} className={s.stack}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <span>How was the deal with {about}?</span>
      <div className={s.stars} role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n}>
            <input type="radio" name="rating" value={n} defaultChecked={n === 5} />
            {n}★
          </label>
        ))}
      </div>
      <textarea name="body" className={inputClass} rows={3} maxLength={1000} placeholder="A few words for other buyers (optional)" aria-label="Review" />
      <Button type="submit" busy={pending}>Post review</Button>
    </form>
  );
}
