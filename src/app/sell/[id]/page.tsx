import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, LinkButton, Notice, Panel } from "@/components/ui";
import { requireVerifiedUser } from "@/lib/auth/session";
import { maskHandle, PLATFORM_RULES } from "@/lib/listings/platforms";
import { imagesOf, missingForReview, ownListing } from "@/lib/listings/queries";
import { imageUrl } from "@/lib/storage";
import { removeProof } from "../actions";
import { ListingForm, type ListingDefaults } from "./ListingForm";
import { CopyCode, LiveEditForm, ProofUpload, SubmitForm } from "./parts";
import s from "../sell.module.css";

export const metadata = { title: "Edit listing", robots: { index: false } };

const dollars = (cents: number | null) => (cents === null ? "" : cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
const num = (n: number | null) => (n === null ? "" : String(n));

const WHERE: Record<string, string> = {
  instagram: "your Instagram bio",
  tiktok: "your TikTok bio",
  youtube: "your channel description (YouTube Studio → Customisation → Basic info)",
};

const STATUS_TEXT: Record<string, string> = {
  draft: "Draft",
  pending: "In review",
  live: "Live",
  reserved: "In a deal",
  sold: "Sold",
  rejected: "Needs changes",
  archived: "Archived",
};

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireVerifiedUser(`/sell/${id}`);
  const listing = await ownListing(id, user.id);
  if (!listing) notFound();

  const rule = PLATFORM_RULES[listing.platform];
  const editable = listing.status === "draft" || listing.status === "rejected";
  const images = await imagesOf(listing.id);
  const missing = editable ? await missingForReview(listing.id) : [];
  const detailsDone = listing.followers >= 100 && listing.description.length >= 30;

  const defaults: ListingDefaults = {
    title: listing.title,
    niche: listing.niche,
    tags: listing.tags.join(", "),
    description: listing.description,
    followers: listing.followers ? String(listing.followers) : "",
    avgViews: num(listing.avgViews),
    engagement: listing.engagementBp === null ? "" : String(listing.engagementBp / 100),
    posts: num(listing.posts),
    accountYear: num(listing.accountYear),
    monetized: listing.monetized,
    monthlyRevenue: dollars(listing.monthlyRevenueCents),
    audienceCountries: listing.audienceCountries,
    ogEmail: listing.ogEmail,
    price: detailsDone ? dollars(listing.priceCents) : "",
    openToOffers: listing.openToOffers,
    minOffer: dollars(listing.minOfferCents),
    feePayer: listing.feePayer,
    showHandle: listing.showHandle,
  };

  return (
    <div className="wrap">
      <div className={s.titleRow}>
        <h1>@{listing.handle}</h1>
        <Badge tone={listing.status === "live" ? "money" : listing.status === "rejected" ? "danger" : "brand"}>
          {STATUS_TEXT[listing.status]}
        </Badge>
        <Badge>{rule.label}</Badge>
      </div>

      <div className={s.layout}>
        <div className={s.main}>
          {listing.status === "rejected" && listing.rejectReason && (
            <Notice tone="err">
              <b>Changes needed:</b> {listing.rejectReason}
            </Notice>
          )}
          {listing.status === "pending" && (
            <Notice tone="info">We are reviewing this listing. Keep the code in {WHERE[listing.platform]} until it goes live.</Notice>
          )}
          {listing.status === "live" && (
            <Notice tone="ok">
              This listing is live. <Link href={`/listing/${listing.publicId}`}>See the public page →</Link>
            </Notice>
          )}

          {(editable || listing.status === "pending") && (
            <Panel title="1 · Prove the account is yours">
              <div className={s.fieldset}>
                <p>
                  Add this code to {WHERE[listing.platform]}. We check it before the listing goes live; you can remove
                  it once the listing is approved.
                </p>
                <CopyCode code={listing.verifyCode} />
                <p className="muted">
                  Account: <a href={rule.profileUrl(listing.handle)} target="_blank" rel="noopener noreferrer nofollow">{rule.profileUrl(listing.handle)}</a>
                </p>
              </div>
            </Panel>
          )}

          {editable && (
            <Panel title="2 · Describe it">
              <ListingForm id={listing.publicId} defaults={defaults} audience={rule.audience} />
            </Panel>
          )}

          {editable && (
            <Panel title="3 · Proof screenshots">
              <div className={s.fieldset}>
                <p>
                  Screenshots of the account&apos;s insights or analytics: followers, reach, audience countries, earnings.
                  {!listing.showHandle && " Blur the username if you keep the handle hidden."}
                </p>
                {images.length > 0 && (
                  <div className={s.thumbs}>
                    {images.map((img) => (
                      <div key={img.id} className={s.thumb}>
                        <Image src={imageUrl(img.key)} alt="Proof screenshot" width={img.width} height={img.height} sizes="160px" />
                        <form action={removeProof.bind(null, listing.publicId, img.id)}>
                          <button type="submit" aria-label="Remove this image">×</button>
                        </form>
                      </div>
                    ))}
                  </div>
                )}
                {images.length < 8 && <ProofUpload id={listing.publicId} />}
              </div>
            </Panel>
          )}

          {listing.status === "live" && (
            <Panel title="Edit the live listing">
              <LiveEditForm
                id={listing.publicId}
                defaults={{
                  price: dollars(listing.priceCents),
                  openToOffers: listing.openToOffers,
                  minOffer: dollars(listing.minOfferCents),
                  description: listing.description,
                  feePayer: listing.feePayer,
                }}
              />
            </Panel>
          )}
        </div>

        <aside className={s.side}>
          {editable ? (
            <Panel title="4 · Send for review">
              <div className={s.fieldset}>
                <ul className={s.checklist}>
                  <li data-done="true">Account added</li>
                  <li data-done={detailsDone}>Details and price saved</li>
                  <li data-done={images.length > 0}>At least one screenshot</li>
                </ul>
                {missing.length > 0 && <p className="muted">Still needed: {missing.join(", ")}.</p>}
                <SubmitForm id={listing.publicId} ready={missing.length === 0} />
              </div>
            </Panel>
          ) : (
            <Panel title="Listing">
              <div className={s.fieldset}>
                <p className="muted">Public handle: {listing.showHandle ? `@${listing.handle}` : maskHandle(listing.handle)}</p>
                <LinkButton href="/account/listings" block>All your listings</LinkButton>
              </div>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
