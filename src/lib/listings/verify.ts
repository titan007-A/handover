import { env } from "@/lib/env";

// YouTube is the only platform with a public API for this. Instagram and TikTok bios are
// checked by a person in the review queue.
export async function youtubeHasCode(handle: string, code: string): Promise<boolean | null> {
  const key = env().YOUTUBE_API_KEY;
  if (!key) return null;
  const params = new URLSearchParams({ part: "snippet", key });
  if (/^UC[\w-]{22}$/.test(handle)) params.set("id", handle);
  else params.set("forHandle", `@${handle}`);
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { items?: { snippet?: { description?: string } }[] };
    return body.items?.[0]?.snippet?.description?.includes(code) ?? false;
  } catch {
    return null;
  }
}
