import { currentUser } from "@/lib/auth/session";
import { creationFor, look } from "@/lib/studio/creations";

// The page asks this every few seconds while a video is being made.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const row = user && (await creationFor((await params).id, user.id));
  if (!row) return Response.json({ error: "Not found" }, { status: 404 });
  const seen = new URL(request.url).searchParams.get("seen") ?? undefined;
  return Response.json(await look(row, seen), { headers: { "cache-control": "private, no-store" } });
}
