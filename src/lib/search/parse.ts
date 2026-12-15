import { PLATFORMS, type Platform } from "@/db/schema";
import { COUNTRIES } from "@/lib/listings/countries";
import { NICHES } from "@/lib/listings/niches";
import { parseCount } from "@/lib/listings/form";
import { parseUsd } from "@/lib/money";

export const SORTS = {
  best: "Best match",
  new: "Newest",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  followers: "Most followers",
  value: "Cheapest per 1k followers",
  engagement: "Highest engagement",
} as const;
export type Sort = keyof typeof SORTS;

type Range = { min?: number; max?: number };

export type SearchQuery = {
  words: string[];
  phrases: string[];
  exclude: string[];
  platform?: Platform;
  niches: string[];
  followers: Range;
  price: Range;
  engagementMin?: number;
  monetized?: boolean;
  ogEmail?: boolean;
  country?: string;
  verified?: boolean;
  offers?: boolean;
  sort: Sort;
  page: number;
  // set by code only (seller profiles), never read from the URL
  sellerId?: string;
};

const ALIASES: Record<string, Platform> = {
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  yt: "youtube",
  youtube: "youtube",
  tt: "tiktok",
  tiktok: "tiktok",
};

const SORT_ALIASES: Record<string, Sort> = {
  cheap: "price_asc",
  cheapest: "price_asc",
  newest: "new",
  latest: "new",
  expensive: "price_desc",
  biggest: "followers",
  popular: "followers",
  er: "engagement",
};

const OPERATORS = new Set(["platform", "on", "niche", "cat", "followers", "subs", "subscribers", "price", "er", "engagement", "monetized", "monetised", "og", "country", "sort"]);

const YES = new Set(["", "yes", "true", "1", "y"]);
const MAX_WORDS = 8;

// Lexemes go into to_tsquery, so only letters, digits and _ survive.
export const cleanWord = (w: string) => w.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 40);

function range(value: string, parse: (v: string) => number | null): Range | null {
  const v = value.trim();
  let m = v.match(/^(>=?|<=?)(.+)$/);
  if (m) {
    const n = parse(m[2]!);
    if (n === null) return null;
    return m[1]!.startsWith(">") ? { min: n } : { max: n };
  }
  m = v.match(/^(.+?)-(.+)$/);
  if (m) {
    const lo = parse(m[1]!);
    const hi = parse(m[2]!);
    return lo === null || hi === null ? null : { min: Math.min(lo, hi), max: Math.max(lo, hi) };
  }
  const n = parse(v);
  return n === null ? null : { min: n };
}

const percent = (v: string) => {
  const n = Number(v.replace("%", ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
};

export function emptyQuery(): SearchQuery {
  return { words: [], phrases: [], exclude: [], niches: [], followers: {}, price: {}, sort: "best", page: 1 };
}

// Reads the search box. Operators the parser knows set filters; everything else is text.
export function parseText(input: string, into: SearchQuery = emptyQuery()): SearchQuery {
  const q = into;
  const text = input.slice(0, 300);
  const tokens = text.match(/-?"[^"]*"|\S+/g) ?? [];

  for (const raw of tokens) {
    if (raw.startsWith('"') || raw.startsWith('-"')) {
      const phrase = raw.replace(/^-?"|"$/g, "").trim();
      const words = phrase.split(/\s+/).map(cleanWord).filter(Boolean);
      if (words.length === 0) continue;
      if (raw.startsWith("-")) q.exclude.push(...words);
      else if (words.length === 1) q.words.push(words[0]!);
      else q.phrases.push(words.join(" "));
      continue;
    }

    const op = raw.match(/^([a-z]+):(.*)$/i);
    if (op && OPERATORS.has(op[1]!.toLowerCase())) {
      // a known operator with a value we can't read is dropped, not searched for as a word
      applyOperator(q, op[1]!.toLowerCase(), op[2]!);
      continue;
    }
    if (applyFlag(q, raw.toLowerCase())) continue;

    if (raw.startsWith("-") && raw.length > 1) {
      const w = cleanWord(raw.slice(1));
      if (w) q.exclude.push(w);
      continue;
    }
    const w = cleanWord(raw);
    if (w) q.words.push(w);
  }

  q.words = [...new Set(q.words)].slice(0, MAX_WORDS);
  q.exclude = [...new Set(q.exclude)].slice(0, MAX_WORDS);
  q.phrases = q.phrases.slice(0, 3);
  return q;
}

function applyFlag(q: SearchQuery, word: string) {
  if (word === "monetized" || word === "monetised") return (q.monetized = true);
  if (word === "og" || word === "ogemail") return (q.ogEmail = true);
  if (word === "verified") return (q.verified = true);
  return false;
}

function applyOperator(q: SearchQuery, key: string, value: string): boolean {
  const v = value.toLowerCase();
  switch (key) {
    case "platform":
    case "on": {
      const p = ALIASES[v];
      if (!p) return false;
      q.platform = p;
      return true;
    }
    case "niche":
    case "cat": {
      const n = Object.keys(NICHES).find((k) => k === v || NICHES[k as keyof typeof NICHES].toLowerCase().startsWith(v));
      if (!n) return false;
      if (!q.niches.includes(n)) q.niches.push(n);
      return true;
    }
    case "followers":
    case "subs":
    case "subscribers": {
      const r = range(v, parseCount);
      if (!r) return false;
      q.followers = { ...q.followers, ...r };
      return true;
    }
    case "price": {
      const r = range(v, parseUsd);
      if (!r) return false;
      q.price = { ...q.price, ...r };
      return true;
    }
    case "er":
    case "engagement": {
      const r = range(v, percent);
      if (!r || r.min === undefined) return false;
      q.engagementMin = r.min;
      return true;
    }
    case "monetized":
    case "monetised":
      q.monetized = YES.has(v);
      return true;
    case "og":
      q.ogEmail = YES.has(v);
      return true;
    case "country": {
      const c = value.toUpperCase();
      if (!(c in COUNTRIES)) return false;
      q.country = c;
      return true;
    }
    case "sort": {
      const sort = v in SORTS ? (v as Sort) : SORT_ALIASES[v];
      if (!sort) return false;
      q.sort = sort;
      return true;
    }
    default:
      return false;
  }
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []);

// URL params (from the filter panel) first, then the text box on top of them.
export function parseParams(params: Params, platform?: Platform): SearchQuery {
  const q = emptyQuery();
  const p = one(params.platform);
  if (platform) q.platform = platform;
  else if ((PLATFORMS as readonly string[]).includes(p)) q.platform = p as Platform;

  q.niches = many(params.niche).filter((n) => n in NICHES).slice(0, 5);
  const fmin = parseCount(one(params.fmin));
  const fmax = parseCount(one(params.fmax));
  const pmin = parseUsd(one(params.pmin));
  const pmax = parseUsd(one(params.pmax));
  if (fmin !== null) q.followers.min = fmin;
  if (fmax !== null) q.followers.max = fmax;
  if (pmin !== null) q.price.min = pmin;
  if (pmax !== null) q.price.max = pmax;
  const er = percent(one(params.er));
  if (er !== null && one(params.er)) q.engagementMin = er;
  if (one(params.mon) === "1") q.monetized = true;
  if (one(params.og) === "1") q.ogEmail = true;
  if (one(params.verified) === "1") q.verified = true;
  if (one(params.offers) === "1") q.offers = true;
  const country = one(params.country).toUpperCase();
  if (country in COUNTRIES) q.country = country;
  const sort = one(params.sort);
  if (sort in SORTS) q.sort = sort as Sort;
  const page = Number.parseInt(one(params.page), 10);
  q.page = Number.isFinite(page) ? Math.min(Math.max(page, 1), 50) : 1;

  parseText(one(params.q), q);
  if (platform) q.platform = platform;
  return q;
}

export const hasText = (q: SearchQuery) => q.words.length > 0 || q.phrases.length > 0;

// The free-text part, as it should appear back in the search box.
export function textOf(q: SearchQuery) {
  return [...q.words, ...q.phrases.map((p) => `"${p}"`), ...q.exclude.map((w) => `-${w}`)].join(" ");
}

// Canonical URL params for a query: used for links, pagination and saved searches.
export function toParams(q: SearchQuery, { withPlatform = true } = {}) {
  const out = new URLSearchParams();
  const text = textOf(q);
  if (text) out.set("q", text);
  if (withPlatform && q.platform) out.set("platform", q.platform);
  if (q.niches.length) out.set("niche", q.niches.join(","));
  if (q.followers.min !== undefined) out.set("fmin", String(q.followers.min));
  if (q.followers.max !== undefined) out.set("fmax", String(q.followers.max));
  if (q.price.min !== undefined) out.set("pmin", String(q.price.min / 100));
  if (q.price.max !== undefined) out.set("pmax", String(q.price.max / 100));
  if (q.engagementMin !== undefined) out.set("er", String(q.engagementMin / 100));
  if (q.monetized) out.set("mon", "1");
  if (q.ogEmail) out.set("og", "1");
  if (q.verified) out.set("verified", "1");
  if (q.offers) out.set("offers", "1");
  if (q.country) out.set("country", q.country);
  if (q.sort !== "best") out.set("sort", q.sort);
  if (q.page > 1) out.set("page", String(q.page));
  return out;
}
