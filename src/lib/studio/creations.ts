import { and, count, desc, eq, gte, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { sha256 } from "@/lib/crypto";
import { creations } from "@/db/schema";
import type { SessionUser } from "@/lib/auth/session";
import { publicId } from "@/lib/ids";
import { notify } from "@/lib/notify";
import { hit, LIMITS, type Limit } from "@/lib/rate-limit";
import { lookKeys, MAP_LOOKS, voiceKeys, type Brief } from "./brief";
import { StudioAway, StudioError, studioJson } from "./client";
import { applyEdit, scenesOf, type Edit } from "./scenes";
import type { Plan, Step, StudioVideo, VideoView } from "./types";

export const PER_DAY = 3;
// one machine makes them all, and it has other work too
export const ALL_PER_DAY = 25;
const SEND_AGAIN_SEC = 25;

export type Creation = typeof creations.$inferSelect;

// Something to tell the person as it is.
export class CreateError extends Error {}

const dayAgo = () => new Date(Date.now() - 24 * 3_600_000);

// Deleted videos still count, failed ones don't.
async function madeToday(userId?: string, on: Pick<typeof db, "select"> = db) {
  const [row] = await on
    .select({ n: count() })
    .from(creations)
    .where(and(gte(creations.createdAt, dayAgo()), ne(creations.status, "failed"), userId ? eq(creations.userId, userId) : undefined));
  return row?.n ?? 0;
}

export async function leftToday(user: Pick<SessionUser, "id" | "role">) {
  return user.role === "admin" ? null : Math.max(0, PER_DAY - (await madeToday(user.id)));
}

export async function createVideo(user: Pick<SessionUser, "id" | "role">, brief: Brief) {
  const row = await db.transaction(async (tx) => {
    // one at a time, or a burst of clicks would all see room for one more
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('creations'))`);
    if (user.role !== "admin") {
      if ((await madeToday(user.id, tx)) >= PER_DAY) throw new CreateError(`You have made ${PER_DAY} videos in the last 24 hours. You can make more tomorrow.`);
      if ((await madeToday(undefined, tx)) >= ALL_PER_DAY) throw new CreateError("The studio is full for today. Please try again tomorrow.");
    }
    const [made] = await tx
      .insert(creations)
      .values({ publicId: publicId(), userId: user.id, brief, title: brief.idea })
      .returning();
    return made!;
  });
  await send(row);
  return row;
}

export async function creationFor(id: string, userId: string) {
  const [row] = await db
    .select()
    .from(creations)
    .where(and(eq(creations.publicId, id), eq(creations.userId, userId), isNull(creations.deletedAt)));
  return row ?? null;
}

export function creationsOf(userId: string, limit = 60) {
  return db
    .select()
    .from(creations)
    .where(and(eq(creations.userId, userId), isNull(creations.deletedAt)))
    .orderBy(desc(creations.createdAt))
    .limit(limit);
}

const here = (id: string) => `/api/animations/${id}`;

// Hands a waiting video to the studio. If it is off, the next look at the page tries again.
async function send(row: Creation) {
  const [mine] = await db
    .update(creations)
    .set({ triedAt: new Date() })
    .where(
      and(
        eq(creations.id, row.id),
        isNull(creations.studioId),
        isNull(creations.deletedAt),
        or(isNull(creations.triedAt), lt(creations.triedAt, new Date(Date.now() - SEND_AGAIN_SEC * 1000))),
      ),
    )
    .returning();
  if (!mine) return null;
  const { idea, look, kind, length, voice, pictures } = row.brief;
  try {
    const made = await studioJson<StudioVideo>("POST", "/api/animations", { idea, kind, length, voice, style: look, images: pictures });
    await db.update(creations).set({ studioId: made.id, status: "working", updatedAt: new Date() }).where(eq(creations.id, row.id));
    return made;
  } catch (err) {
    if (err instanceof StudioAway) return null;
    // its daily limit: the video waits for tomorrow
    if (err instanceof StudioError && err.status === 409) return null;
    if (!(err instanceof StudioError)) throw err;
    await db.update(creations).set({ status: "failed", updatedAt: new Date() }).where(eq(creations.id, row.id));
    return null;
  }
}

const STEPS: Record<string, Step> = { queued: "queued", drafting: "script", changing: "script", painting: "pictures", voicing: "voice" };
const stateOf = (v: StudioVideo) => (v.status === "ready" || v.status === "failed" ? v.status : "working");

// Names a version of the video by what is in it. The studio's own "last changed" time also
// moves when a file is made.
const versionOf = (v: StudioVideo) => sha256(JSON.stringify([v.plan, v.player])).slice(0, 16);

// The studio keeps the last file after a change, so a file only counts for its own version.
const fresh = (row: Creation, v: StudioVideo) => Boolean(v.render) && row.fileOf === versionOf(v);

async function remember(row: Creation, v: StudioVideo) {
  const next = {
    status: stateOf(v),
    title: v.title || row.title,
    durationSec: v.duration ? Math.round(v.duration) : row.durationSec,
    videoId: v.render?.status === "done" && fresh(row, v) ? v.render.output_id : null,
  } as const;
  if (next.status === row.status && next.title === row.title && next.durationSec === row.durationSec && next.videoId === row.videoId) return;
  await db.update(creations).set({ ...next, updatedAt: new Date() }).where(eq(creations.id, row.id));
}

const PROBLEM = "Something went wrong while making this video. Try again; if it keeps failing, say the idea in other words.";

export async function look(row: Creation, seen?: string): Promise<VideoView> {
  const base = {
    version: "",
    step: null,
    away: false,
    error: null,
    title: row.title,
    hasPictures: row.brief.pictures,
    canUndo: false,
    file: { state: "none", progress: 0 },
  } as const;

  let v: StudioVideo | null = null;
  try {
    v = row.studioId ? await studioJson<StudioVideo>("GET", here(row.studioId)) : await send(row);
  } catch (err) {
    if (err instanceof StudioAway) return { ...base, state: row.status, away: true };
    if (err instanceof StudioError && err.status === 404) return { ...base, state: "failed", error: "The studio no longer has this video. You can delete it and make it again." };
    throw err;
  }
  if (!v) {
    const [now] = await db.select({ status: creations.status }).from(creations).where(eq(creations.id, row.id));
    if (now?.status === "failed") return { ...base, state: "failed", error: PROBLEM };
    return { ...base, state: "waiting", step: "waiting", away: true };
  }
  await remember(row, v);

  const { plan, player } = v;
  const r = fresh(row, v) ? v.render : null;
  const state = stateOf(v);
  const version = versionOf(v);
  return {
    version,
    state,
    step: STEPS[v.status] ?? null,
    away: false,
    error: state === "failed" ? PROBLEM : null,
    title: v.title || row.title,
    hasPictures: v.images,
    canUndo: v.can_undo,
    file: {
      state: !r ? "none" : r.status === "done" ? "ready" : r.status === "failed" ? "failed" : "making",
      progress: r?.progress ?? 0,
    },
    ...(state === "ready" && plan && player && version !== seen
      ? {
          content: {
            player,
            look: plan.style,
            mapLook: plan.look,
            voice: plan.voice,
            caption: plan.caption,
            cta: plan.cta,
            doubts: v.doubts,
            sources: plan.sources.filter((s) => /^https?:\/\//.test(s.url)),
            scenes: scenesOf(plan, player.scenes),
          },
        }
      : {}),
  };
}

// ---- changing a video ----

async function allow(key: string, limit: Limit, message: string) {
  const turn = await hit(key, limit);
  if (!turn.ok) throw new CreateError(message);
}

async function ask(row: Creation, method: "POST" | "PUT" | "PATCH", path: string, body?: unknown, file = false) {
  if (!row.studioId) throw new CreateError("This video has not been started yet.");
  try {
    const v = await studioJson<StudioVideo>(method, here(row.studioId) + path, body);
    if (file) [row] = await db.update(creations).set({ fileOf: versionOf(v) }).where(eq(creations.id, row.id)).returning() as [Creation];
    await remember(row, v);
  } catch (err) {
    if (err instanceof StudioAway) throw new CreateError("The studio is not answering right now. Your video is safe; try again in a few minutes.");
    if (err instanceof StudioError && err.status === 409) throw new CreateError("It is still being worked on. Wait a moment and try again.");
    if (err instanceof StudioError) throw new CreateError("The studio could not do that. Try it another way.");
    throw err;
  }
}

const change = (row: Creation) => allow(`video-change:${row.userId}`, LIMITS.videoChange, "That was a lot of changes for one day. You can go on tomorrow.");

export async function changeInWords(row: Creation, request: string, scene?: number) {
  await change(row);
  await ask(row, "POST", "/change", { request: request.slice(0, 500), ...(scene !== undefined && { scene }) });
}

export type Setting = { look?: string; voice?: string; pictures?: boolean; mapLook?: string };

export async function changeSetting(row: Creation, { look: style, voice, pictures, mapLook }: Setting) {
  const body = {
    ...(style && (lookKeys as string[]).includes(style) && style !== "map" && { style }),
    ...(voice && (voiceKeys as string[]).includes(voice) && { voice }),
    ...(typeof pictures === "boolean" && { images: pictures }),
    ...(MAP_LOOKS.some((m) => m.key === mapLook) && { look: mapLook }),
  };
  if (!Object.keys(body).length) return;
  await change(row);
  await ask(row, "PATCH", "", body);
}

export async function saveWords(row: Creation, edit: Edit) {
  await change(row);
  if (!row.studioId) throw new CreateError("This video has not been started yet.");
  const { plan } = await studioJson<{ plan: Plan | null }>("GET", here(row.studioId)).catch(() => ({ plan: null }));
  if (!plan) throw new CreateError("The studio is not answering right now. Your words are still here; try again in a few minutes.");
  await ask(row, "PUT", "", { plan: applyEdit(plan, edit) });
}

export const undo = (row: Creation) => ask(row, "POST", "/undo");

export async function retry(row: Creation) {
  if (row.studioId) return ask(row, "POST", "/retry");
  await db.update(creations).set({ status: "waiting", triedAt: null }).where(eq(creations.id, row.id));
  await send({ ...row, triedAt: null });
}

export async function makeFile(row: Creation) {
  await allow(`video-save:${row.userId}`, LIMITS.videoSave, "You have saved a lot of videos today. You can go on tomorrow.");
  await ask(row, "POST", "/render", undefined, true);
}

export async function removeVideo(row: Creation) {
  await db.update(creations).set({ deletedAt: new Date() }).where(eq(creations.id, row.id));
  await clearStudio(row);
}

// Takes a deleted video off the studio too. If it is busy or away the timers come back to it.
async function clearStudio({ id, studioId }: Creation) {
  if (!studioId) return;
  const drop = (path: string) =>
    studioJson("DELETE", path).catch((err) => {
      if (!(err instanceof StudioError && err.status === 404)) throw err;
    });
  try {
    const v = await studioJson<StudioVideo>("GET", here(studioId)).catch((err) => {
      if (err instanceof StudioError && err.status === 404) return null;
      throw err;
    });
    if (v?.render) await drop(`/api/jobs/${v.render.job_id}`);
    if (v) await drop(here(studioId));
    await db.update(creations).set({ studioId: null, videoId: null }).where(eq(creations.id, id));
  } catch (err) {
    if (!(err instanceof StudioError || err instanceof StudioAway)) throw err;
  }
}

const open = and(isNull(creations.deletedAt), or(eq(creations.status, "waiting"), eq(creations.status, "working")));

// The list shows how things stand now, without holding the page up for a slow studio.
export async function catchUp(userId: string) {
  const rows = await db.select().from(creations).where(and(eq(creations.userId, userId), open)).limit(3);
  if (!rows.length) return;
  const asked = Promise.all(rows.map((row) => look(row))).catch(() => {});
  await Promise.race([asked, new Promise((done) => setTimeout(done, 2500))]);
}

// For the timers: sends what is still waiting and tells people whose video got ready while
// they were away.
export async function followVideos() {
  const unfinished = await db
    .select()
    .from(creations)
    .where(and(open, lt(creations.createdAt, new Date(Date.now() - 2 * 60_000)), gte(creations.createdAt, new Date(Date.now() - 7 * 24 * 3_600_000))))
    .orderBy(creations.createdAt)
    .limit(10);
  for (const row of unfinished) {
    const view = await look(row);
    if (view.away) break;
    if (view.state === "ready") await notify(row.userId, { title: "Your video is ready", body: view.title, href: `/create/${row.publicId}`, email: true });
  }
  const gone = await db
    .select()
    .from(creations)
    .where(and(isNotNull(creations.deletedAt), isNotNull(creations.studioId)))
    .limit(10);
  for (const row of gone) await clearStudio(row);
}
