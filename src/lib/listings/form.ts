import { z } from "zod";
import { parseUsd, PRICE_MAX_CENTS, PRICE_MIN_CENTS } from "@/lib/money";
import { COUNTRIES } from "./countries";
import { NICHE_KEYS } from "./niches";

// "48,200", "48.2k", "1.2m" -> 48200, 48200, 1200000
export function parseCount(input: string): number | null {
  const m = input.trim().toLowerCase().replace(/[,\s_]/g, "").match(/^(\d+(?:\.\d+)?)([km]?)$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Number.isSafeInteger(Math.round(n)) ? Math.round(n) : null;
}

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

const count = (label: string, min: number, max: number) =>
  z.string({ message: `Enter the ${label}.` }).transform((v, ctx) => {
    const n = parseCount(v);
    if (n === null || n < min || n > max) {
      ctx.addIssue({ code: "custom", message: `Enter the ${label} as a number, like 48200 or 48.2k.` });
      return z.NEVER;
    }
    return n;
  });

const optional = <T extends z.ZodType>(inner: T) =>
  z.preprocess((v) => (blank(v) ? undefined : v), inner.optional());

const usd = (label: string, min = 0, max = PRICE_MAX_CENTS) =>
  z.string({ message: `Enter the ${label}.` }).transform((v, ctx) => {
    const cents = parseUsd(v);
    if (cents === null || cents < min || cents > max) {
      const floor = min ? ` of at least $${min / 100}` : "";
      ctx.addIssue({ code: "custom", message: `Enter the ${label} in US dollars${floor}.` });
      return z.NEVER;
    }
    return cents;
  });

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

const thisYear = new Date().getFullYear();

const description = z
  .string()
  .trim()
  .min(30, "Tell buyers a bit more: at least 30 characters.")
  .max(4000, "Keep it under 4,000 characters.");

export const listingSchema = z
  .object({
    title: z.string().trim().min(10, "Use at least 10 characters.").max(80, "Keep it under 80 characters."),
    niche: z.enum(NICHE_KEYS as [string, ...string[]], { message: "Pick a niche." }),
    tags: z
      .string()
      .default("")
      .transform((v) =>
        [...new Set(v.split(",").map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 &-]/g, "")))]
          .filter((t) => t.length >= 2 && t.length <= 24)
          .slice(0, 8),
      ),
    description,
    followers: count("follower count", 100, 2_000_000_000),
    avgViews: optional(count("average views", 0, 2_000_000_000)),
    engagement: optional(
      z.string().transform((v, ctx) => {
        const n = Number(v.replace("%", "").trim());
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          ctx.addIssue({ code: "custom", message: "Enter a percentage between 0 and 100." });
          return z.NEVER;
        }
        return Math.round(n * 100);
      }),
    ),
    posts: optional(count("number of posts", 0, 1_000_000)),
    accountYear: optional(z.coerce.number().int().min(2005, "Enter a year after 2005.").max(thisYear, "That year is in the future.")),
    monetized: checkbox,
    monthlyRevenue: optional(usd("monthly revenue")),
    audienceCountries: z
      .preprocess((v) => (blank(v) ? [] : Array.isArray(v) ? v : [v]), z.array(z.string()))
      .transform((v) => [...new Set(v.filter((c) => c in COUNTRIES))].slice(0, 3)),
    ogEmail: checkbox,
    price: usd("price", PRICE_MIN_CENTS),
    openToOffers: checkbox,
    minOffer: optional(usd("lowest offer", PRICE_MIN_CENTS)),
    feePayer: z.enum(["buyer", "seller", "split"]).default("buyer"),
    showHandle: checkbox,
  })
  .refine((d) => d.minOffer === undefined || d.minOffer < d.price, {
    path: ["minOffer"],
    message: "The lowest offer has to be below the price.",
  });

export type ListingInput = z.output<typeof listingSchema>;

export const liveEditSchema = z
  .object({
    price: usd("price", PRICE_MIN_CENTS),
    openToOffers: checkbox,
    minOffer: optional(usd("lowest offer", PRICE_MIN_CENTS)),
    description,
  })
  .refine((d) => d.minOffer === undefined || d.minOffer < d.price, {
    path: ["minOffer"],
    message: "The lowest offer has to be below the price.",
  });
