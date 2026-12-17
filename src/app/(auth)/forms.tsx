"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, Notice, checkClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { confirmEmail, requestReset, resetPassword, signIn, signUp, verifySecondFactor } from "./actions";
import s from "./auth.module.css";

const empty: FormState = {};

function Message({ state }: { state: FormState }) {
  if (!state.message) return null;
  return <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice>;
}

export function SignUpForm({ next = "/account" }: { next?: string }) {
  const [state, action, pending] = useActionState(signUp, empty);
  const v = state.values ?? {};

  if (state.ok) {
    return (
      <>
        <Notice tone="ok">Account created. We sent a confirmation link to your email.</Notice>
        {state.link && (
          <Notice tone="info">
            Test mode has no mail server, so here is the link:{" "}
            <a className={s.devLink} href={state.link}>
              {state.link}
            </a>
          </Notice>
        )}
        {next.startsWith("/create") ? <Link href={next}>Go on with your video →</Link> : <Link href="/account">Go to your account →</Link>}
      </>
    );
  }

  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <input type="hidden" name="next" value={next} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={state.errors?.email} />
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        required
        defaultValue={v.username}
        hint="Shown on your listings and reviews."
        error={state.errors?.username}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        hint="At least 10 characters."
        error={state.errors?.password}
      />
      <label className={checkClass}>
        <input type="checkbox" name="terms" defaultChecked={v.terms === "on"} />
        <span>
          I accept the <Link href="/terms">terms</Link> and the <Link href="/privacy">privacy policy</Link>.
        </span>
      </label>
      {state.errors?.terms && <Notice tone="err">{state.errors.terms}</Notice>}
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, empty);
  const v = state.values ?? {};
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={state.errors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={state.errors?.password} />
      <Link href="/forgot" className="muted">
        Forgot your password?
      </Link>
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestReset, empty);
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <Field label="Email" name="email" type="email" autoComplete="email" required error={state.errors?.email} />
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, empty);
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        hint="At least 10 characters. You will be signed out everywhere else."
        error={state.errors?.password}
      />
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}

export function ConfirmEmailForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(confirmEmail, empty);
  if (state.ok) {
    return (
      <>
        <Notice tone="ok">{state.message}</Notice>
        <Link href="/account">Go to your account →</Link>
      </>
    );
  }
  return (
    <form action={action} className={s.form}>
      <Message state={state} />
      <input type="hidden" name="token" value={token} />
      <p>Press the button to confirm this email address belongs to you.</p>
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Confirming…" : "Confirm my email"}
      </Button>
    </form>
  );
}

export function CodeForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verifySecondFactor, empty);
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <input type="hidden" name="next" value={next} />
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus error={state.errors?.code} />
      <Button type="submit" variant="primary" block busy={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
    </form>
  );
}
