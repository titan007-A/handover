# Handover: build plan

Handover is a marketplace where creators sell Instagram, YouTube and TikTok accounts and
buyers pay through an escrow that only releases the money once the account is really theirs.

This file is the plan the code follows. Each phase ends with tests and a working build.

## 1. Product

### Who uses it

- **Visitor**: browses and searches listings, reads seller profiles.
- **Buyer**: saves listings and searches, sends offers, pays into escrow, receives the account,
  confirms or disputes.
- **Seller**: lists accounts, proves ownership, answers offers, hands the account over,
  withdraws earnings.
- **Admin**: approves listings, resolves disputes, approves payouts, bans users.

One user can buy and sell; there is no separate seller account.

### Core flows

**Listing**

1. Seller pastes the profile URL. We normalise it to `platform + handle`; only known hosts
   are accepted.
2. We give a one-time code (`HND-7Q4K-PX`). The seller puts it in the bio / channel
   description. Ownership is checked by an admin (and automatically for YouTube when an API
   key is configured). Until then the listing cannot go live.
3. Seller fills in the numbers (followers, average views, engagement, monetisation, revenue,
   audience countries, account age, OG email) and uploads proof screenshots.
4. The listing goes to the review queue; an admin approves or rejects with a reason.
5. Live listings show the handle masked (`fit****ub`) unless the seller chooses to show it.

**Buying**

- *Buy now* at the asking price, or *make an offer* (counter, accept, decline, expire after
  48 h). One open offer per buyer per listing.
- Chat per listing. Before a deal is paid, e-mail addresses, phone numbers and messenger
  handles are masked in messages so the deal stays protected.

**Escrow** (state machine in `src/lib/escrow`)

```
awaiting_payment ─pay─► funded ─seller starts─► transferring ─seller done─► inspecting
      │                   │                          │                         │
   cancel/expire       seller late (48 h)          dispute                 confirm / 72 h
      ▼                   ▼                          ▼                         ▼
  cancelled            refunded                  disputed ──admin──►  completed (seller paid)
                                                     └──────────────►  refunded / split
```

- Money is integer cents. Every movement is a pair of ledger entries (double entry), so the
  escrow balance can always be recomputed and audited.
- Deals paid through Escrow.com (`held.ts`) never touch our ledger except for our fee: that
  company holds the money and pays the seller. Such an order becomes paid, complete or refunded
  only after we have read that state back from its API; its webhooks are unsigned, so they only
  tell us which deal to read.
- Escrow.com also wants a written agreement from both sides of a social account sale. Both sign
  it in the deal room, we make one PDF and hand it in for each of them
  (`escrow/agreement.ts`). A copy they turn down comes back as a new request: both sign again.
- Webhooks from Stripe and Razorpay are verified (signature), idempotent (unique event id) and
  the only thing that can move their orders to `funded`.
- Login details for the account are stored encrypted (AES-256-GCM) and only the buyer of a
  funded order can open them; every reveal is logged.
- Per-platform transfer checklist: Instagram (email, phone, password, 2FA, OG email),
  YouTube (add as manager → 7-day wait → primary owner), TikTok (email, phone, password).
- Inspection: 72 h after the seller marks the transfer done. Reminders at 24 h and 60 h;
  silence after 72 h completes the order.
- Dispute: either side, with evidence. Admin decides full refund, release, or a split, and
  must write a reason.

**Money out**

- Completed orders credit the seller's wallet. Sellers request a payout; an admin approves it
  and records the payout reference. Identity check (KYC) before the first payout over $500.

### Fees (one table, used everywhere)

| Deal amount | Escrow fee |
|---|---|
| first $2,000 | 7% |
| above $2,000 | 4% |
| minimum | $10 |

Buyer pays by default; the seller can choose to pay it or split it 50/50 when listing.
Listing is free. Featured placement: $19 for 7 days (phase 6).

## 2. Search engine

Postgres does the work, no extra service to run.

- **Document**: a weighted `tsvector` per listing: title and handle (A), niche and tags (B),
  description (C), using the `simple` config plus `unaccent` so handles and non-English words
  are not stemmed away.
- **Query language** parsed in `src/lib/search/parse.ts`:
  `fitness "home workout" -crypto followers:>50k price:<1500 platform:instagram er:>3
  monetized:yes country:IN verified`. Filters typed in the box and filters chosen in the
  panel are the same object, so the URL is always shareable.
- **Typo tolerance**: if the full-text match finds little, words are corrected against a
  lexicon built from live listings with `pg_trgm` similarity, and the page says
  "Showing results for …".
- **Ranking** for "best match":
  `text_rank × 3 + trigram(title, q) × 2 + quality`, where quality mixes ownership verified,
  seller rating, completed deals, listing completeness and freshness
  (`exp(-days_live / 30)`); featured listings get a fixed boost.
- **Sorts**: best match, newest, price ↑/↓, most followers, cheapest per 1k followers,
  highest engagement.
- **Facets**: counts per platform, niche and price band for the current result set.
- **Suggest**: `/api/suggest` returns niches and matching listing titles while typing.
- **Saved searches** store the parsed query; when a listing is approved it is matched against
  them and the owners are notified.

## 3. Security

| Risk | Control |
|---|---|
| Account takeover | argon2id passwords, rate-limited login, optional TOTP 2FA, sessions stored hashed, httpOnly + Secure + SameSite=Lax cookies, rotation on login |
| CSRF | server actions check Origin; route handlers that change state check Origin too |
| XSS | React escaping only, no `dangerouslySetInnerHTML` on user text, strict CSP with nonces |
| IDOR | every query for private data is scoped to the session user; tests try other users' ids |
| SQL injection | Drizzle parameters only; search input is parsed, never concatenated |
| Payment fraud | webhook signatures, amounts read from our DB not the client, idempotency keys |
| Credential leaks | AES-256-GCM with a key from env, decrypt only for the order's buyer, audit log |
| Uploads | size limit, magic-byte check, re-encoded with sharp (EXIF and payloads stripped) |
| Abuse | rate limits per user/IP on login, signup, offers, messages; report button; bans |
| Secrets | `.env` never committed; startup fails if a production secret is missing |

## 4. Design

- Mobile first: designed at 375 px, then widened. Filters open as a bottom sheet on phones
  and a sidebar on desktop. Listing pages keep the price and the buy button in a sticky bar.
- Quiet and expensive rather than loud: deep colour fields, hairline borders, soft shadows,
  rounded cards, and one signature drawing (the engraved rosette from banknotes, for money
  that is kept safe).
- Colour: emerald `#0B6049` for actions, night green `#07291F` for the hero and footer,
  champagne `#EAD9A8` as the accent on dark. Each platform is a gemstone: ruby for Instagram,
  garnet for YouTube, sapphire for TikTok. No neon, no cream backgrounds.
- Type: Bodoni Moda for headings and large figures, in a sturdier optical size wherever it is
  small; Hanken Grotesk for everything else.
- Motion: cards lean towards the mouse, main buttons are pulled by it, light follows it across
  coloured surfaces, blocks slide in on scroll, a line and a seal show while a page loads, and
  the home page opens with a short drawing once per visit. All of it is off for people who ask
  their system for less motion, and nothing depends on it.
- Hand-written CSS with tokens in `src/styles/tokens.css`; no UI kit.

## 5. Stack

- Next.js 16 (App Router, server actions, `proxy.ts` for CSP), React 19, TypeScript strict.
- PostgreSQL 18 with Drizzle ORM and SQL migrations; `embedded-postgres` for local dev and
  tests, Neon in production.
- Payments: Stripe Checkout, Razorpay Orders and Escrow.com behind one `PaymentProvider` interface, plus a
  sandbox provider for local work and the public demo (clearly marked, no real money).
- Files: Vercel Blob in production, local disk in dev.
- Email: Resend when a key is set; otherwise an outbox table you can read in the admin panel.
- Jobs: Vercel Cron hits `/api/cron/*` (escrow timers, offer expiry, saved-search alerts),
  protected by a secret.
- Tests: Vitest for units and DB integration (real Postgres), Playwright for flows.

## 6. Phases

| # | Phase | Done when |
|---|---|---|
| 0 | Repo, tooling, DB, schema, design tokens, layout | `npm run build` passes, CI green |
| 1 | Accounts: sign up, login, sessions, email verify, reset, rate limits | auth tests incl. brute force + session theft cases |
| 2 | Listings: sell wizard, ownership code, screenshots, review queue, listing page | a listing goes from draft to live by an admin |
| 3 | Search: parser, ranking, typo fix, facets, sorts, suggest, platform pages, saved items | search tests on seeded data, pages fast on phone |
| 4 | Deals: offers, chat with masking, buy now | offer → accept → order created |
| 5 | Escrow: payments, webhooks, ledger, vault, transfer, inspection, disputes, wallet, payouts | full paid deal end to end in Playwright |
| 6 | Trust: reviews, seller levels, reports, admin console, notifications, 2FA, featured | admin can run the market without the DB |
| 7 | Hardening: security pass, a11y, performance, SEO (sitemap, JSON-LD), docs, deploy | audit list empty, live on Vercel |

## 7. Not in v1

- Automatic follower verification through Instagram/TikTok APIs (they do not offer one to
  third parties); numbers are seller-declared with screenshot proof and admin review.
- Crypto payments.
- Auctions.

## 8. Risk worth stating

Instagram, TikTok and YouTube terms do not allow selling accounts. Marketplaces in this space
operate anyway, but the platforms can disable a sold account. The terms page says so, the
listing form asks the seller to confirm they own the account, and the escrow protects the
buyer only up to the handover.

## 9. Create: the video half

The start page (`/`) has two boxes, Create and Market. What used to be the home page is now
`/market`. The header has a switch between the two, and each has its own links.

One page, one question: what is your video about? Everything else has a default. A look is
picked by watching it, not by reading its name. Voice, length, type and painted pictures sit
behind "More choices".

| Step | What happens |
|---|---|
| Idea | Anyone can fill in the form. Pressing the button asks for an account and brings the idea back afterwards. |
| Making | The idea is saved in `creations`, then sent to the studio. The page shows the step it is on and can be closed. |
| Ready | The preview is drawn live in the browser by the same player the studio films, so what you see is what you get. |
| Changing | In plain words, or look, voice, pictures and every line on their own. One step back at any time. |
| File | Filmed on request. A file belongs to the version it was made from: change the video and the button says "Get the video" again. |

How it stays safe:

- The browser never talks to the studio. Every request goes through our server, which checks
  whose video it is. The studio's address, account and cookies stay here.
- The player runs in a frame with its own, stricter policy. No other page can be framed.
- Three videos a day each, 25 a day for everyone, counted under a lock. Changes and files
  have daily limits too.
- A deleted video is deleted at the studio as well, by the timers if the studio was off.

Left out for now:

- **PENDING: daily autopilot and posting straight to Instagram.** Both hang on accounts inside
  the studio. They need an Instagram login per Handover user first.
- **Song stories and singer edits.** They download other people's songs, which is not something
  a public site should offer.
