import { currentUser } from "@/lib/auth/session";
import { studioFile } from "@/lib/studio/client";

// What the preview draws with: the player itself, its fonts, map tiles and painted pictures.
// The same for everyone, and named by content where it can change, so the CDN can keep them.

const FOREVER = "public, max-age=31536000, s-maxage=31536000, immutable";
const WEEK = "public, max-age=604800, s-maxage=604800";
const PLAYER_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; frame-ancestors 'self'";

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  const version = new URL(request.url).searchParams.get("v") ?? "";

  if (path === "player/player.html") {
    return studioFile("/api/animation-player/player.html", request, { "cache-control": "no-store", "content-security-policy": PLAYER_CSP });
  }
  const code = /^player\/(player\.js|singer\.js|player\.css)$/.exec(path);
  if (code) {
    const known = /^[0-9a-f]{12}$/.test(version);
    return studioFile(`/api/animation-player/${code[1]}${known ? `?v=${version}` : ""}`, request, { "cache-control": known ? FOREVER : "no-store" });
  }
  const font = /^player\/([A-Za-z0-9-]+\.ttf)$/.exec(path);
  if (font) return studioFile(`/api/animation-player/${font[1]}`, request, { "cache-control": WEEK });
  const tile = /^animation-map\/(v\d+\/\d\/\d{1,3}_\d{1,3}\.jpg)$/.exec(path);
  if (tile) return studioFile(`/api/animation-map/${tile[1]}`, request, { "cache-control": FOREVER });

  const picture = /^pictures\/([0-9a-f]{24}\.png)$/.exec(path);
  if (picture && (await currentUser())) {
    return studioFile(`/api/animation-images/${picture[1]}`, request, { "cache-control": "private, max-age=31536000, immutable" });
  }
  return new Response("Not found", { status: 404 });
}
