export const FEE_TIER_CENTS = 200_000;
export const FEE_LOW_RATE = 0.07;
export const FEE_HIGH_RATE = 0.04;
export const FEE_MIN_CENTS = 1_000;
export const PRICE_MIN_CENTS = 1_000;
export const PRICE_MAX_CENTS = 1_000_000_000;

export type FeePayer = "buyer" | "seller" | "split";

export function escrowFee(priceCents: number) {
  const low = Math.min(priceCents, FEE_TIER_CENTS) * FEE_LOW_RATE;
  const high = Math.max(priceCents - FEE_TIER_CENTS, 0) * FEE_HIGH_RATE;
  return Math.max(Math.round(low + high), FEE_MIN_CENTS);
}

export function dealAmounts(priceCents: number, payer: FeePayer) {
  const fee = escrowFee(priceCents);
  const buyerShare = payer === "buyer" ? fee : payer === "split" ? Math.ceil(fee / 2) : 0;
  const sellerShare = fee - buyerShare;
  return {
    priceCents,
    feeCents: fee,
    buyerTotalCents: priceCents + buyerShare,
    sellerNetCents: priceCents - sellerShare,
  };
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function formatUsd(cents: number) {
  return cents % 100 === 0 ? usdWhole.format(cents / 100) : usd.format(cents / 100);
}

// "1,500", "$1500.5", "1500.50" -> cents. Anything else -> null.
export function parseUsd(input: string): number | null {
  const clean = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = "0", frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatCount = (n: number) => compact.format(n);

export const formatPercent = (basisPoints: number) => `${(basisPoints / 100).toFixed(basisPoints % 100 === 0 ? 0 : 2)}%`;
