import { asc, eq } from "drizzle-orm";
import Image from "next/image";
import { db } from "@/db";
import { listings, users } from "@/db/schema";
import { Badge } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { countryName } from "@/lib/listings/countries";
import { nicheLabel } from "@/lib/listings/niches";
import { PLATFORM_RULES } from "@/lib/listings/platforms";
import { imagesOf } from "@/lib/listings/queries";
import { youtubeHasCode } from "@/lib/listings/verify";
import { formatCount, formatPercent, formatUsd } from "@/lib/money";
import { imageUrl } from "@/lib/storage";
import { Decide } from "./Decide";
import a from "@/app/account/account.module.css";
import s from "../admin.module.css";

export const metadata = { title: "Review queue" };

export default async function QueuePage() {
  await requireAdmin();
  const rows = await db
    .select({ listing: listings, seller: users.username, sellerSince: users.createdAt })
    .from(listings)
    .innerJoin(users, eq(users.id, listings.sellerId))
    .where(eq(listings.status, "pending"))
    .orderBy(asc(listings.submittedAt))
    .limit(30);

  const items = await Promise.all(
    rows.map(async (r) => ({
      ...r,
      images: await imagesOf(r.listing.id),
      autoCheck: r.listing.platform === "youtube" ? await youtubeHasCode(r.listing.handle, r.listing.verifyCode) : null,
    })),
  );

  return (
    <div className={`wrap ${a.page}`}>
      <div className={a.head}>
        <h1>Review queue</h1>
        <span className="mono muted">{items.length} waiting</span>
      </div>
      {items.length === 0 && <div className={a.empty}><p>Nothing to review.</p></div>}
      {items.map(({ listing: l, seller, sellerSince, images, autoCheck }) => {
        const rule = PLATFORM_RULES[l.platform];
        return (
          <article key={l.id} className={s.card}>
            <div className={s.cardHead}>
              <span className="kicker">{rule.label} · submitted {l.submittedAt?.toLocaleString("en-GB")}</span>
              <h2>{l.title}</h2>
              <a href={rule.profileUrl(l.handle)} target="_blank" rel="noopener noreferrer nofollow" className="mono">
                {rule.profileUrl(l.handle)} ↗
              </a>
              <span>Code to find in the bio: <span className={s.code}>{l.verifyCode}</span></span>
            </div>
            <div className={s.cardBody}>
              <div className={a.section}>
                <dl className={s.facts}>
                  <dt>Seller</dt><dd>{seller} · joined {sellerSince.toLocaleDateString("en-GB")}</dd>
                  <dt>Price</dt><dd>{formatUsd(l.priceCents)} {l.openToOffers ? "· offers on" : ""}</dd>
                  <dt>{rule.audience}</dt><dd>{formatCount(l.followers)}</dd>
                  <dt>Engagement</dt><dd>{l.engagementBp === null ? "—" : formatPercent(l.engagementBp)}</dd>
                  <dt>Avg views</dt><dd>{l.avgViews === null ? "—" : formatCount(l.avgViews)}</dd>
                  <dt>Revenue</dt><dd>{l.monthlyRevenueCents ? `${formatUsd(l.monthlyRevenueCents)}/mo` : "—"} {l.monetized && <Badge tone="money">monetised</Badge>}</dd>
                  <dt>Niche</dt><dd>{nicheLabel(l.niche)}</dd>
                  <dt>Audience</dt><dd>{l.audienceCountries.map(countryName).join(", ") || "—"}</dd>
                  <dt>Handle shown</dt><dd>{l.showHandle ? "Yes" : "No, masked"}</dd>
                </dl>
                <p className={s.pre}>{l.description}</p>
                <div className={s.shots}>
                  {images.map((img) => (
                    <a key={img.id} href={imageUrl(img.key)} target="_blank" rel="noopener noreferrer">
                      <Image src={imageUrl(img.key)} alt="Proof screenshot" width={140} height={186} unoptimized />
                    </a>
                  ))}
                </div>
              </div>
              <Decide id={l.id} autoCheck={autoCheck} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
