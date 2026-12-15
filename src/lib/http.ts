import { headers } from "next/headers";
import { env } from "./env";

export async function clientIp() {
  const h = await headers();
  // Vercel and most proxies put the caller first in x-forwarded-for.
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "0.0.0.0";
}

export async function userAgent() {
  return ((await headers()).get("user-agent") ?? "").slice(0, 300);
}

// Server actions already reject cross-origin posts; route handlers that change state call this.
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return origin === new URL(env().APP_URL).origin || origin === new URL(request.url).origin;
}

// Only ever redirect to a path on this site.
export function safeNext(next: unknown, fallback = "/account") {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
