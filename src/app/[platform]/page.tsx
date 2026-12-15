import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketPage } from "@/components/market/MarketPage";
import { PLATFORMS, type Platform } from "@/db/schema";
import { platformLabel } from "@/lib/listings/platforms";

type Props = {
  params: Promise<{ platform: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const isPlatform = (p: string): p is Platform => (PLATFORMS as readonly string[]).includes(p);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { platform } = await params;
  if (!isPlatform(platform)) return {};
  const label = platformLabel(platform);
  return {
    title: `Buy ${label} ${platform === "youtube" ? "channels" : "accounts"}`,
    description: `${label} ${platform === "youtube" ? "channels" : "accounts"} for sale, ownership checked and paid through escrow.`,
    alternates: { canonical: `/${platform}` },
  };
}

export default async function PlatformPage({ params, searchParams }: Props) {
  const { platform } = await params;
  if (!isPlatform(platform)) notFound();
  return <MarketPage params={await searchParams} platform={platform} />;
}
