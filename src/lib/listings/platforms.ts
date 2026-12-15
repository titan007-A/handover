import type { Platform } from "@/db/schema";

const isChannelId = (h: string) => /^UC[\w-]{22}$/.test(h);

type Rule = {
  label: string;
  hosts: string[];
  handle: RegExp;
  audience: string;
  profileUrl: (handle: string) => string;
  fromPath: (path: string[]) => string | null;
};

export const PLATFORM_RULES: Record<Platform, Rule> = {
  instagram: {
    label: "Instagram",
    hosts: ["instagram.com", "www.instagram.com", "m.instagram.com"],
    handle: /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/,
    audience: "followers",
    profileUrl: (h) => `https://www.instagram.com/${h}/`,
    fromPath: ([first]) => (first && !["p", "reel", "explore", "stories"].includes(first) ? first : null),
  },
  tiktok: {
    label: "TikTok",
    hosts: ["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
    handle: /^[a-z0-9._]{2,24}$/,
    audience: "followers",
    profileUrl: (h) => `https://www.tiktok.com/@${h}`,
    fromPath: ([first]) => (first?.startsWith("@") ? first.slice(1) : null),
  },
  youtube: {
    label: "YouTube",
    hosts: ["youtube.com", "www.youtube.com", "m.youtube.com"],
    handle: /^[a-z0-9._-]{3,30}$/,
    audience: "subscribers",
    profileUrl: (h) => (isChannelId(h) ? `https://www.youtube.com/channel/${h}` : `https://www.youtube.com/@${h}`),
    fromPath: ([first, second]) => {
      if (first?.startsWith("@")) return first.slice(1);
      if ((first === "channel" || first === "c") && second) return second;
      return null;
    },
  },
};

export const platformLabel = (p: Platform) => PLATFORM_RULES[p].label;

// Accepts a profile URL or a bare @handle. Only the platform's own hosts are accepted, and the
// result is rebuilt from the handle, so nothing the seller typed is ever fetched or linked as is.
export function parseAccount(platform: Platform, input: string): { handle: string; url: string } | null {
  const rule = PLATFORM_RULES[platform];
  let raw = input.trim();
  if (!raw) return null;

  let handle: string | null;
  if (/^[@\w.-]+$/.test(raw)) {
    handle = raw.replace(/^@/, "");
  } else {
    if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (!rule.hosts.includes(url.hostname.toLowerCase())) return null;
    handle = rule.fromPath(url.pathname.split("/").filter(Boolean));
  }

  if (!handle) return null;
  // channel ids are case-sensitive; handles are not
  if (platform === "youtube" && isChannelId(handle)) return { handle, url: rule.profileUrl(handle) };
  handle = handle.toLowerCase();
  if (!rule.handle.test(handle)) return null;
  return { handle, url: rule.profileUrl(handle) };
}

export function maskHandle(handle: string) {
  if (handle.length <= 4) return `${handle[0]}${"•".repeat(handle.length - 1)}`;
  const keep = handle.length > 8 ? 3 : 2;
  return `${handle.slice(0, keep)}${"•".repeat(Math.min(handle.length - keep - 2, 6))}${handle.slice(-2)}`;
}
