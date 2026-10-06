# Wealthora Bet

A sports betting site: members register, fund a wallet, and bet on fixtures at fixed odds (singles and accumulators).

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4, backed by **Postgres** (Neon in production), with server actions,
sessions, role-based access, an audit log and atomic transactions. Implements the design handoff in
`../Wealthora Design System implementation/design_handoff_wealthora`.

## Quick start

```bash
npm install
cp .env.example .env.local     # then set DATABASE_URL (a free Neon database, or `npm run dev:postgres` for one on your own computer)
npm run db:setup               # creates the tables, columns and indexes (seconds, safe to re-run)
npm run db:seed                # loads demo data that reproduces the design's figures
npm run dev                    # http://localhost:3000
```

Requires **Node 22.13+** (Node 24 recommended). The Postgres user needs rights to create tables
(`databases`, `tables`, `columns`, `indexes`, `rows` read + write). Keep it only in `.env.local` or your host's secret store.

### Demo accounts (password `Wealthora!2026`, change via `SEED_*_PASSWORD`)

| Email | Role | Can do |
| --- | --- | --- |
| `adaeze@wealthora.test` | User | Dashboard from the design (KYC pending) |
| `admin@wealthora.test` | Super Admin | Everything |
| `finance@wealthora.test` | Finance Admin | Withdrawals, payments, reports |
| `kyc@wealthora.test` | KYC Admin | KYC review, fraud |
| `invest@wealthora.test` | Sportsbook Admin | Fixtures, odds, results, reports |
| `support@wealthora.test` | Support Admin | Support, content, rewards |

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Develop / production build / serve |
| `npm run db:setup` | Create missing tables, columns, indexes (idempotent) |
| `npm run db:seed` | Load demo data (refuses if users already exist) |
| `npm run db:reset -- --yes` | **Deletes all Wealthora tables**, recreates them and reseeds. Add `--empty` to skip demo data (do this before going live) |
| `ADMIN_PASSWORD=… npm run create-admin -- email "Name" [role]` | Create or promote an admin. Use this in production instead of demo data |
| `npm run lint` · `typecheck` · `check` | ESLint · TypeScript · both + build (CI) |

## What the backend does

- **Auth**: sign-up / sign-in / sign-out with scrypt password hashes; random session tokens stored only as truncated
  SHA-256 hashes; httpOnly + SameSite cookies (Secure in production); 7-day sessions; lockout after 5 failed attempts
  per email (20 per IP) in 15 minutes. `src/proxy.ts` redirects signed-out visitors; every layout, page and action
  re-checks the session server-side.
- **RBAC** (`src/server/rbac.ts`): roles map to permissions; admin navigation, pages and actions are filtered and
  enforced by permission. Users can't open `/admin`.
- **Ledger** (`ledger_entries`): every money movement is a row in integer kobo. Funding and Reward wallets are
  separate; balances are always derived, never stored.
- **Atomic changes**: every multi-step change (withdrawal decision, KYC review, sign-up, withdrawal request) is ONE
  Appwrite transaction, so a failure rolls everything back, and is guarded by that lock. Deterministic row ids on the audit entry and the
  held-funds release make a decision idempotent: a double click or two admins at once can't both win.
- **Withdrawals**: users request from the Funding wallet (KYC-verified only); funds are held immediately. Admins
  approve/reject with a **required reason**; rejects return the held funds. Above
  `NEXT_PUBLIC_WITHDRAWAL_APPROVAL_THRESHOLD` (₦2,000,000) **two different admins** must approve.
- **KYC**: users submit ID type + number (only the last 4 characters are stored); KYC admins verify (Level 1/2),
  reject or request info, with a reason; users are notified.
- **Audit log**: logs admin sign-ins, every decision with reason and IP, sign-ups, withdrawal requests, KYC
  submissions and exports. The app has no edit or delete path for it (see "Known limits").
- **Admin overview**: metrics, money flow, action queue, sidebar badges and system health are computed live from
  Appwrite for the selected 7 / 30 / 90-day range. Export downloads a CSV (formula-injection safe).
- **System health**: Appwrite latency is measured; payment/crypto/email/webhook providers show "Not configured"
  until their keys are set in the environment.

## Sportsbook

- **Fixtures and odds**: admins add fixtures in **Admin → Sportsbook** with decimal odds for match result (1X2), over/under 2.5 goals and
  both teams to score. Betting closes by itself at kick-off. `npm run db:seed-fixtures` loads made-up demo fixtures.
- **Bets**: singles and accumulators (up to 10 picks, one per fixture). Odds are locked when the bet is confirmed. Stake ₦100–₦5,000,
  maximum payout ₦1,000,000 per bet (`src/lib/betting.ts`).
- **Settlement**: an admin enters the final score (twice) after kick-off; winning bets are paid at once. A fixture can be cancelled instead,
  which voids its picks (singles refunded, accumulators continue). Payouts use a fixed ledger row id, so a bet can never be paid twice,
  and "Finish settling" safely resumes a settlement that was interrupted.
- **Demo or real money**: **Admin → Settings → Real-money betting** is OFF by default, so members bet with play money (`play_entries`).
  Switched on, stakes come from the Funding wallet and winnings go back to it (`ledger_entries` kinds `bet_stake`, `bet_win`, `bet_refund`).
  It refuses to switch on while demo fixtures are open and requires confirming you hold a betting licence.
- **On Vercel**, every deploy first runs `scripts/predeploy.ts`: it creates missing tables/columns and loads demo fixtures if there are none.
- The engine is `src/server/betting.ts`. The old property tables (`properties`, `investments`, …) are still defined in the schema so no
  data is dropped, but no screen uses them. `npm run db:seed` still loads the old demo data into them.

## Payments: how members pay

Members open **Wallet → Deposit** and choose how to pay:

- **Bank transfer in NGN, USD, GBP or EUR.** You add company bank accounts in **Admin → Payments → Add a bank account** whenever you like.
  Each member is paired automatically with the active account that has the fewest members (per currency), sees its details plus a unique
  payment reference (`WLT-<n>`), pays, then submits the transfer reference. An admin matches it on the bank statement and credits the
  Funding wallet. You can also pair a specific member with a specific account (Admin → Payments → Pair a member). Disabling an account
  moves its members to another one on their next deposit.
- **Crypto: BTC, ETH, USDT (TON).** One company wallet per coin (checksum-verified; `npm run verify-addresses`). The member sends, then submits
  the transaction hash and the wallet they sent from. An admin verifies it on the block explorer and credits the naira value. Crediting
  needs a KYC-verified member; each transaction hash can be claimed once.

Both flows credit only after an admin confirms, require a written reason, are audited, and need a second admin above ₦2,000,000.

## Read & Earn

Admins post articles in **Admin → Read & Earn** (post fresh ones every day; schedule ahead if you like). Members read them in
**Dashboard → Read & Earn** and earn **points**: the default is **8 points per article, 1 point = ₦10, so ₦80**, paid straight into the
Reward wallet. Admins can set a different number of points on each post.

Rules enforced on the server (the browser can't cheat them): an article pays a member once; the member must spend a minimum reading time on
the page (about 60% of normal reading speed, 15–120 s) and scroll to the end; at most 10 articles a day per member; drafts and not-yet-live
posts are invisible to members; only admins with the rewards permission can post. Change the amounts with `READ_DEFAULT_POINTS`,
`READ_POINT_VALUE_NGN` and `READ_DAILY_LIMIT`. `npm run db:seed-articles` loads three starter articles.

## Pictures

Site pictures live in `public/images/` (see `public/images/README.txt` for what each file is used for). Replace a file with another of the same name to change it. Only use pictures you made, own or are licensed to use.

## Passwords and email

Signed-in members change their password in **Settings** (signs out other devices). **Forgot password** emails a one-time link that expires in
30 minutes; it needs SMTP settings (see `.env.example`; Gmail works with a Google App Password). Until SMTP is set, System Health shows
Email: Not configured and no reset emails are sent.

## Project layout

```
src/
  proxy.ts               signed-out redirect for /dashboard and /admin
  app/actions/           server actions: auth, withdrawals, kyc, notifications
  app/(marketing)/       landing, sign-in, sign-up, legal pages
  app/dashboard/         user dashboard + wallet, profile (KYC), notifications, transactions
  app/admin/             overview + KYC, withdrawals, audit logs, system health, search, export (CSV)
  server/                appwrite (client), schema (tables), auth, rbac, audit, password, queries/*
  components/            ui, landing, dashboard, admin
  lib/                   format helpers, shared types, nav, site config, marketing & legal copy
scripts/                 db:setup, db:seed, db:reset, create-admin
```

## Deploying

The database is hosted by Appwrite, so the app itself is stateless and runs on any Node host: Vercel (`vercel.json` pins functions to Frankfurt, next to Appwrite), Railway,
Render, Fly.io, a VPS, or Docker.

```bash
docker build -t wealthora-web --build-arg NEXT_PUBLIC_SITE_URL=https://your-domain.com .
docker run -d -p 3000:3000 --env-file .env.production --name wealthora wealthora-web
docker exec -e ADMIN_PASSWORD='a-long-password' wealthora node scripts/create-admin.ts you@company.com "Your Name"
```

**Before going public, remove the demo accounts** (their password is published in this README): run `npm run db:reset -- --yes --empty`, then create your own admin with `create-admin`.

Production checklist: set the `APPWRITE_*` variables as host secrets, run `npm run db:setup` once, create your first
admin with `create-admin` (do **not** run `db:seed` in production), set `NEXT_PUBLIC_SITE_URL`, and rotate any API
key that has ever been pasted into chat or committed.

## Known limits

- **Audit log immutability**: Appwrite has no database triggers, so the log is append-only by convention (the app never
  edits it). Anyone holding the Appwrite console login or the API key could change it. Protect both, and use a
  dedicated key with the minimum scopes.
- **Locks**: read-check-write steps (balance check, KYC resubmission, decisions) use a two-layer lock: an in-process queue plus an Appwrite row lock (unique row id, 20 s expiry), so they hold across many serverless instances. Tested with 3 separate processes: 15 of 15 updates vs 6 without the lock. A holder that crashes frees the lock after 20 s.
- **Aggregates are computed in code** (Appwrite has no SUM/JOIN) and `count` is capped near 5,000. Fine for thousands of
  users; for much larger scale, maintain running totals in a counters table.
- **Page speed**: each page makes several calls to Appwrite (about 1 to 1.5 s in testing from here). Authenticated nav links
  don't prefetch, and sidebar badges / health are cached for a few seconds.

## Still needed before taking real money

- **Payment providers**: deposits are disabled until Paystack/Flutterwave (and a crypto provider) are integrated with
  signed, idempotent webhooks. Approved withdrawals are marked for payout; the actual bank/crypto transfer needs the
  provider integration.
- **Email** (verification, password reset, notifications) and **2FA** are not built yet.
- **Real KYC checks** need a verification partner (document + liveness). The current flow is the review workflow.
- **Legal text** in `src/lib/data/legal.ts` is a draft. Have it reviewed by a lawyer.
- Admin sections without a design show a placeholder page, gated by permission.
