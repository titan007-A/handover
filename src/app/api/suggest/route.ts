import { clientIp } from "@/lib/http";
import { hit, LIMITS } from "@/lib/rate-limit";
import { suggest } from "@/lib/search/query";

export async function GET(request: Request) {
  const limit = await hit(`search:${await clientIp()}`, LIMITS.search);
  if (!limit.ok) return Response.json({ words: [], titles: [] }, { status: 429 });
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json(await suggest(q), { headers: { "cache-control": "private, max-age=30" } });
}
