# Handover

Two things on one site. The start page asks which one you came for.

- **Create**: type an idea, get an animated vertical video with a script, a voice, music and
  captions. Change it in plain words, then download the MP4.
- **Market**: buy and sell Instagram, YouTube and TikTok accounts. Sellers prove they own an
  account before it is listed; buyers pay into escrow, and the money is released only after
  the account has been handed over and checked.

Built with Next.js 16, PostgreSQL and Drizzle. No UI kit: the CSS is written by hand.

## Running it locally

Needs Node 22 or newer. No Docker: `npm run db` downloads and starts a real Postgres 18.

```sh
npm install
cp .env.example .env        # then fill VAULT_KEY and CRON_SECRET (see the comments)
npm run db                  # leave running in its own terminal
npm run db:migrate
npm run seed                # optional: demo users and listings
npm run dev
```

Open http://localhost:3000. The seed prints the demo logins.

`PAYMENTS_MODE=sandbox` (the default) replaces Stripe and Razorpay with a simulated checkout,
so the whole escrow flow can be tried without keys. Every page shows a test-mode bar while it
is on.

To try Escrow.com as well, sign up on escrow-sandbox.com, create a key under Integrations → API
and fill `ESCROW_EMAIL` and `ESCROW_API_KEY`. It then appears next to the test payment.

### The video studio

Handover does not make the videos itself. A separate studio server writes, voices, draws and
films them; Handover talks to it over HTTP and keeps who owns which video
([how that works](docs/PLAN.md#9-create-the-video-half)). Fill `STUDIO_URL`, `STUDIO_USER`
and `STUDIO_PASSWORD`. Without them the Create page opens but says it is not open yet.

The studio may be switched off at any time. Ideas are saved here first and sent when it is
back, so nobody loses anything.

## Tests

```sh
npm test            # unit + database tests (uses the handover_test database)
npm run test:e2e    # browser flows; needs a seeded server, E2E_BASE_URL defaults to :3000
npm run typecheck
npm run lint
```

The database tests truncate tables, so they refuse to run unless the URL points at a test
database.

## How it is put together

```
src/app            routes: start page, create, market, sell flow, account, deal room, admin
src/db             schema.ts (tables) and the client
src/lib/auth       passwords (argon2id), sessions, email tokens
src/lib/search     query parser and the ranking query
src/lib/escrow     order state machine, double-entry ledger, payouts, timers
src/lib/deals      offers, chat, contact masking
src/lib/studio     the video studio: client, limits, what a person may change
src/lib/payments   Stripe, Razorpay, Escrow.com and sandbox behind one interface
drizzle            SQL migrations, including the search trigger
docs               PLAN.md (what gets built and why), RESEARCH.md (competitor notes)
```

Security notes are in [docs/PLAN.md](docs/PLAN.md#3-security).

## Going live

The site runs end to end in sandbox mode. To take real money:

1. **Stripe**: set `STRIPE_SECRET_KEY`, add a webhook to `/api/webhooks/stripe` for
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and put its
   signing secret in `STRIPE_WEBHOOK_SECRET`.
2. **Razorpay** (UPI for India): set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, add a webhook
   to `/api/webhooks/razorpay` for `payment.captured` with `RAZORPAY_WEBHOOK_SECRET`.
   International (USD) payments have to be enabled on the Razorpay account.
3. **Escrow.com**: with a verified account on escrow.com, set `ESCROW_EMAIL` and
   `ESCROW_API_KEY`, then register the webhook once:

   ```sh
   curl https://api.escrow.com/2017-09-01/customer/me/webhook -u "$ESCROW_EMAIL:$ESCROW_API_KEY" \
     -H "Content-Type: application/json" -d '{"url":"https://<site>/api/webhooks/escrowcom"}'
   ```

   Fill in that account's own details and save a US dollar bank account in it: each deal's fee is
   sent to the default one, or the one that costs least to pay. Admin warns while there is none.
   Ask them to switch on two things for the account: acting on behalf of customers (so that
   sending, accepting and the paperwork can all be done here) and an automatic document request
   on every deal. Set `BROKER_NAME` to the legal name behind the account; it goes on the sale
   agreements that both sides sign in the deal room.
4. **Email**: `RESEND_API_KEY` and a verified `MAIL_FROM` domain. Until then emails wait in
   the outbox (Admin → Emails).
5. **Uploads**: `BLOB_READ_WRITE_TOKEN` for Vercel Blob. Without it uploads go to local disk,
   which does not survive on Vercel.
6. **Videos**: `STUDIO_URL`, `STUDIO_USER` and `STUDIO_PASSWORD`. The limits (3 a day each,
   25 a day for everyone) are in `src/lib/studio/creations.ts`.
7. Set `PAYMENTS_MODE=live`. The test-mode bar disappears and the sandbox checkout returns 404.
8. Have a lawyer read `/terms` and `/privacy`, and add the company name and address.

Timers (unpaid orders expiring, payment release after the check window, reminders) run from
the daily cron in `vercel.json` and, at most every five minutes, after someone opens a deal
room or their list of videos. The same timers send ideas that waited for the studio.

## Status

- [x] 0. Setup: schema, migrations, design tokens, app shell, CSP
- [x] 1. Accounts: sign up, sign in, email confirmation, password reset, rate limits
- [x] 2. Listings: sell flow, ownership code, proof screenshots, review queue
- [x] 3. Search: query syntax, ranking, typo correction, facets, saved searches with alerts
- [x] 4. Offers and chat: counter-offers, contact details masked until payment
- [x] 5. Escrow and payments: order states, ledger, Stripe/Razorpay/sandbox, payouts
- [x] 6. Trust and admin: reviews, disputes, two-step login, reports, admin pages
- [x] 7. Hardening: tests, production CSP check, sitemap, help and legal pages
- [x] 8. Start page with two parts, and the video half (Create)
