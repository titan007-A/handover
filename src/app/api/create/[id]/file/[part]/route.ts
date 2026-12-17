import { currentUser } from "@/lib/auth/session";
import { studioFile } from "@/lib/studio/client";
import { creationFor, type Creation } from "@/lib/studio/creations";

export const maxDuration = 300;

const PARTS: Record<string, (row: Creation) => string | null> = {
  sound: (row) => row.studioId && `/api/animations/${row.studioId}/sound`,
  video: (row) => (row.videoId ? `/api/outputs/${row.videoId}/video` : null),
  cover: (row) => (row.videoId ? `/api/outputs/${row.videoId}/thumbnail?width=480` : null),
};

const fileName = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60) || "video";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; part: string }> }) {
  const { id, part } = await params;
  const user = await currentUser();
  const row = user && (await creationFor(id, user.id));
  const path = row && Object.hasOwn(PARTS, part) ? PARTS[part]!(row) : null;
  if (!row || !path) return new Response("Not found", { status: 404 });
  const download = part === "video" && new URL(request.url).searchParams.has("download");
  return studioFile(path, request, {
    "cache-control": "private, max-age=3600",
    ...(download && { "content-disposition": `attachment; filename="${fileName(row.title)}.mp4"` }),
  });
}
