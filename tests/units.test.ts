import { describe, expect, it } from "vitest";
import { maskContacts } from "@/lib/deals/mask";
import { dealAmounts, escrowFee, parseUsd } from "@/lib/money";
import { parseText } from "@/lib/search/parse";

describe("maskContacts", () => {
  const hidden = (text: string) => maskContacts(text).masked;

  it.each([
    "mail me at sam@gmail.com",
    "sam [at] gmail [dot] com",
    "sam [at] gmail.com",
    "write to sam at gmail dot com",
    "call +91 98765 43210",
    "my telegram: @dealsam",
    "whatsapp 9876543210",
    "see www.example.com/page",
    "check sam.io",
    "dm @sam_deals on insta",
  ])("hides %s", (text) => {
    expect(hidden(text)).toBe(true);
  });

  it("hides a whole email in one piece", () => {
    expect(maskContacts("mail me at sam.buyer@gmail.com").text).toBe("mail me at [hidden until the deal is paid]");
  });

  it.each(["I'm at home.Thanks", "Is the price negotiable?", "It has 52.4k followers and 3.1% engagement", "Started in 2019, 120 posts"])("leaves %s alone", (text) => {
    expect(hidden(text)).toBe(false);
  });
});

describe("fees", () => {
  it("charges 7% up to $2,000 and 4% after, at least $10", () => {
    expect(escrowFee(10_000)).toBe(1_000);
    expect(escrowFee(100_000)).toBe(7_000);
    expect(escrowFee(500_000)).toBe(14_000 + 12_000);
  });

  it("adds up for every payer", () => {
    for (const payer of ["buyer", "seller", "split"] as const) {
      const d = dealAmounts(123_457, payer);
      expect(d.buyerTotalCents - d.sellerNetCents).toBe(d.feeCents);
      expect(Number.isInteger(d.buyerTotalCents) && Number.isInteger(d.sellerNetCents)).toBe(true);
    }
  });

  it("parses dollar amounts", () => {
    expect(parseUsd("1,250.50")).toBe(125_050);
    expect(parseUsd("$900")).toBe(90_000);
    expect(parseUsd("abc")).toBeNull();
    expect(parseUsd("-5")).toBeNull();
  });
});

describe("search query language", () => {
  it("reads filters out of the text", () => {
    const q = parseText('platform:ig fitness followers:>50k price:<1500 er:>3 monetized country:IN "home workouts" -crypto sort:cheap');
    expect(q.platform).toBe("instagram");
    expect(q.words).toEqual(["fitness"]);
    expect(q.phrases).toEqual(["home workouts"]);
    expect(q.exclude).toEqual(["crypto"]);
    expect(q.followers.min).toBe(50_000);
    expect(q.price.max).toBe(150_000);
    expect(q.monetized).toBe(true);
    expect(q.country).toBe("IN");
  });

  it("drops characters that would break the query", () => {
    const q = parseText("fit:*ness & | ! ( ) '");
    for (const w of q.words) expect(w).toMatch(/^[\p{L}\p{N}_]+$/u);
  });
});
