import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { creations, notifications } from "@/db/schema";
import { briefSchema, type Brief } from "@/lib/studio/brief";
import { studioFile } from "@/lib/studio/client";
import { ALL_PER_DAY, changeInWords, changeSetting, createVideo, creationFor, followVideos, leftToday, look, makeFile, PER_DAY, removeVideo, saveWords } from "@/lib/studio/creations";
import { applyEdit, scenesOf } from "@/lib/studio/scenes";
import { FakeStudio } from "./fake-studio";
import { makeUser, reset } from "./helpers";

let studio: FakeStudio;

beforeEach(async () => {
  await reset();
  studio = new FakeStudio();
  vi.stubGlobal("fetch", studio.fetch);
});
afterEach(() => vi.unstubAllGlobals());

const brief: Brief = { idea: "Why cats land on their feet", look: "glow", kind: "auto", length: "short", voice: "auto", pictures: false };
const now = async (id: string) => (await db.select().from(creations).where(eq(creations.id, id)))[0]!;
const later = (id: string, seconds: number) => db.update(creations).set({ triedAt: new Date(Date.now() - seconds * 1000), createdAt: new Date(Date.now() - 10 * 60_000) }).where(eq(creations.id, id));

async function ready(user?: Awaited<ReturnType<typeof makeUser>>) {
  user ??= await makeUser();
  const { id } = await createVideo(user, brief);
  studio.finish();
  await look(await now(id));
  return { user, id };
}

describe("asking for a video", () => {
  it("sends the idea and shows how far it is", async () => {
    const user = await makeUser();
    const { id, publicId } = await createVideo(user, brief);
    expect(studio.sent[0]).toEqual({ idea: brief.idea, kind: "auto", length: "short", voice: "auto", style: "glow", images: false });
    expect(await look((await creationFor(publicId, user.id))!)).toMatchObject({ state: "working", step: "queued", title: brief.idea });

    studio.finish();
    const view = await look(await now(id));
    expect(view).toMatchObject({ state: "ready", title: "About Why cats land on the", file: { state: "none" } });
    expect(view.content?.sources).toEqual([{ title: "A page", url: "https://example.org/a" }]);
    expect(await now(id)).toMatchObject({ status: "ready", durationSec: 21 });
    // a page that has this version already is not sent it again
    expect((await look(await now(id), view.version)).content).toBeUndefined();
  });

  it("keeps the idea while the studio is off and sends it once it is back", async () => {
    const user = await makeUser();
    studio.down = true;
    const { id } = await createVideo(user, brief);
    expect(await look(await now(id))).toMatchObject({ state: "waiting", away: true });

    studio.down = false;
    await look(await now(id));
    expect(studio.videos.size).toBe(0); // asked a moment ago
    await later(id, 60);
    await Promise.all([look(await now(id)), look(await now(id)), look(await now(id))]);
    expect(studio.videos.size).toBe(1);
    expect((await now(id)).studioId).toBe("studio1");
  });

  it("waits when the studio has had enough for the day", async () => {
    studio.full = true;
    const { id } = await createVideo(await makeUser(), brief);
    expect((await now(id)).status).toBe("waiting");
  });

  it("signs in again when the studio has forgotten it", async () => {
    const { id } = await ready();
    const before = studio.logins;
    studio.forget();
    expect((await look(await now(id))).state).toBe("ready");
    expect(studio.logins).toBe(before + 1);
  });

  it("tells someone who left when their video is ready", async () => {
    const user = await makeUser();
    const { id } = await createVideo(user, brief);
    await later(id, 600);
    studio.finish();
    await followVideos();
    await followVideos();
    const told = await db.select().from(notifications).where(eq(notifications.userId, user.id));
    expect(told.map((n) => n.title)).toEqual(["Your video is ready"]);
  });
});

describe("limits", () => {
  it("stops after a few a day, counts deleted ones and forgives failed ones", async () => {
    const user = await makeUser();
    for (let i = 0; i < PER_DAY; i++) await ready(user);
    await expect(createVideo(user, brief)).rejects.toThrow("tomorrow");
    const [first, second] = await db.select().from(creations);
    await removeVideo(first!);
    expect(await leftToday(user)).toBe(0);
    await db.update(creations).set({ status: "failed" }).where(eq(creations.id, second!.id));
    expect(await leftToday(user)).toBe(1);
    expect(await leftToday(await makeUser("admin"))).toBeNull();
  });

  it("holds against a burst of clicks", async () => {
    const user = await makeUser();
    const tries = await Promise.allSettled(Array.from({ length: PER_DAY + 4 }, () => createVideo(user, brief)));
    expect(tries.filter((t) => t.status === "fulfilled").length).toBe(PER_DAY);
  });

  it("shares one studio between everyone", async () => {
    const others = await makeUser();
    await db.insert(creations).values(Array.from({ length: ALL_PER_DAY }, (_, i) => ({ publicId: `v${i}`, userId: others.id, brief, title: "x" })));
    await expect(createVideo(await makeUser(), brief)).rejects.toThrow("full for today");
  });
});

describe("someone else's video", () => {
  it("is not there", async () => {
    const { id } = await ready();
    const { publicId } = await now(id);
    expect(await creationFor(publicId, (await makeUser()).id)).toBeNull();
  });
});

describe("changing it", () => {
  it("passes on a request, a look and a voice, and nothing it does not know", async () => {
    const { id } = await ready();
    await changeInWords(await now(id), "make it shorter");
    expect(studio.sent.at(-1)).toEqual({ request: "make it shorter" });
    await expect(changeSetting(await now(id), { look: "paper" })).rejects.toThrow("still being worked on");

    studio.finish();
    await changeSetting(await now(id), { look: "paper", voice: "bf_emma" });
    expect(studio.sent.at(-1)).toEqual({ style: "paper", voice: "bf_emma" });
    const calls = studio.sent.length;
    await changeSetting(await now(id), { look: "singer", voice: "nobody", mapLook: "pink" });
    expect(studio.sent.length).toBe(calls);
  });

  it("writes edited words into the full script and leaves the rest alone", async () => {
    const { id } = await ready();
    await saveWords(await now(id), {
      title: "New title",
      cta: "Bye.",
      scenes: [
        { from: 2, say: "Third, now first.", fields: { text: "The kitchen", "actors.0.says": "Morning", setting: "night" } },
        { from: 1, say: "Second line.", fields: { "items.0.value": "2", "items.1.value": "3", "items.0.emoji": "x" } },
      ],
    });
    const { plan } = studio.sent.at(-1) as { plan: { title: string; scenes: { narration: string; visual: Record<string, unknown> }[] } };
    expect(plan.title).toBe("New title");
    expect(plan.scenes.map((x) => x.narration)).toEqual(["Third, now first.", "Second line."]);
    expect(plan.scenes[0]!.visual).toMatchObject({ text: "The kitchen", actors: [{ name: "Elias", says: "Morning", mood: "happy" }] });
    expect(plan.scenes[0]!.visual).not.toHaveProperty("setting");
    // the right side had no value, so there was no field to fill in
    expect(plan.scenes[1]!.visual.items).toEqual([{ text: "Left", value: "2", year: "", emoji: "🫀" }, { text: "Right", value: "", year: "", emoji: "🫁" }]);
  });

  it("says so when the studio is off, and nothing is lost", async () => {
    const { id } = await ready();
    studio.down = true;
    await expect(changeInWords(await now(id), "shorter")).rejects.toThrow("not answering");
    expect((await now(id)).status).toBe("ready");
  });
});

describe("the file", () => {
  it("belongs to the version it was made from", async () => {
    const { id } = await ready();
    await makeFile(await now(id));
    expect((await look(await now(id))).file.state).toBe("making");
    studio.film();
    expect((await look(await now(id))).file.state).toBe("ready");
    expect((await now(id)).videoId).not.toBeNull();

    await changeSetting(await now(id), { look: "paper" });
    studio.finish();
    expect((await look(await now(id))).file.state).toBe("none");
    expect((await now(id)).videoId).toBeNull();
  });

  it("is passed through without the studio's cookies", async () => {
    const res = await studioFile("/api/outputs/1/video", new Request("http://localhost/x", { headers: { range: "bytes=0-3" } }), { "cache-control": "private" });
    expect(await res.text()).toBe("video-bytes");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("content-type")).toBe("video/mp4");
    studio.down = true;
    expect((await studioFile("/api/outputs/1/video", new Request("http://localhost/x"), {})).status).toBe(503);
  });
});

describe("deleting", () => {
  it("clears the studio too, later if it has to", async () => {
    const { user, id } = await ready();
    await makeFile(await now(id));
    studio.film();
    const { publicId } = await now(id);
    studio.down = true;
    await removeVideo(await now(id));
    expect(await creationFor(publicId, user.id)).toBeNull();

    studio.down = false;
    await followVideos();
    expect(studio.videos.size).toBe(0);
    expect(studio.jobs.size).toBe(0);
    expect((await now(id)).studioId).toBeNull();
  });
});

describe("the form", () => {
  it("tidies an idea and falls back on unknown choices", () => {
    expect(briefSchema.parse({ idea: "  Why   cats\nland ", look: "singer", kind: "facts", pictures: "on" })).toEqual({ idea: "Why cats land", look: "auto", kind: "facts", length: "auto", voice: "auto", pictures: true });
    expect(briefSchema.safeParse({ idea: "cats" }).success).toBe(false);
  });

  it("shows only fields a scene uses", () => {
    const plan = { title: "", style: "", voice: "", look: "", cta: "", caption: "", sources: [], scenes: [{ narration: "x", visual: { kind: "quote", text: "To be", by: "" } }] };
    expect(scenesOf(plan, [{ start: 0 }])[0]!.fields.map((f) => f.key)).toEqual(["text"]);
    expect(applyEdit(plan, { title: "t", cta: "", scenes: [{ from: 9, say: "y", fields: {} }] }).scenes).toEqual([]);
  });
});
