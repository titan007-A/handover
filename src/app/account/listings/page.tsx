import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { Badge, Button, LinkButton, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { maskHandle, platformLabel } from "@/lib/listings/platforms";
import { formatCount, formatUsd } from "@/lib/money";
import { archiveListing, reopenListing } from "@/app/sell/actions";
import s from "../account.module.css";

export const metadata = { title: "Your listings" };

const TONE = { live: "money", pending: "brand", rejected: "danger", sold: "dark" } as const;
const LABEL: Record<string, string> = {
  draft: "Draft",
  pending: "In review",
  live: "Live",
  reserved: "In a deal",
  sold: "Sold",
  rejected: "Needs changes",
  archived: "Archived",
};

export default async function MyListingsPage({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const user = await requireUser("/account/listings");
  const { submitted } = await searchParams;
  const rows = await db.select().from(listings).where(eq(listings.sellerId, user.id)).orderBy(desc(listings.updatedAt));

  return (
    <div className={`wrap ${s.page}`}>
      <div className={s.head}>
        <h1>Your listings</h1>
        <LinkButton href="/sell" variant="primary" size="small">New listing</LinkButton>
      </div>
      {submitted && <Notice tone="ok">Sent for review. We will let you know when it is live.</Notice>}

      {rows.length === 0 ? (
        <div className={s.empty}>
          <p>You have not listed anything yet.</p>
          <LinkButton href="/sell" variant="primary">List an account</LinkButton>
        </div>
      ) : (
        <div className={s.rows}>
          {rows.map((l) => (
            <div key={l.id} className={s.row}>
              <div>
                <Link className={s.rowTitle} href={l.status === "live" || l.status === "sold" || l.status === "reserved" ? `/listing/${l.publicId}` : `/sell/${l.publicId}`}>
                  {l.title}
                </Link>
                <div className={s.rowMeta}>
                  <Badge tone={TONE[l.status as keyof typeof TONE] ?? "plain"}>{LABEL[l.status]}</Badge>
                  <span>{platformLabel(l.platform)}</span>
                  <span>{l.showHandle ? `@${l.handle}` : maskHandle(l.handle)}</span>
                  {l.followers > 0 && <span className="mono">{formatCount(l.followers)}</span>}
                  {l.followers > 0 && <span className="mono">{formatUsd(l.priceCents)}</span>}
                </div>
              </div>
              <div className={s.rowActions}>
                {["draft", "rejected", "pending", "live"].includes(l.status) && (
                  <LinkButton href={`/sell/${l.publicId}`} size="small">
                    {l.status === "live" || l.status === "pending" ? "Manage" : "Edit"}
                  </LinkButton>
                )}
                {["draft", "pending", "live", "rejected"].includes(l.status) && (
                  <form action={archiveListing.bind(null, l.publicId)}>
                    <Button type="submit" size="small" variant="ghost">Archive</Button>
                  </form>
                )}
                {l.status === "archived" && (
                  <form action={reopenListing.bind(null, l.publicId)}>
                    <Button type="submit" size="small">Reopen</Button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
