"use client";

import { useActionState } from "react";
import { Button, Field, Notice, checkClass, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/form";
import { approveListing, rejectListing } from "../actions";
import s from "../admin.module.css";

export function Decide({ id, autoCheck }: { id: string; autoCheck: boolean | null }) {
  const [approved, approve, approving] = useActionState(approveListing.bind(null, id), {} as FormState);
  const [rejected, reject, rejecting] = useActionState(rejectListing.bind(null, id), {} as FormState);
  const done = approved.ok ? approved : rejected.ok ? rejected : null;
  if (done) return <Notice tone="ok">{done.message}</Notice>;

  return (
    <div className={s.decide}>
      <form action={approve} className={s.decide}>
        {approved.message && <Notice tone="err">{approved.message}</Notice>}
        {autoCheck === true && <Notice tone="ok">YouTube API: the code is in the channel description.</Notice>}
        {autoCheck === false && <Notice tone="err">YouTube API: the code was not found.</Notice>}
        <label>
          <input type="checkbox" name="ownership" className={checkClass} /> I saw the code on the profile and the screenshots match the numbers
        </label>
        <Button type="submit" variant="primary" disabled={approving}>Approve and publish</Button>
      </form>
      <form action={reject} className={s.decide}>
        <Field label="Or send back with a reason" name="reason" error={rejected.errors?.reason}>
          <textarea id={`f-reason-${id}`} name="reason" className={inputClass} rows={3} maxLength={1000} placeholder="e.g. The code is not in the bio yet." />
        </Field>
        {rejected.message && <Notice tone="err">{rejected.message}</Notice>}
        <Button type="submit" variant="danger" disabled={rejecting}>Send back</Button>
      </form>
    </div>
  );
}
