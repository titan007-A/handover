import { env } from "@/lib/env";

// The video studio: a server of ours that writes, voices, draws and renders the animations.
// Handover has one account there; which video belongs to whom is our own business.

export class StudioError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Switched off, restarting or not reachable. Work waits and is sent when it is back.
export class StudioAway extends Error {}

export function studioSet() {
  const { STUDIO_URL, STUDIO_USER, STUDIO_PASSWORD } = env();
  return Boolean(STUDIO_URL && STUDIO_USER && STUDIO_PASSWORD);
}

const address = (path: string) => `${env().STUDIO_URL}${path}`;

async function reach(path: string, init: RequestInit, timeoutMs: number) {
  if (!studioSet()) throw new StudioAway("The studio is not set up.");
  let res: Response;
  try {
    res = await fetch(address(path), { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new StudioAway(String(err));
  }
  // 502 to 504 and Cloudflare's own 52x and 530 come from the tunnel, not from the studio
  if (res.status >= 502) throw new StudioAway(`The studio answered ${res.status}.`);
  return res;
}

let session: Promise<string> | null = null;

async function signIn() {
  const { STUDIO_USER, STUDIO_PASSWORD } = env();
  const res = await reach(
    "/api/login",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: STUDIO_USER, password: STUDIO_PASSWORD }) },
    15_000,
  );
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!res.ok || !cookie) throw new StudioAway(`Signing in to the studio failed (${res.status}).`);
  return cookie;
}

function currentSession() {
  session ??= signIn().catch((err) => {
    session = null;
    throw err;
  });
  return session;
}

export async function studio(path: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
  const go = async () => reach(path, { ...init, headers: { ...init.headers, cookie: await currentSession() } }, timeoutMs);
  let res = await go();
  if (res.status === 401) {
    session = null;
    res = await go();
  }
  return res;
}

export async function studioJson<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await studio(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const json = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  if (!res.ok) throw new StudioError(res.status, typeof json?.detail === "string" ? json.detail : `The studio answered ${res.status}.`);
  return json as T;
}

// Files are streamed through, so a video never has to fit in memory here.
export async function studioFile(path: string, request: Request, headers: Record<string, string>) {
  const range = request.headers.get("range");
  let res: Response;
  try {
    res = await studio(path, { headers: range ? { range } : {} }, 120_000);
  } catch (err) {
    if (err instanceof StudioAway) return new Response("The studio is not answering right now.", { status: 503, headers: { "retry-after": "30" } });
    throw err;
  }
  if (!res.ok) return new Response("Not found", { status: res.status === 416 ? 416 : 404 });
  const out = new Headers(headers);
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = res.headers.get(name);
    if (value && !out.has(name)) out.set(name, value);
  }
  out.set("x-content-type-options", "nosniff");
  return new Response(res.body, { status: res.status, headers: out });
}
