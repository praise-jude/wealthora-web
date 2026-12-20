<p align="center"><img src="design/brand/wealthora-bet-logo.png" alt="Wealthora Bet — Bet smart, win royally" width="260"></p>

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

### Demo accounts (local development only)

`npm run db:seed` creates these on your own database, with the password from `SEED_*_PASSWORD` (or the local default printed by the script).
The seed and reset scripts refuse to run against a live database, and `@wealthora.test` accounts can never sign in on the live site.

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
| `npm run check:ratings` | Check the prediction model's maths (markets, calibration, backtest) with no database |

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

- **Fixtures and odds**: admins add fixtures in **Admin → Sportsbook** with decimal odds. Betting closes by itself at kick-off.
  `npm run db:seed-fixtures` loads made-up demo fixtures.
- **Sports and markets** (`src/lib/betting.ts`): the score is goals in football, points in basketball and sets in tennis, so one set of rules
  settles every sport.
  - Football: match result (required), double chance, draw no bet, totals at any .5 line (1.5 / 2.5 / 3.5 to start), both teams to score,
    handicap (whole lines are three-way), first-half result and correct score.
  - Basketball: winner, handicap and total points (.5 lines). Tennis: winner, sets handicap, total sets and set betting.
  - Market keys carry their line in tenths (`ou25` = 2.5, `hc-15` = home −1.5). Draw no bet and winner markets return the stake on a draw.
    Correct score can be priced for just some scores. First-half markets need the half-time score when the result is entered.
  - **Fill double chance and draw no bet** works those prices out from the match result odds (5% margin). **Change odds** can add markets
    to a fixture later. Members see three headline markets per match and the rest under **More markets**.
- **Bets**: singles and accumulators (up to 10 picks, one per fixture). Odds are locked when the bet is confirmed. Stake and payout limits
  are set in **Admin → Settings → Betting limits** (they start at ₦100–₦5,000 a stake and ₦1,000,000 a bet).
- **Settlement**: an admin enters the final score (twice) after kick-off; winning bets are paid at once. A fixture can be cancelled instead,
  which voids its picks (singles refunded, accumulators continue). Payouts use a fixed ledger row id, so a bet can never be paid twice,
  and "Finish settling" safely resumes a settlement that was interrupted.
- **Demo or real money**: **Admin → Settings → Real-money betting** is OFF by default, so members bet with play money (`play_entries`).
  Switched on, stakes come from the Funding wallet and winnings go back to it (`ledger_entries` kinds `bet_stake`, `bet_win`, `bet_refund`).
  It refuses to switch on while demo fixtures are open and requires confirming you hold a betting licence.
- **On Vercel**, every deploy first runs `scripts/predeploy.ts`: it creates missing tables/columns and loads demo fixtures if there are none.
- The engine is `src/server/betting.ts`. The old property tables (`properties`, `investments`, …) are still defined in the schema so no
  data is dropped, but no screen uses them. `npm run db:seed` still loads the old demo data into them.

## Betting features

- **Live (in-play) betting**: off by default. In **Admin → Sportsbook** press *Allow live betting* on a fixture and bets are taken during the
  match, for up to 150 minutes after kick-off. There is no odds feed: an admin must watch the match. *Live score* records a goal and pauses
  betting on that fixture at once; change the odds, then *Resume betting*. Every live bet waits 5 seconds and is re-checked, so a bet placed just
  before a goal is refused. Never switch live betting on for a match nobody is watching.
- **Cash out**: members can settle an open bet early for the amount offered on **My Bets** (fair value from the current odds, less the cash-out
  margin). Only while betting on every remaining match is open. A cash-out uses the same fixed payout id as a win, so a bet is paid once.
- **Accumulator boost**: 5 picks +5%, 6 +8%, 7 +10%, 8 +15%, 9 +20%, 10 +25% on winnings; only picks at 1.20 or more count.
- **Booking codes**: a 6-character code that saves a slip's picks. Anyone can load it (`/dashboard/sports?code=XXXXXX`). No odds are locked.
- **Free bets**: give one from **Admin → Rewards**, or set a welcome free bet in Settings → Promotions (given once, after the first qualifying
  deposit). Winnings are paid, the stake is not; each has minimum total odds and an expiry; no cash out.
- **Leaderboard**: members furthest ahead on bets settled in the last 7 days (first name and initial only).
- **Risk** (Admin → Risk): what open bets could cost you by match and by pick, the largest open bets, and the limits in force. Set
  *Most you accept to owe on one pick* in Settings to refuse new real-money bets on an outcome once it reaches that amount.
- **Agents** (Admin → Agents): a member can be made an agent with a commission rate. They earn that share of net revenue (real stakes less
  payouts, on bets settled in the month) from their customers, and optionally a small percentage of the stakes on bets they place at their own
  counter (bets at total odds of 1.50 or more only; keep the rate below your margin). Pay each closed month once from the same page.
- **Agent area** (`/agent`, agents only, `src/server/shop.ts`): a separate address with its own header. An agent's Funding wallet is their
  float. They can **register a customer** (temporary password shown once, no welcome bonus), **fund a customer** from their balance when the
  customer pays cash (ledger kinds `agent_fund` / `agent_deposit`), **pay cash** when a customer shows a one-time code made in their own Wallet
  (the amount is held when the code is made: `agent_cash_hold` / `agent_cash_in`; an agent can never pull money without the code), place bets
  from their own balance for walk-ins and print a **ticket**, and see **daily sales**. Agents can only fund and pay their own customers.
  Limits are in Admin → Settings → Agents. Members who aren't agents can apply from Dashboard → Agent Portal.

## Growth features

- **Installable app** (`src/app/manifest.ts`, `public/sw.js`, `src/components/InstallApp.tsx`): "Install the app" on the home page and
  dashboard (one tap on Android/desktop Chrome, Share → Add to Home Screen steps on iPhone). The service worker caches only a small
  offline page.
- **Share a bet** (`src/server/shares.ts`, `/share/<id>`): Share on My Bets makes a public link whose preview is a picture of the ticket,
  with a booking code while the picks are open and a Join button carrying the sharer's referral code. Amounts only if the member ticks it.
- **Featured picks** (`src/server/tips.ts`): Admin → Sportsbook → Featured picks takes the booking code of a slip and a title; it shows on
  the home and Sports pages until a match in it kicks off.
- **Predict & Win** (`src/server/predict.ts`): Admin → Predict & Win starts a free round of 5–15 football matches; members pick 1/X/2 until
  the first kick-off; one point per correct result; Pay prize splits an optional amount between the top scorers' Reward wallets, once.
- **Profit and loss** (Admin → Reports): real-money stakes, payouts, what was kept, rewards, agent commission, deposits and withdrawals
  for 7/30/90 days or a year, a daily chart and a CSV.
- **Agent leaderboard** (`agentLeaderboard` in `src/server/agents.ts`): agents ranked monthly by sales then new customers, on the agent
  page and Admin → Agents.
- **Deposit bonus campaigns** (Admin → Rewards): a % of a first deposit or every deposit, given as a free bet right after the deposit is
  credited; minimum odds and expiry are the wagering rules; capped per member and never twice for one deposit.
- **Automatic ID checks** (`src/server/idcheck.ts`): with `DOJAH_APP_ID` and `DOJAH_SECRET_KEY`, NIN/BVN submissions that match the
  account name AND date of birth are approved at once; anything else goes to the KYC queue with the reason.
- **Virtual Football** (`src/lib/virtual.ts`, `src/server/virtual.ts`, `/dashboard/virtual`): 8 simulated matches between made-up teams
  every 3 minutes (1X2 and goals 2.5), 45-second live playback, settled automatically. Odds and results share one scoring model with an
  8% margin (simulated return to player 92%). Results come from a server-only secret (`VIRTUAL_SECRET`, or one made and kept in the
  settings table) and are never revealed before kick-off. Play money unless BOTH Real-money betting and Real-money virtual games are on
  in Admin → Settings. The random-number system is not lab-certified; regulators usually require that for real-money virtual games.
  Virtual stakes count towards members' daily stake and weekly loss limits and appear in the profit report.
- **Languages** (`src/lib/i18n`): the public pages in English, Pidgin, Yoruba, Hausa and Igbo, chosen in the header. Non-English text was
  machine-drafted; have fluent speakers check it.

## The prediction engine (AI predictions)

`src/lib/ratings.ts` (the maths), `src/server/engine.ts` (history, recording and grading), `src/server/preview.ts` (the write-up).

- **The model**: each team has an attack and a defence rating, fitted by Maher's iterative method on 4 seasons of results, time-weighted
  (240-day half-life) and shrunk towards a starting value so a team with few games isn't over-read. Scores then follow two Poisson
  distributions with the Dixon-Coles correction, and every market's chance comes from that one score grid.
- **Team-specific terms** (on top of the long-run ratings): each team's **own home advantage** (how much better it is at home than away,
  normalised so the league's scoring rates stay the league's), **recent form** over its last 6 games against what the rating expected, and
  **fixture congestion** (a side on fewer than 6 days' rest loses a little sharpness). Form and home advantage are clamped so a hot streak
  or a small sample can never outweigh the long run.
- **An xG twin** (`src/server/xgfeed.ts`, `src/server/xgmodel.ts`): a second, independent set of team ratings fitted on **expected goals**
  instead of scores. A scoreline is mostly noise — a 3-0 win built on a 0.4 xG fluke looks the same as a dominant 2-1 — while xG measures the
  chances a team actually made, so an xG rating is steadier and less fooled by a lucky finish. xG comes free from understat (no key, the big
  five leagues plus the RFPL), one call per league-season, paced and matched to our stored matches by name and date; any failure simply leaves
  those matches in the goals-only model. **The xG model is evidence-gated like everything else**: `measureXgEdge` refits both models weekly on
  strictly earlier matches and gives xG a share of our own forecast (25%) only where it is clearly better on 100+ matches where the two disagree.
  Until then it is 0%, and the engine behaves exactly as before.
- **Closing-line value** (`engineClv`, `trackClosingOdds`): every pick records the price it was taken at and the price just before kick-off.
  Beating the closing line is the industry's standard test of a real edge, and it works on a far smaller sample than profit does — a hit rate
  over a few hundred bets is mostly luck, whereas consistently picking outcomes the market later shortens is evidence of information the market
  didn't have. Read it with the return on the same picks: positive CLV with a poor return is variance, negative CLV is the opposite of an edge.
- **Blending with the market**: the bookmakers' prices are turned into expected goals with the margin removed by Shin's method, and blended
  log-linearly with the model's. **The model's share and whether value picks are published are decided by the evidence** (`tuneEngine`): tested
  on 3,353 matches with real odds, the results-only model was less accurate than the bookmakers and its value picks lost money in every league,
  so both start at zero / off. Each week the tuner re-checks on the live record and only gives the model weight, or switches value picks on, when
  it has earned it. An admin can override either in Admin → Developer API.
- **Every market from one grid**: `fullMarkets` gives the result, double chance, draw no bet, both teams to score, the 1.5 / 2.5 / 3.5 goals
  lines, each side's team total, clean sheets, win to nil and the likeliest correct scores — all consistent with each other because they come
  from the same score grid, not separate guesses.
- **Confidence, honestly**: `teamConfidence` says how much history a rating rests on, shown as a *Good data / Some data / Thin data* badge on
  match pages, so a promoted side with a handful of games is never presented as a firm call.
- **Written previews** (`src/server/preview.ts`): a short read on each match built only from the model's own numbers, with no AI call, so it
  works even with the AI switched off. It always names each chance and ends "a prediction, not a promise"; it never claims form, injuries or news.
- **My predictions** (`src/server/picks.ts`, `/dashboard/predictions`): a signed-in member saves the outcomes they agree with on a match page —
  free, no money, no bet — until kick-off, and they are settled from the final score into a personal record with a current and best run. Misses
  are shown as plainly as hits.
- **Per-market accuracy and calibration** (Admin → Developer API): every market is graded on its own (hit rate, log loss, Brier), so a good result
  average cannot hide a weak goals market. `calibrate` buckets the forecasts by probability and compares them with how often the outcome really
  happened, reporting the **worst** band, so an over-confident model cannot hide inside a good average. The card also shows accuracy per league and
  **where our model disagrees with the bookmakers** — the only matches where the model's share of the blend can move a published chance.
- **API** (`GET /api/v1/predictions`): `markets=1` adds the wider set, `minEdge=0.05` returns only matches with a value candidate of at least that
  edge, and `league=` filters by league name.
- `npm run check:ratings` runs the maths checks with no database: fitting, clamps, every market's consistency, calibration behaviour, the
  walk-forward backtest and the preview text (including that it never promises a result).

## Sports data feed (automatic fixtures, odds and results)

`src/server/feed.ts`. Off until `SPORTS_FEED_KEY` (an API-Football key from api-football.com; the free plan allows 100 calls a day) is set.
Settings are in **Admin → Sportsbook → Sports data feed**: leagues, days ahead, bookmaker, an optional cut on imported odds, a daily
call limit, and switches for import, auto-settle and live scores.

- **Import**: every 6 hours the next days' football fixtures in the chosen leagues go into `feed_queue`. A fixture opens for betting only
  once the bookmaker publishes match-result odds; double chance and draw no bet are worked out when the bookmaker has none. Imported
  fixtures carry `ext_id = "apif:<id>"` (unique), so nothing is imported twice. Open fixtures get fresh odds every 6 hours.
- **Results**: once an imported match is over (FT, AET, PEN) it is settled and paid on the 90-minute score, with the half-time score for
  first-half bets. Postponed, cancelled or abandoned matches are cancelled and stakes returned. Auto-settle can be switched off.
- **Live**: for imported matches with live betting on, a new score from the feed is recorded exactly as if an admin entered it, which pauses
  betting until the odds are updated. This checks every minute, so it needs a paid plan. Live odds are still set by hand.
- **When it runs**: pages already poll `/api/pulse`, which starts a sync in the background when one is due (every 10 minutes, every minute
  while an imported live match is on). `/api/cron/feed` runs one for a scheduler that sends `Authorization: Bearer $CRON_SECRET`
  (Vercel Cron does this daily, see `vercel.json`; cron-job.org can call it every 5 minutes). Admins also have **Sync now**.
  Only one sync runs at a time, and every API call counts against the daily limit.
- Basketball and tennis are still added by hand. API-Sports has separate APIs for them that work with the same key, if you want them later.

Same-match "bet builder" combinations are **not** offered: pricing two outcomes of the same match together needs correlated odds from a
data provider, and getting it wrong loses money. The engine keeps the one-pick-per-match rule.

## Safer gambling, age checks and fraud

- **Safer Gambling** (member dashboard): deposit limits (day/week/month), a daily stake limit and a weekly loss limit; time-outs (24 hours,
  7 or 30 days) and self-exclusion (6 months, 1 or 5 years). Lower limits apply at once; raising or removing one waits 24 hours. A break
  blocks betting and deposits (not withdrawals or cash-out) and nobody, including admins, can shorten it. `src/server/rg.ts`.
- **Age and identity**: KYC asks for date of birth (under 18 is refused) and an ID number. With `SECRETS_KEY` set, a keyed fingerprint of the
  ID refuses the same ID on a second account and raises a fraud alert. Real-time BVN/NIN lookup is **not** connected: it needs an account with
  a verification provider (for example Dojah, Smile ID or Prembly), so a KYC admin still approves each submission.
- **Fraud checks** (Admin → Fraud → Run checks): shared sign-in addresses, self-referral, very high win rates, winning live bets, and money
  deposited then withdrawn with little betting. They are signals for a person to review.

## Two-step login and alerts

- **Two-step login** (authenticator app, RFC 6238): members turn it on in Settings. Sign-in then needs the 6-digit code, and so does every
  withdrawal request. Eight one-time recovery codes are shown at set-up. An admin can reset it for a member (with a reason, audited).
  **Admin → Settings → Admin security** can require it for every admin. Set `SECRETS_KEY` so the secrets are stored encrypted.
- **Alerts**: every notification is also sent as a **push** alert to browsers the member switched on in Settings (no third-party service; the
  site's push keys are created on first use), by **email** if they ticked it and SMTP is set, and by **SMS** if they ticked it and Termii is
  set (`TERMII_*`). Termii's `whatsapp` channel can be used instead of SMS once you have a WhatsApp sender approved with them.
- **Live chat and help centre**: the chat bubble on every dashboard page opens a conversation that the team answers from Admin → Support
  (both sides refresh every few seconds). `/help` is a public, searchable help centre (`src/lib/data/help.ts`).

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
