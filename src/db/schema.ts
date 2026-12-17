import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Sent, Signature, Terms } from "@/lib/escrow/agreement";
import type { Deal, WantedDocument } from "@/lib/payments/escrowcom";
import type { Brief } from "@/lib/studio/brief";

const citext = customType<{ data: string }>({ dataType: () => "citext" });
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const PLATFORMS = ["instagram", "youtube", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const users = pgTable("users", {
  id: id(),
  email: citext("email").notNull().unique(),
  username: citext("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name"),
  bio: text("bio"),
  country: text("country"),
  role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
  emailVerifiedAt: ts("email_verified_at"),
  totpSecret: text("totp_secret"),
  totpEnabledAt: ts("totp_enabled_at"),
  kycStatus: text("kyc_status", { enum: ["none", "pending", "verified", "rejected"] }).notNull().default("none"),
  bannedAt: ts("banned_at"),
  banReason: text("ban_reason"),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    // sha256 of the cookie token; the token itself is never stored
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    secondFactorAt: ts("second_factor_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const emailTokens = pgTable("email_tokens", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["verify", "reset"] }).notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const LISTING_STATUS = ["draft", "pending", "live", "reserved", "sold", "rejected", "archived"] as const;
export type ListingStatus = (typeof LISTING_STATUS)[number];

export const listings = pgTable(
  "listings",
  {
    id: id(),
    publicId: text("public_id").notNull().unique(),
    sellerId: uuid("seller_id").notNull().references(() => users.id),
    platform: text("platform", { enum: PLATFORMS }).notNull(),
    handle: citext("handle").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    niche: text("niche").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'`),
    followers: integer("followers").notNull(),
    avgViews: integer("avg_views"),
    // basis points: 3.45% is 345
    engagementBp: integer("engagement_bp"),
    posts: integer("posts"),
    monthlyRevenueCents: integer("monthly_revenue_cents"),
    monetized: boolean("monetized").notNull().default(false),
    accountYear: smallint("account_year"),
    audienceCountries: text("audience_countries").array().notNull().default(sql`'{}'`),
    ogEmail: boolean("og_email").notNull().default(false),
    priceCents: integer("price_cents").notNull(),
    openToOffers: boolean("open_to_offers").notNull().default(true),
    minOfferCents: integer("min_offer_cents"),
    feePayer: text("fee_payer", { enum: ["buyer", "seller", "split"] }).notNull().default("buyer"),
    showHandle: boolean("show_handle").notNull().default(false),
    status: text("status", { enum: LISTING_STATUS }).notNull().default("draft"),
    rejectReason: text("reject_reason"),
    verifyCode: text("verify_code").notNull(),
    ownershipVerifiedAt: ts("ownership_verified_at"),
    featuredUntil: ts("featured_until"),
    search: tsvector("search"),
    submittedAt: ts("submitted_at"),
    liveAt: ts("live_at"),
    soldAt: ts("sold_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("listings_seller_idx").on(t.sellerId),
    index("listings_status_platform_idx").on(t.status, t.platform),
    index("listings_search_idx").using("gin", t.search),
    index("listings_title_trgm_idx").using("gin", sql`${t.title} gin_trgm_ops`),
    index("listings_handle_trgm_idx").using("gin", sql`(${t.handle}::text) gin_trgm_ops`),
    // one active listing per account
    uniqueIndex("listings_account_active_uq")
      .on(t.platform, t.handle)
      .where(sql`status in ('pending', 'live', 'reserved')`),
    check("listings_price_ck", sql`${t.priceCents} between 1000 and 1000000000`),
    check("listings_followers_ck", sql`${t.followers} >= 0`),
  ],
);

export const listingImages = pgTable(
  "listing_images",
  {
    id: id(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: smallint("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("listing_images_listing_idx").on(t.listingId)],
);

export const priceHistory = pgTable("price_history", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  priceCents: integer("price_cents").notNull(),
  createdAt: createdAt(),
});

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    priceAtSaveCents: integer("price_at_save_cents").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

export const savedSearches = pgTable("saved_searches", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  query: text("query").notNull(),
  alerts: boolean("alerts").notNull().default(true),
  lastAlertAt: ts("last_alert_at"),
  createdAt: createdAt(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    buyerId: uuid("buyer_id").notNull().references(() => users.id),
    sellerId: uuid("seller_id").notNull().references(() => users.id),
    lastMessageAt: ts("last_message_at").notNull().defaultNow(),
    buyerReadAt: ts("buyer_read_at"),
    sellerReadAt: ts("seller_read_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("conversations_listing_buyer_uq").on(t.listingId, t.buyerId)],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id").references(() => users.id),
    kind: text("kind", { enum: ["text", "event"] }).notNull().default("text"),
    body: text("body").notNull(),
    masked: boolean("masked").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

export const OFFER_STATUS = ["open", "accepted", "declined", "withdrawn", "expired"] as const;

export const offers = pgTable(
  "offers",
  {
    id: id(),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    buyerId: uuid("buyer_id").notNull().references(() => users.id),
    amountCents: integer("amount_cents").notNull(),
    // whoever named the current amount; the other side is the one who can accept it
    lastBy: text("last_by", { enum: ["buyer", "seller"] }).notNull().default("buyer"),
    status: text("status", { enum: OFFER_STATUS }).notNull().default("open"),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("offers_one_open_uq").on(t.listingId, t.buyerId).where(sql`status = 'open'`),
    index("offers_listing_idx").on(t.listingId),
  ],
);

export const ORDER_STATUS = [
  "awaiting_payment",
  "funded",
  "transferring",
  "inspecting",
  "disputed",
  "completed",
  "refunded",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const orders = pgTable(
  "orders",
  {
    id: id(),
    publicId: text("public_id").notNull().unique(),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    buyerId: uuid("buyer_id").notNull().references(() => users.id),
    sellerId: uuid("seller_id").notNull().references(() => users.id),
    offerId: uuid("offer_id").references(() => offers.id),
    priceCents: integer("price_cents").notNull(),
    feeCents: integer("fee_cents").notNull(),
    buyerTotalCents: integer("buyer_total_cents").notNull(),
    sellerNetCents: integer("seller_net_cents").notNull(),
    status: text("status", { enum: ORDER_STATUS }).notNull().default("awaiting_payment"),
    provider: text("provider"),
    paymentDueAt: ts("payment_due_at").notNull(),
    fundedAt: ts("funded_at"),
    sellerDueAt: ts("seller_due_at"),
    transferStartedAt: ts("transfer_started_at"),
    inspectionEndsAt: ts("inspection_ends_at"),
    remindersSent: smallint("reminders_sent").notNull().default(0),
    closedAt: ts("closed_at"),
    checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("orders_listing_active_uq")
      .on(t.listingId)
      .where(sql`status in ('awaiting_payment', 'funded', 'transferring', 'inspecting', 'disputed')`),
    index("orders_buyer_idx").on(t.buyerId),
    index("orders_seller_idx").on(t.sellerId),
    index("orders_status_idx").on(t.status),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id),
    kind: text("kind").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
);

export const payments = pgTable("payments", {
  id: id(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  provider: text("provider", { enum: ["stripe", "razorpay", "escrowcom", "sandbox"] }).notNull(),
  providerRef: text("provider_ref").notNull().unique(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status", { enum: ["created", "succeeded", "failed", "refunded"] }).notNull().default("created"),
  // what Escrow.com last told us about the deal
  deal: jsonb("deal").$type<Deal>(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// The written agreement Escrow.com wants from both sides of a social account sale.
export const agreements = pgTable("agreements", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  // goes up when Escrow.com turns a copy down and both sides have to sign again
  version: smallint("version").notNull().default(1),
  // what was signed, as it stood at the first signature
  terms: jsonb("terms").$type<Terms>().notNull(),
  buyerSignature: jsonb("buyer_signature").$type<Signature>(),
  sellerSignature: jsonb("seller_signature").$type<Signature>(),
  // the documents Escrow.com was still asking for when we last looked, and the ones we sent
  wanted: jsonb("wanted").$type<WantedDocument[]>().notNull().default([]),
  sent: jsonb("sent").$type<Sent[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const webhookEvents = pgTable("webhook_events", {
  // "<provider>:<event id>", so a replayed webhook is a no-op
  id: text("id").primaryKey(),
  receivedAt: ts("received_at").notNull().defaultNow(),
});

export const LEDGER_ACCOUNTS = ["gateway", "escrow", "fees", "wallet", "payouts"] as const;

export const ledger = pgTable(
  "ledger",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    txId: uuid("tx_id").notNull(),
    account: text("account", { enum: LEDGER_ACCOUNTS }).notNull(),
    userId: uuid("user_id").references(() => users.id),
    amountCents: integer("amount_cents").notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    payoutId: uuid("payout_id"),
    memo: text("memo").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ledger_account_user_idx").on(t.account, t.userId), index("ledger_tx_idx").on(t.txId)],
);

export const vault = pgTable("vault", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  sealed: text("sealed").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const disputes = pgTable("disputes", {
  id: id(),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  openedBy: uuid("opened_by").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  details: text("details").notNull(),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  outcome: text("outcome", { enum: ["refund", "release", "split"] }),
  buyerShareCents: integer("buyer_share_cents"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decisionNote: text("decision_note"),
  createdAt: createdAt(),
  resolvedAt: ts("resolved_at"),
});

export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id),
    authorId: uuid("author_id").notNull().references(() => users.id),
    subjectId: uuid("subject_id").notNull().references(() => users.id),
    rating: smallint("rating").notNull(),
    body: text("body").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reviews_order_author_uq").on(t.orderId, t.authorId),
    index("reviews_subject_idx").on(t.subjectId),
    check("reviews_rating_ck", sql`${t.rating} between 1 and 5`),
  ],
);

export const payouts = pgTable("payouts", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  amountCents: integer("amount_cents").notNull(),
  method: text("method", { enum: ["bank", "upi", "paypal"] }).notNull(),
  destination: text("destination").notNull(),
  destinationHint: text("destination_hint").notNull(),
  status: text("status", { enum: ["requested", "paid", "rejected"] }).notNull().default("requested"),
  reference: text("reference"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: ts("decided_at"),
  createdAt: createdAt(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const outbox = pgTable("outbox", {
  id: id(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  sentAt: ts("sent_at"),
  error: text("error"),
  createdAt: createdAt(),
});

export const reports = pgTable("reports", {
  id: id(),
  reporterId: uuid("reporter_id").notNull().references(() => users.id),
  listingId: uuid("listing_id").references(() => listings.id),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  createdAt: createdAt(),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorId: uuid("actor_id").references(() => users.id),
    action: text("action").notNull(),
    target: text("target"),
    ip: text("ip"),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)],
);

export const CREATION_STATUS = ["waiting", "working", "ready", "failed"] as const;

// An animated video someone asked for. The studio holds the script and the files; this row says
// whose it is and where it stood when we last looked.
export const creations = pgTable(
  "creations",
  {
    id: id(),
    publicId: text("public_id").notNull().unique(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    // empty until the studio has taken it
    studioId: text("studio_id").unique(),
    brief: jsonb("brief").$type<Brief>().notNull(),
    status: text("status", { enum: CREATION_STATUS }).notNull().default("waiting"),
    title: text("title").notNull(),
    durationSec: integer("duration_sec"),
    // the finished file, and the version of the video it was made from
    videoId: integer("video_id"),
    fileOf: text("file_of"),
    triedAt: ts("tried_at"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("creations_user_idx").on(t.userId, t.createdAt)],
);
