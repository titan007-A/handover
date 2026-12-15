# Handover

A marketplace for buying and selling Instagram, YouTube and TikTok accounts. Sellers prove
they own an account before it is listed; buyers pay into escrow, and the money is released
only after the account has been handed over and checked.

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

## Tests

```sh
npm test            # unit + database tests (uses the handover_test database)
npm run test:e2e    # browser flows with Playwright
npm run typecheck
npm run lint
```

## How it is put together

```
src/app            routes: market, listing pages, sell flow, account, deal room, admin
src/db             schema.ts (tables) and the client
src/lib/auth       passwords (argon2id), sessions, email tokens
src/lib/search     query parser and the ranking query
src/lib/escrow     order state machine, fees, double-entry ledger
src/lib/payments   Stripe, Razorpay and sandbox behind one interface
drizzle            SQL migrations, including the search trigger
docs               PLAN.md (what gets built and why), RESEARCH.md (competitor notes)
```

Security notes are in [docs/PLAN.md](docs/PLAN.md#3-security).

## Status

Work happens in the phases listed in the plan. Done so far:

- [x] 0. Setup: schema, migrations, design tokens, app shell, CSP
- [x] 1. Accounts: sign up, sign in, email confirmation, password reset, rate limits
- [ ] 2. Listings
- [ ] 3. Search
- [ ] 4. Offers and chat
- [ ] 5. Escrow and payments
- [ ] 6. Trust and admin
- [ ] 7. Hardening and launch
