import Link from "next/link";
import { Badge } from "@/components/ui";
import { countryName } from "@/lib/listings/countries";
import { nicheLabel } from "@/lib/listings/niches";
import { platformLabel } from "@/lib/listings/platforms";
import { formatCount, formatPercent, formatUsd } from "@/lib/money";
import type { Card } from "@/lib/search/query";
import s from "./card.module.css";

export function ListingCard({ card }: { card: Card }) {
  return (
    <Link href={`/listing/${card.publicId}`} className={s.card} data-tilt>
      <div className={`jewel ${s.band}`} data-stone={card.platform}>
        <span>
          {platformLabel(card.platform)} · {nicheLabel(card.niche)}
        </span>
        {card.featured && <span className={s.featured}>Featured</span>}
      </div>
      <div className={s.body}>
        <h3 className={s.title}>{card.title}</h3>
        <div className={s.sub}>
          <span className="mono">{card.handle}</span>
          {card.country && <span>{countryName(card.country)}</span>}
        </div>
      </div>
      <div className={s.nums}>
        <div className={s.num}>
          <b>{formatCount(card.followers)}</b>
          <span>{card.platform === "youtube" ? "Subs" : "Followers"}</span>
        </div>
        <div className={s.num}>
          <b>{card.engagementBp === null ? "—" : formatPercent(card.engagementBp)}</b>
          <span>Engagement</span>
        </div>
        <div className={s.num}>
          <b>{card.avgViews === null ? "—" : formatCount(card.avgViews)}</b>
          <span>Avg views</span>
        </div>
      </div>
      <div className={s.foot}>
        <div className={s.priceRow}>
          <span className={s.price}>{formatUsd(card.priceCents)}</span>
          <span className={s.tags}>
            {card.monetized && <Badge tone="money">Monetised</Badge>}
            {card.ogEmail && <Badge>OG email</Badge>}
          </span>
        </div>
        <span className={s.seller}>
          {card.sellerName}
          {card.sellerVerified && " · ID verified"}
          {card.sellerSales > 0 && ` · ${card.sellerSales} sold`}
        </span>
      </div>
    </Link>
  );
}

export function CardGrid({ cards }: { cards: Card[] }) {
  return (
    <div className={s.grid} data-reveal-each>
      {cards.map((c) => (
        <ListingCard key={c.publicId} card={c} />
      ))}
    </div>
  );
}
