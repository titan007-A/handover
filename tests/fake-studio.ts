import type { Plan, StudioVideo } from "@/lib/studio/types";

const scene = (narration: string, visual: Record<string, unknown>) => ({ narration, hold: 0.3, visual: { kind: "title", text: "", highlight: "", items: [], actors: [], ...visual } });

const planFor = (idea: string, style: string): Plan => ({
  v: 1,
  title: `About ${idea.slice(0, 20)}`,
  style: style === "auto" ? "glow" : style,
  voice: "bm_george",
  look: "cards",
  cta: "Follow for more.",
  caption: "One.\n\nTwo.",
  sources: [
    { title: "A page", url: "https://example.org/a" },
    { title: "Not a page", url: "javascript:alert(1)" },
  ],
  scenes: [
    scene("First line.", { text: "Hook", kicker: "", highlight: "Hook" }),
    scene("Second line.", { kind: "compare", items: [{ text: "Left", value: "1", year: "", emoji: "🫀" }, { text: "Right", value: "", year: "", emoji: "🫁" }] }),
    scene("Third line.", { kind: "scene", text: "A room", actors: [{ name: "Elias", says: "Hello", mood: "happy" }] }),
  ],
});

// Stands in for the server that makes the videos. `finish` moves a video on, as its queue would.
export class FakeStudio {
  videos = new Map<string, StudioVideo & { brief: Record<string, unknown> }>();
  calls: string[] = [];
  sent: unknown[] = [];
  down = false;
  full = false;
  jobs = new Set<string>();
  logins = 0;
  private cookie = "";
  private n = 0;

  // everyone has to sign in again, as after a restart
  forget() {
    this.cookie = "";
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (this.down) throw new TypeError("fetch failed");
    this.calls.push(`${method} ${url.pathname}`);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url.pathname === "/api/login") {
      if (body.password !== "studio-password") return Response.json({ detail: "wrong" }, { status: 401 });
      this.cookie = `session=s${++this.logins}`;
      return new Response("{}", { headers: { "set-cookie": `${this.cookie}; Path=/; HttpOnly` } });
    }
    if (!this.cookie || new Headers(init?.headers).get("cookie") !== this.cookie) return Response.json({ detail: "sign in" }, { status: 401 });

    const [, , kind, id, part] = url.pathname.split("/");
    if (kind === "outputs") return new Response("video-bytes", { headers: { "content-type": "video/mp4", "content-length": "11", "set-cookie": "leak=1" } });
    if (kind === "jobs") return this.jobs.delete(id!) ? Response.json({ ok: true }) : Response.json({ detail: "gone" }, { status: 404 });
    if (method === "POST" && !id) {
      if (this.full) return Response.json({ detail: "the daily limit is reached" }, { status: 409 });
      this.sent.push(body);
      const made = {
        id: `studio${++this.n}`, status: "queued", message: "", error: null, notes: [], doubts: [], title: "", duration: null,
        images: body.images, can_undo: false, updated_at: "", render: null, plan: null, player: null, brief: body,
      } as StudioVideo & { brief: Record<string, unknown> }; // prettier-ignore
      this.videos.set(made.id, made);
      return Response.json(made);
    }
    const video = this.videos.get(id!);
    if (!video) return Response.json({ detail: "no such animation" }, { status: 404 });
    if (method === "GET") return Response.json(video);
    this.sent.push(body);
    if (!["ready", "failed"].includes(video.status)) return Response.json({ detail: "still being made" }, { status: 409 });
    if (method === "DELETE") {
      this.videos.delete(video.id);
      return Response.json({ ok: true });
    }
    if (part === "render") {
      const job = `job${++this.n}`;
      this.jobs.add(job);
      video.render = { job_id: job, status: "queued", stage: "", progress: 0, error: null, output_id: null };
      return Response.json(video);
    }
    if (method === "PUT") video.plan = body.plan;
    if (method === "PATCH" && body.style) video.plan = { ...video.plan!, style: body.style };
    video.status = "queued";
    return Response.json(video);
  };

  finish(id = [...this.videos.keys()].at(-1)!) {
    const v = this.videos.get(id)!;
    v.status = "ready";
    v.plan ??= planFor(String(v.brief.idea), String(v.brief.style));
    v.title = v.plan.title;
    v.duration = 21.4;
    v.player = { duration: 21.4, scenes: v.plan.scenes.map((x, i) => ({ start: i * 5, says: x.narration })) };
  }

  film(id = [...this.videos.keys()].at(-1)!) {
    const v = this.videos.get(id)!;
    v.render = { ...v.render!, status: "done", progress: 1, output_id: ++this.n };
  }
}
