import { and, desc, eq, ne } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { favorites, listings, priceHistory } from "@/db/schema";
import { CardGrid } from "@/components/market/ListingCard";
import { Badge, Button, LinkButton, Notice, Panel } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { countryName } from "@/lib/listings/countries";
import { HANDOVER } from "@/lib/listings/handover";
import { nicheLabel } from "@/lib/listings/niches";
import { maskHandle, PLATFORM_RULES } from "@/lib/listings/platforms";
import { imagesOf, listingByPublicId, sellerCard } from "@/lib/listings/queries";
import { dealAmounts, formatCount, formatPercent, formatUsd } from "@/lib/money";
import { parseParams } from "@/lib/search/parse";
import { search } from "@/lib/search/query";
import { imageUrl } from "@/lib/storage";
import { contactSeller, toggleFavorite } from "./actions";
import { BuyActions } from "./BuyBox";
import { ReportForm } from "./ReportForm";
import s from "./listing.module.css";

type Props = { params: Promise<{ id: string }> };

const PUBLIC = ["live", "reserved", "sold"];

async function visible(id: string) {
  const listing = await listingByPublicId(id);
  if (!listing) return null;
  if (PUBLIC.includes(listing.status)) return listing;
  const user = await currentUser();
  return user && (user.id === listing.sellerId || user.role === "admin") ? listing : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await visible((await params).id);
  if (!listing) return {};
  const rule = PLATFORM_RULES[listing.platform];
  return {
    title: listing.title,
    description: `${rule.label} · ${nicheLabel(listing.niche)} · ${formatCount(listing.followers)} ${rule.audience} · ${formatUsd(listing.priceCents)}. Paid through escrow on Handover.`,
    alternates: { canonical: `/listing/${listing.publicId}` },
    robots: PUBLIC.includes(listing.status) ? undefined : { index: false },
  };
}

export default async function ListingPage({ params }: Props) {
  const { id } = await params;
  const listing = await visible(id);
  if (!listing) notFound();

  const user = await currentUser();
  const rule = PLATFORM_RULES[listing.platform];
  const [images, seller, history] = await Promise.all([
    imagesOf(listing.id),
    sellerCard(listing.sellerId),
    db.select().from(priceHistory).where(eq(priceHistory.listingId, listing.id)).orderBy(desc(priceHistory.createdAt)).limit(5),
  ]);
  const saved = user
    ? (await db.select().from(favorites).where(and(eq(favorites.userId, user.id), eq(favorites.listingId, listing.id)))).length > 0
    : false;
  const similar = (await search(parseParams({ niche: listing.niche }, listing.platform))).cards.filter((c) => c.publicId !== listing.publicId).slice(0, 3);
  const [otherFromSeller] = await db
    .select({ n: listings.id })
    .from(listings)
    .where(and(eq(listings.sellerId, listing.sellerId), eq(listings.status, "live"), ne(listings.id, listing.id)))
    .limit(1);

  const deal = dealAmounts(listing.priceCents, listing.feePayer);
  const handle = listing.showHandle ? `@${listing.handle}` : maskHandle(listing.handle);
  const own = user?.id === listing.sellerId;
  const available = listing.status === "live";
  const dropped = history.length > 1 && history[0]!.priceCents < history[1]!.priceCents;

  const stats: [string, string][] = [
    [rule.audience === "subscribers" ? "Subscribers" : "Followers", formatCount(listing.followers)],
    ["Engagement", listing.engagementBp === null ? "—" : formatPercent(listing.engagementBp)],
    ["Avg views", listing.avgViews === null ? "—" : formatCount(listing.avgViews)],
    [rule.audience === "subscribers" ? "Videos" : "Posts", listing.posts === null ? "—" : formatCount(listing.posts)],
    ["Revenue / month", listing.monthlyRevenueCents ? formatUsd(listing.monthlyRevenueCents) : "—"],
    ["Monetised", listing.monetized ? "Yes" : "No"],
    ["Since", listing.accountYear ? String(listing.accountYear) : "—"],
    ["OG email", listing.ogEmail ? "Included" : "No"],
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: listing.title,
    description: listing.description.slice(0, 300),
    category: `${rule.label} account`,
    offers: {
      "@type": "Offer",
      price: (listing.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
      availability: available ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className={`jewel ${s.band}`} data-stone={listing.platform} data-glow>
        <div className="wrap">
          <nav className={s.crumbs} aria-label="Breadcrumb">
            <Link href={`/${listing.platform}`}>{rule.label}</Link>
            <span>/</span>
            <Link href={`/${listing.platform}?niche=${listing.niche}`}>{nicheLabel(listing.niche)}</Link>
          </nav>
          <h1>{listing.title}</h1>
          <div className={s.meta}>
            <span className={s.handle}>{handle}</span>
            {listing.ownershipVerifiedAt && <Badge tone="money">Ownership checked</Badge>}
            {listing.status === "reserved" && <Badge tone="brand">In a deal</Badge>}
            {listing.status === "sold" && <Badge tone="dark">Sold</Badge>}
            {!PUBLIC.includes(listing.status) && <Badge tone="danger">Not public: {listing.status}</Badge>}
            {listing.audienceCountries.length > 0 && <span>Audience: {listing.audienceCountries.map(countryName).join(", ")}</span>}
          </div>
        </div>
      </section>

      <div className={`wrap ${s.layout}`}>
        <aside className={s.aside}>
          <div className={s.buy} id="price">
            <div className={s.buyTop}>
              <span className="kicker">Price</span>
              <span className={s.price}>{formatUsd(listing.priceCents)}</span>
              {dropped && <Badge tone="money">Price dropped from {formatUsd(history[1]!.priceCents)}</Badge>}
            </div>
            <div className={s.buyBody}>
              <div className={s.fee}>
                <span>Escrow fee{listing.feePayer === "split" ? " (half)" : ""}</span>
                <b>{listing.feePayer === "seller" ? "Paid by seller" : formatUsd(deal.buyerTotalCents - deal.priceCents)}</b>
                <span>You pay</span>
                <b>{formatUsd(deal.buyerTotalCents)}</b>
              </div>
              {user ? (
                <BuyActions id={listing.publicId} canOffer={listing.openToOffers && !own} available={available} own={own} />
              ) : (
                <>
                  <LinkButton href={`/login?next=/listing/${listing.publicId}`} variant="primary" block>Sign in to buy</LinkButton>
                  <LinkButton href="/signup" block>Create an account</LinkButton>
                </>
              )}
              {user && !own && (
                <div className={s.offerRow}>
                  <form action={contactSeller.bind(null, listing.publicId)}>
                    <Button type="submit" size="small">Message seller</Button>
                  </form>
                  <form action={toggleFavorite.bind(null, listing.publicId)}>
                    <Button type="submit" size="small" variant="ghost">
                      <svg className={s.heart} data-on={saved} width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M10 17S2.5 12.6 2.5 7.4A4 4 0 0 1 10 5.6a4 4 0 0 1 7.5 1.8C17.5 12.6 10 17 10 17Z" />
                      </svg>
                      {saved ? "Saved" : "Save"}
                    </Button>
                  </form>
                </div>
              )}
              <p className={`muted ${s.small}`}>
                Your money stays in escrow until you confirm the account is yours. <Link href="/how-it-works">How escrow works</Link>
              </p>
            </div>
          </div>

          <Panel title="Seller">
            <div className={s.seller}>
              <Link className={s.sellerName} href={`/u/${seller.username}`}>{seller.username}</Link>
              <div className={s.badges}>
                {seller.kycStatus === "verified" && <Badge tone="money">ID verified</Badge>}
                <Badge>{seller.sales} sold</Badge>
                {seller.rating !== null && <Badge>★ {seller.rating.toFixed(1)} · {seller.reviews}</Badge>}
              </div>
              <span className={`muted ${s.small}`}>
                Member since {seller.createdAt.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
                {otherFromSeller && " · has other listings"}
              </span>
            </div>
          </Panel>

          {user && !own && <ReportForm id={listing.publicId} />}
        </aside>

        <div className={s.main}>
          <div>
            <div className={s.stats}>
              {stats.map(([label, value]) => (
                <div key={label} className={s.stat}>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </div>
            <p className={s.declared}>Numbers are declared by the seller and backed by the screenshots below. Check them during the handover before you confirm.</p>
          </div>

          {images.length > 0 && (
            <Panel title={`Proof screenshots · ${images.length}`}>
              <div className={s.gallery}>
                {images.map((img, i) => (
                  <a key={img.id} href={imageUrl(img.key)} target="_blank" rel="noopener noreferrer">
                    <Image src={imageUrl(img.key)} alt={`Screenshot ${i + 1} from the account's analytics`} width={img.width} height={img.height} sizes="260px" />
                  </a>
                ))}
              </div>
            </Panel>
          )}

          <Panel title="About this account">
            <p className={s.prose}>{listing.description}</p>
            {listing.tags.length > 0 && (
              <div className={s.tags}>
                {listing.tags.map((t) => (
                  <Link key={t} href={`/browse?q=${encodeURIComponent(t)}`}>
                    <Badge>{t}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="How the handover works">
            <ol className={s.steps}>
              <li>You pay into escrow. The seller is told to start, and has 48 hours.</li>
              {HANDOVER[listing.platform].map((step) => (
                <li key={step.key}>
                  {step.who === "seller" ? "Seller: " : "You: "}
                  {step.text}
                </li>
              ))}
              <li>You confirm within 72 hours, or open a dispute. Then the seller is paid.</li>
            </ol>
          </Panel>

          {similar.length > 0 && (
            <section>
              <h2 className={s.sectionTitle}>Similar listings</h2>
              <CardGrid cards={similar} />
            </section>
          )}
        </div>

      </div>

      {available && !own && <div className={s.stickySpace} />}
      {available && !own && (
        <div className={s.sticky}>
          <b>{formatUsd(listing.priceCents)}</b>
          <LinkButton href="#price" variant="primary" size="small">Buy or offer</LinkButton>
        </div>
      )}
      {!available && listing.status === "reserved" && <div className="wrap"><Notice tone="info">Another buyer is paying for this account. If the deal falls through it comes back.</Notice></div>}
    </>
  );
}
