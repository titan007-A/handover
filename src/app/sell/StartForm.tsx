"use client";

import { useActionState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { startListing } from "./actions";
import s from "./sell.module.css";

const OPTIONS = [
  { value: "instagram", label: "Instagram", tone: s.ig, placeholder: "instagram.com/yourpage" },
  { value: "youtube", label: "YouTube", tone: s.yt, placeholder: "youtube.com/@yourchannel" },
  { value: "tiktok", label: "TikTok", tone: s.tt, placeholder: "tiktok.com/@yourname" },
];

export function StartForm() {
  const [state, action, pending] = useActionState(startListing, {} as FormState);
  const v = state.values ?? {};
  return (
    <form action={action} className={s.fieldset}>
      {state.message && <Notice tone="err">{state.message}</Notice>}
      <fieldset className={s.fieldset}>
        <legend className={s.legend}>Platform</legend>
        <div className={s.platforms}>
          {OPTIONS.map((o) => (
            <label key={o.value} className={o.tone}>
              <input type="radio" name="platform" value={o.value} defaultChecked={(v.platform ?? "instagram") === o.value} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label="Profile link or @handle"
        name="account"
        placeholder="instagram.com/yourpage"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={v.account}
        error={state.errors?.account}
      />
      <Button type="submit" variant="primary" block disabled={pending}>
        {pending ? "Starting…" : "Start the listing"}
      </Button>
    </form>
  );
}
