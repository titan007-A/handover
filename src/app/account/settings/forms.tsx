"use client";

import { useActionState } from "react";
import { Button, Field, Notice, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { changePassword } from "@/app/(auth)/actions";
import { disableTwoFactor, enableTwoFactor, saveProfile, signOutOthers } from "./actions";
import s from "../account.module.css";

const empty: FormState = {};

function Message({ state }: { state: FormState }) {
  return state.message ? <Notice tone={state.ok ? "ok" : "err"}>{state.message}</Notice> : null;
}

type Profile = { displayName: string; bio: string; country: string };

export function ProfileForm({ profile, countries }: { profile: Profile; countries: [string, string][] }) {
  const [state, action, pending] = useActionState(saveProfile, empty);
  return (
    <form action={action} className={s.form}>
      <Message state={state} />
      <Field label="Display name" name="displayName" defaultValue={profile.displayName} maxLength={60} error={state.errors?.displayName} />
      <Field label="About you" name="bio" error={state.errors?.bio} hint="Shown on your public profile. No contact details.">
        <textarea id="f-bio" name="bio" className={inputClass} rows={3} maxLength={500} defaultValue={profile.bio} />
      </Field>
      <Field label="Country" name="country" error={state.errors?.country}>
        <select id="f-country" name="country" className={inputClass} defaultValue={profile.country}>
          <option value="">Not shown</option>
          {countries.map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
      </Field>
      <Button type="submit" disabled={pending}>Save profile</Button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, empty);
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <Field label="Current password" name="password" type="password" autoComplete="current-password" error={state.errors?.password} />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" hint="At least 10 characters." error={state.errors?.newPassword} />
      <Button type="submit" disabled={pending}>Change password</Button>
    </form>
  );
}

export function SignOutOthers() {
  const [state, action, pending] = useActionState(signOutOthers, empty);
  return (
    <form action={action} className={s.form}>
      <Message state={state} />
      <Button type="submit" variant="ghost" disabled={pending}>Sign out everywhere else</Button>
    </form>
  );
}

export function EnableTwoFactor() {
  const [state, action, pending] = useActionState(enableTwoFactor, empty);
  return (
    <form action={action} className={s.form} noValidate>
      <Message state={state} />
      <Field label="6-digit code from the app" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} error={state.errors?.code} />
      <Button type="submit" variant="primary" disabled={pending}>Turn on</Button>
    </form>
  );
}

export function DisableTwoFactor() {
  const [state, action, pending] = useActionState(disableTwoFactor, empty);
  return (
    <details>
      <summary className="muted">Turn off two-step login</summary>
      <form action={action} className={s.form} noValidate>
        <Message state={state} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <Field label="Code from the app" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
        <Button type="submit" variant="danger" disabled={pending}>Turn off</Button>
      </form>
    </details>
  );
}
