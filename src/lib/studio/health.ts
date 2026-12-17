import { studioJson, studioSet } from "./client";

// One line for the admin page: can the studio be reached, and may our account use it?
export async function studioHealth(): Promise<string> {
  if (!studioSet()) return "The studio is not set up: STUDIO_URL, STUDIO_USER and STUDIO_PASSWORD are missing.";
  try {
    const videos = await studioJson<{ status: string }[]>("GET", "/api/animations");
    const busy = videos.filter((v) => !["ready", "failed"].includes(v.status)).length;
    return busy ? `The studio is on and working on ${busy} ${busy === 1 ? "video" : "videos"}.` : "The studio is on and has nothing to do.";
  } catch (err) {
    return `The studio is not answering. New ideas wait and start by themselves. (${err instanceof Error ? err.message : "unknown"})`;
  }
}
