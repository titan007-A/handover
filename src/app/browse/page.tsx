import type { Metadata } from "next";
import { MarketPage } from "@/components/market/MarketPage";

export const metadata: Metadata = {
  title: "Buy Instagram, YouTube and TikTok accounts",
  description: "Search creator accounts by niche, followers, engagement and price. Ownership checked, payment held in escrow.",
  alternates: { canonical: "/browse" },
};

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <MarketPage params={await searchParams} />;
}
