"use server";

import { redirect } from "next/navigation";
import { currentUser, requireUser } from "@/lib/auth/session";
import { fail, parseForm, type FormState } from "@/lib/form";
import { briefSchema } from "@/lib/studio/brief";
import {
  changeInWords,
  changeSetting,
  CreateError,
  createVideo,
  creationFor,
  makeFile,
  removeVideo,
  retry,
  saveWords,
  undo,
  type Creation,
  type Setting,
} from "@/lib/studio/creations";
import { studioSet } from "@/lib/studio/client";
import { editSchema } from "@/lib/studio/scenes";

export async function startVideo(_: FormState, form: FormData): Promise<FormState> {
  const { data, errors } = parseForm(briefSchema, form);
  if (!data) return fail(form, errors);
  if (!studioSet()) return fail(form, {}, "Video making is not open yet.");

  const user = await currentUser();
  if (!user) {
    // the idea comes back with them after signing in
    const { idea, look, kind, length, voice, pictures } = data;
    const back = new URLSearchParams({ idea, look, kind, length, voice, ...(pictures && { pictures: "on" }) });
    redirect(`/signup?next=${encodeURIComponent(`/create?${back}`)}`);
  }

  let made: Creation;
  try {
    made = await createVideo(user, data);
  } catch (err) {
    if (err instanceof CreateError) return fail(form, {}, err.message);
    throw err;
  }
  redirect(`/create/${made.publicId}`);
}

async function change(id: string, fn: (row: Creation) => Promise<void>): Promise<FormState> {
  const user = await requireUser(`/create/${id}`);
  const row = await creationFor(String(id), user.id);
  if (!row) return { ok: false, message: "This video was deleted." };
  try {
    await fn(row);
    return { ok: true };
  } catch (err) {
    if (err instanceof CreateError) return { ok: false, message: err.message };
    throw err;
  }
}

export async function askForChange(id: string, request: string, scene?: number) {
  const words = String(request).trim();
  const index = Number.isInteger(scene) && scene! >= 0 && scene! < 30 ? scene : undefined;
  if (!words && index === undefined) return { ok: false, message: "Say what should change." };
  return change(id, (row) => changeInWords(row, words, index));
}

export async function setOption(id: string, setting: Setting) {
  return change(id, (row) => changeSetting(row, setting));
}

export async function editWords(id: string, edit: unknown): Promise<FormState> {
  const parsed = editSchema.safeParse(edit);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the words and try again." };
  return change(id, (row) => saveWords(row, parsed.data));
}

export async function undoChange(id: string) {
  return change(id, undo);
}

export async function tryAgain(id: string) {
  return change(id, retry);
}

export async function makeVideoFile(id: string) {
  return change(id, makeFile);
}

export async function deleteVideo(id: string) {
  const gone = await change(id, removeVideo);
  if (!gone.ok) return gone;
  redirect("/create/videos");
}
