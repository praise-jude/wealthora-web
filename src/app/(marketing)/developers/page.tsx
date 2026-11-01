import type { Metadata } from "next";
import { ApiSamples } from "@/components/ApiSamples";
import { ButtonLink } from "@/components/ui/Button";
import { API_PRODUCTS, type ProductKey } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { engineBacktest, engineRecord } from "@/server/engine";
import { onSaleProducts } from "@/server/apiplatform";
import { getPartners } from "@/server/partners";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = {
  title: "Developer APIs: predictions, AI chat, NUBAN check, receipts, SMS and bills",
  description: `${site.name} APIs for Nigerian businesses: AI football tips and predictions, an AI chat assistant, NUBAN account checks, receipts and invoices, betting pictures, Nigeria data, SMS and airtime / bills, paid in naira from your wallet.`,
  alternates: { canonical: `${site.url}/developers` },
  // Its own link preview: without this, Facebook, WhatsApp and X show the home page's betting card.
  openGraph: {
    type: "website",
    siteName: site.name,
    title: "Wealthora APIs for Nigerian apps and businesses",
    description: "NUBAN checks, receipts and invoices, betting pictures, Nigeria data, SMS, OTP and AI tips. Pay in naira, with a free sandbox key to test first.",
    url: "/developers",
    images: [{ url: "/images/og-developers.png", width: 1200, height: 630, alt: "Wealthora APIs for Nigerian apps and businesses" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Wealthora APIs for Nigerian apps and businesses",
    description: "NUBAN checks, receipts and invoices, betting pictures, Nigeria data, SMS, OTP and AI tips. Pay in naira.",
    images: ["/images/og-developers.png"],
  },
};

const code = "block overflow-x-auto whitespace-pre rounded-lg bg-black p-4 text-xs leading-relaxed text-green-300";
const h2 = "m-0 text-xl font-extrabold";

export const dynamic = "force-dynamic";
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;

export default async function DevelopersPage() {
  const host = site.url;
  const [bt, live, cfg, partners] = await Promise.all([engineBacktest().catch(() => null), engineRecord(90).catch(() => null), getSettings(), getPartners()]);
  const onSale = await onSaleProducts(cfg.apiSales);
  const product = (k: ProductKey) => API_PRODUCTS.find((p) => p.key === k)!;
  const plans = (k: ProductKey) => (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-body">
      {onSale.has(k) ? <span className="rounded-full bg-success-tint px-2.5 py-0.5 text-xs font-bold text-success">On sale</span> : <span className="rounded-full bg-field px-2.5 py-0.5 text-xs font-bold text-muted">Coming soon</span>}
      {product(k).plans.map((p) => `${p.name} ${formatMoney(p.price / 100)} / 30 days (${p.perDay.toLocaleString("en-US")} ${k === "tgbot" ? (p.perDay === 1 ? "channel" : "channels") : k === "vtustore" ? "store" : "calls a day"})`).join(" · ")}
    </p>
  );
  const groups = [...new Set(partners.map((p) => p.category))];
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[860px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Developers</h1>
          <p className="m-0 text-body">
            APIs for Nigerian apps and businesses, paid in naira from your Wealthora wallet: AI football tips and predictions, football analytics, an AI chat assistant, NUBAN
            account checks, receipts and invoices, betting pictures, Nigeria data, SMS, and airtime and bills. One key works for every product you subscribe to.
          </p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/developer" shape="lg">
              Get an API key
            </ButtonLink>
            <ButtonLink href="/partners" shape="lg" variant="outline">
              Games for operators
            </ButtonLink>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>See what you get</h2>
          <ApiSamples />
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5">
          <h2 className={h2}>The prediction engine</h2>
          <p className="m-0 text-sm leading-relaxed text-body">
            Our own football model rates every team&apos;s attack and defence from recent results (weighted to recent form, with home advantage and a low-score correction),
            then blends that with the bookmakers&apos; prices with their margin removed. Where our model rates an outcome above its price, the API flags it as a value pick.
            Every prediction is stored before kick-off and graded after, so the record below is measured, not claimed.
          </p>
          {bt && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
              <div className="flex flex-col rounded-lg bg-field p-3">
                <span className="text-xs text-muted">Results called right (tested on {bt.matches.toLocaleString("en-US")} past matches)</span>
                <strong className="text-2xl">{pc(bt.hitRate)}</strong>
                <span className="text-xs text-muted">vs {pc(bt.baseHitRate)} from league averages</span>
              </div>
              <div className="flex flex-col rounded-lg bg-field p-3">
                <span className="text-xs text-muted">Log loss (lower is better)</span>
                <strong className="text-2xl">{bt.logLoss.toFixed(3)}</strong>
                <span className="text-xs text-muted">
                  vs {bt.baseLogLoss.toFixed(3)} from league averages ({pc((bt.baseLogLoss - bt.logLoss) / bt.baseLogLoss)} better)
                </span>
              </div>
              {live?.blend && live.blend.matches >= 30 && (
                <div className="flex flex-col rounded-lg bg-field p-3">
                  <span className="text-xs text-muted">
                    Live, last {live.days} days ({live.blend.matches} matches)
                  </span>
                  <strong className="text-2xl">{pc(live.blend.hitRate)}</strong>
                  <span className="text-xs text-muted">
                    log loss {live.blend.logLoss.toFixed(3)}
                    {live.market ? ` · bookmakers ${live.market.logLoss.toFixed(3)}` : ""}
                  </span>
                </div>
              )}
            </div>
          )}
          <p className="m-0 text-xs text-muted">
            Tested walk-forward: for each week, the model only knew matches played before it. Covers {bt ? bt.leagues.map((l) => l.name).join(", ") : "the top European leagues"}.
            Predictions, not guarantees: no model wins every time.
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-orange bg-orange-tint p-5">
          <h2 className={h2}>Try everything free: sandbox keys</h2>
          <p className="m-0 text-sm text-body">
            Create a free sandbox key (<code>wb_test_…</code>) in Dashboard → Developer API. It works on every API below with no plan and no approval: data endpoints answer with
            real data (50 calls a day each, AI Chat 10), and money endpoints are simulated, so bills payments and SMS answer as if done while nothing is charged, bought or sent.
            Sandbox answers carry <code>&quot;sandbox&quot;: true</code>. Switch to a live key (<code>wb_live_…</code>) when you go live.
          </p>
          <code className={code}>{`curl -H "X-API-Key: wb_test_..." ${host}/api/v1/markets/rates
curl -X POST -H "X-API-Key: wb_test_..." -H "Content-Type: application/json" \\
     -d '{"service":"mtn","target":"08031234567","amount":500}' ${host}/api/v1/bills/pay
→ {"status":"delivered","ref":"test...","sandbox":true}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>1. Free tips widget</h2>
          <p className="m-0 text-sm text-body">Paste this where the tips should show. Free, no key needed; it updates by itself every day and links back to us.</p>
          <code className={code}>{`<script src="${host}/widget.js" data-theme="dark" data-tips="5" async></script>`}</code>
          <p className="m-0 text-xs text-muted">Options: data-theme=&quot;light&quot; for light pages, data-tips 3 to 10, data-height in pixels.</p>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>2. AI Tips &amp; Predictions API</h2>
          {plans("tips")}
          <code className={code}>{`curl -H "X-API-Key: wb_live_..." ${host}/api/v1/tips

GET /api/v1/tips[?day=YYYY-MM-DD]   today's tips: match, tip, chance (0-1), odds, expected goals, reason, result
GET /api/v1/matches                  football from yesterday to 3 days ahead, with live scores and results
GET /api/v1/predictions              every match in the next 48 hours: published chances, bookmakers' view, our model's view, prices, value pick
GET /api/v1/matches/{id}             one match: win/draw/loss chances, over 2.5, both teams to score, likely scores, engine breakdown
GET /api/v1/record                   tips record, the engine's live accuracy (vs bookmakers) and its backtest
GET /api/v1/tips/corners             today's corner tips (over/under total corners) and their 30-day record
GET /api/v1/tips/first-half          today's first-half tips (half-time result, first-half goals) and their record
GET /api/v1/pro-record[?days=60]     the graded AI Tips Pro record: win rate, money result, every finished Pro tip`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>3. Football Analytics API</h2>
          <p className="m-0 text-sm text-body">{product("analytics").tagline}</p>
          {plans("analytics")}
          <code className={code}>{`GET /api/v1/analytics/leagues                               leagues rated, teams, matches fitted, average goals
GET /api/v1/analytics/teams?league=PL                       every team: attack, defence, strength, home advantage, form
GET /api/v1/analytics/match?league=PL&home=Arsenal&away=Chelsea
                                                            expected goals and chances in every market for any pairing`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>4. AI Chat API</h2>
          <p className="m-0 text-sm text-body">{product("ai").tagline} Tell it about your app in <code>context</code> and it answers your users in your voice.</p>
          {plans("ai")}
          <code className={code}>{`POST /api/v1/ai/chat
{"message": "What does odds of 2.50 mean?", "context": "You are the helper inside QuickBet Tips, a Telegram tips channel."}
→ {"reply": "Odds of 2.50 mean ..."}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>5. Markets &amp; Currency API</h2>
          <p className="m-0 text-sm text-body">{product("markets").tagline}</p>
          {plans("markets")}
          <code className={code}>{`GET /api/v1/markets/rates                              naira for 1 USD, GBP, EUR, CAD, AED, CNY, ZAR, GHS, XOF, INR
GET /api/v1/markets/convert?from=USD&to=NGN&amount=100 any of 160 currencies, or a top-20 coin (from=BTC&to=NGN)
GET /api/v1/markets/crypto                             top 20 coins in naira: price, 24h change, market cap
GET /api/v1/markets/gold                               gold per ounce and per gram, in naira and US dollars`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>6. Sports Data API</h2>
          <p className="m-0 text-sm text-body">{product("sports").tagline}</p>
          {plans("sports")}
          <p className="m-0 text-sm text-body">
            Football, basketball (NBA, EuroLeague), tennis (ATP and WTA tournaments on now), ice hockey (NHL), American football (NFL), MMA and boxing.
            Results settle automatically; tennis scores are in sets. Sandbox keys (wb_test_) return the same live data, 50 calls a day.
          </p>
          <code className={code}>{`GET /api/v1/sports/list                                       every sport and league on offer now, with match counts
GET /api/v1/sports/fixtures[?sport=Basketball&league=NBA&live=1]  matches on offer now, live first: live score and odds per market
GET /api/v1/sports/scores[?days=1&sport=Tennis]                 results and live scores from the last 0-3 days, fixtures 3 days ahead`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>7. Messaging API (SMS, approved businesses)</h2>
          <p className="m-0 text-sm text-body">
            Send order updates, login codes and receipts by SMS from your app, at ₦{cfg.apiSmsPrice} per 160-character page from your wallet. A message that can&apos;t be sent is refunded at once.
            Request access in Dashboard → Developer API; transactional messages only.
          </p>
          <code className={code}>{`POST /api/v1/messaging/sms  {"to": "2348031234567", "message": "Your order #1234 is on its way"}
→ {"status": "sent", "id": "...", "pages": 1, "cost": ${cfg.apiSmsPrice}, "currency": "NGN"}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>8. OTP verification API (approved businesses)</h2>
          <p className="m-0 text-sm text-body">
            Phone verification for your app: we send a one-time code by SMS (₦{cfg.apiSmsPrice} per code from your wallet, refunded if it can&apos;t be sent) and check what your customer types. Codes
            work once, for 1 to 30 minutes, with 5 tries. Uses your Messaging API approval. Sandbox keys always get the code 123456.
          </p>
          <code className={code}>{`POST /api/v1/otp/send    {"to": "2348031234567", "brand": "QuickPay", "length": 6, "ttlMinutes": 10}
→ {"status": "sent", "id": "otp...", "expiresAt": "..."}
POST /api/v1/otp/verify  {"id": "otp...", "code": "482913"}
→ {"valid": true}   or   {"valid": false, "reason": "wrong code" | "expired" | "too many tries"}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>9. Bet Maths API</h2>
          <p className="m-0 text-sm text-body">{product("betmath").tagline}</p>
          {plans("betmath")}
          <code className={code}>{`POST /api/v1/betmath/convert    {"odds": "6/4"}                       → 2.5, 3/2, +150, 40% implied
POST /api/v1/betmath/acca       {"odds": [1.5, 2.1, 1.8], "stake": 1000, "boostPct": 10}
POST /api/v1/betmath/margin     {"odds": [2.1, 3.4, 3.6]}             → overround, fair odds and chances
POST /api/v1/betmath/kelly      {"probability": 0.55, "odds": 2, "bankroll": 50000, "fraction": 0.5}
POST /api/v1/betmath/system     {"odds": [1.5, 2, 2.2, 1.8], "size": 2, "stakePerLine": 100, "winners": [1, 3, 4]}
POST /api/v1/betmath/arbitrage  {"odds": [2.1, 2.05], "totalStake": 10000}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>10. Tipster Telegram Bot</h2>
          <p className="m-0 text-sm text-body">
            {product("tgbot").tagline} Add our bot to your channel as an admin, get a connect code in Dashboard → Developer API and post it in the channel. Set the name the posts go out under
            and your own sign-off line (your VIP link, WhatsApp, anything).
          </p>
          {plans("tgbot")}
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>11. AI Match Previews API</h2>
          <p className="m-0 text-sm text-body">{product("previews").tagline}</p>
          {plans("previews")}
          <code className={code}>{`GET /api/v1/previews                                   next 2 days: short preview + chances, expected goals, likely scores
GET /api/v1/previews/{id}                              one match
GET /api/v1/previews/{id}?article=1&words=300          + a ready-to-publish article (150, 300, 450 or 600 words)`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>12. Phone Network Lookup API</h2>
          <p className="m-0 text-sm text-body">{product("lookup").tagline}</p>
          {plans("lookup")}
          <code className={code}>{`GET  /api/v1/lookup/network?phone=08031234567   → {"network": "MTN", "local": "08031234567", "international": "2348031234567", ...}
POST /api/v1/lookup/network {"phones": ["0803...", "0805..."]}   up to 100 numbers per call`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>13. VTU Store (white-label shop)</h2>
          <p className="m-0 text-sm text-body">
            {product("vtustore").tagline} Your customers pay you directly by bank transfer; you press &quot;Paid → Deliver&quot; in Dashboard → Reseller and it&apos;s sent from your wallet at
            your reseller price. You set your own markup (0–20%).
          </p>
          {plans("vtustore")}
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>14. Bills API (approved businesses)</h2>
          <p className="m-0 text-sm text-body">
            Sell airtime, data, DStv/GOtv/StarTimes and electricity (AEDC, IKEDC, EKEDC and more) from your Wealthora wallet. Request access in Dashboard → Developer API; every business is checked first and
            gets its own limits. A failed payment is refunded to your wallet at once.
          </p>
          <code className={code}>{`GET  /api/v1/bills/services                       service ids and your limits
GET  /api/v1/bills/variations?service=mtn-data     bundles / packages with prices
POST /api/v1/bills/verify  {"service":"ikeja-electric","number":"4501234567","type":"prepaid"}
POST /api/v1/bills/pay     {"service":"mtn","target":"08031234567","amount":500}
POST /api/v1/bills/pay     {"service":"mtn-data","target":"08031234567","variation":"..."}
GET  /api/v1/bills/status/{ref}                     pending | delivered | refunded, with token`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>15. Odds Feed API</h2>
          <p className="m-0 text-sm text-body">{product("odds").tagline}</p>
          <p className="m-0 text-sm text-body">
            You choose the margin (0 to 25%): each market&apos;s chances are worked out with no margin, then priced with yours. &quot;source&quot; says whether a price comes from our football model, our ratings or the
            bookmaker average. The prices are our estimates, not a guarantee: set your own stake and payout limits.
          </p>
          {plans("odds")}
          <code className={code}>{`GET /api/v1/odds/feed[?margin=6&sport=Basketball&league=NBA]          every match we offer, priced at your margin
GET /api/v1/odds/price?league=PL&home=Arsenal&away=Chelsea&margin=6     full football markets for any pairing (PL, PD, SA, BL1, FL1, ELC, DED, PPL)
GET /api/v1/odds/price?sport=basketball&league=NBA&home=...&away=...    winner odds from our ratings (basketball, ice hockey, american football, tennis)`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>16. Power Rankings API</h2>
          <p className="m-0 text-sm text-body">{product("rankings").tagline} Ratings start at 1500; a side is &quot;rated&quot; once it has 10+ results with us.</p>
          {plans("rankings")}
          <code className={code}>{`GET /api/v1/rankings[?sport=Basketball&group=NBA]                          ratings tables, best first
GET /api/v1/rankings/match?sport=Basketball&league=NBA&home=...&away=...    each side's win chance`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>17. Bet Slip Checker API</h2>
          <p className="m-0 text-sm text-body">{product("slipcheck").tagline} Picks: 1, X, 2, 1X, 12, X2, GG, NG, over2.5, under1.5, home, away, or market:outcome.</p>
          {plans("slipcheck")}
          <code className={code}>{`POST /api/v1/slips/check  {"picks": [{"home": "Arsenal", "away": "Chelsea", "date": "2026-10-18", "pick": "1"},
                                     {"fixture": "<our fixture id>", "pick": "over2.5"}]}
POST /api/v1/slips/check  {"code": "K7M2QX"}        a Wealthora booking code
→ {"status": "won" | "lost" | "pending" | "void" | "incomplete", "picks": [{"status": "won", "score": "2–1", ...}]}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>18. Prediction Contests (white-label)</h2>
          <p className="m-0 text-sm text-body">
            {product("contests").tagline} Players enter on your contest page with a name and phone number (no account needed), or through your own app with the entries endpoint. Free to enter; you give
            the prize. Sandbox contests work the same and are marked TEST.
          </p>
          {plans("contests")}
          <code className={code}>{`POST   /api/v1/contests  {"title": "Weekend Predict & Win", "brand": "Cool FM", "prize": "₦20,000 airtime", "matches": 10}
       → {"contest": {"id": "...", "url": "https://www.wealthorabet.com/c/...", ...}}   share the url
GET    /api/v1/contests                       your contests
GET    /api/v1/contests/{id}                  matches, results and the leaderboard (scored automatically)
POST   /api/v1/contests/{id}/entries  {"name": "Tunde", "phone": "08031234567", "picks": {"<fixture id>": "1", ...}}
DELETE /api/v1/contests/{id}                  end it early`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>19. NUBAN Check API</h2>
          <p className="m-0 text-sm text-body">
            {product("nuban").tagline} It uses the CBN formula, so it catches typing mistakes, but it can&apos;t show that an account exists or whose it is. Banks with a 3-digit CBN code only: fintech wallets such as OPay and PalmPay can&apos;t be checked this way.
          </p>
          {plans("nuban")}
          <code className={code}>{`GET  /api/v1/nuban/check?account=0000014579&bank=011   → {"valid": true, "bank": {"code": "011", "name": "First Bank of Nigeria"}, ...}
GET  /api/v1/nuban/check?account=0000014579            → {"possibleBanks": [...]}
POST /api/v1/nuban/check {"accounts": [{"account": "0000014579", "bank": "011"}, ...]}   up to 100 per call`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>20. Receipt Maker API</h2>
          <p className="m-0 text-sm text-body">{product("receipts").tagline} Up to 30 items. Amounts print as NGN; the PDF prints Latin letters only.</p>
          {plans("receipts")}
          <code className={code}>{`POST /api/v1/receipts/pdf   → the PDF file          POST /api/v1/receipts/png   → the picture
{"business": "Ada Foods", "kind": "invoice", "number": "INV-77", "date": "2026-11-01", "customer": "Tunde",
 "items": [{"name": "Jollof rice", "qty": 3, "price": 2500}], "discount": 500, "taxPct": 7.5,
 "address": "12 Marina, Lagos", "phone": "0803 000 0000", "payment": "Bank transfer", "note": "Thank you"}`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>21. Betting Picture Maker API</h2>
          <p className="m-0 text-sm text-body">{product("pictures").tagline} Up to 8 picks (4 on a card). Every picture carries an 18+ responsible betting line.</p>
          {plans("pictures")}
          <code className={code}>{`POST /api/v1/pictures   → the PNG file
{"brand": "Kings Tips", "title": "Sunday picks", "subtitle": "1 November", "accent": "#22c55e", "format": "status",
 "footer": "t.me/kingstips", "picks": [{"match": "Arsenal v Chelsea", "pick": "Over 1.5 goals", "odds": 1.3, "result": "won"}]}
"format": "status" (1080×1920) or "card" (1200×630)      "result": "won", "lost" or leave it out`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>22. Nigeria Data Pack API</h2>
          <p className="m-0 text-sm text-body">{product("ngdata").tagline}</p>
          {plans("ngdata")}
          <code className={code}>{`GET /api/v1/nigeria/states                 capital, zone and number of LGAs
GET /api/v1/nigeria/lgas?state=Lagos       a state's LGAs
GET /api/v1/nigeria/banks                  banks and CBN codes
GET /api/v1/nigeria/holidays?year=2027     fixed holidays and Easter (Eid dates are announced by the government, so they aren't listed)
GET /api/v1/nigeria/words?amount=1250.50   → "one thousand, two hundred and fifty naira, fifty kobo"`}</code>
        </div>

        {partners.length > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5">
            <h2 className={h2}>Payments and identity checks</h2>
            <p className="m-0 text-sm text-body">
              Taking payments and checking NIN / BVN are licensed services in Nigeria, so we connect you with licensed partners we work with. Sign up through these links:
            </p>
            {groups.map((g) => (
              <div key={g} className="flex flex-col gap-2">
                <strong className="text-sm">{g}</strong>
                <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
                  {partners.filter((p) => p.category === g).map((p) => (
                    <li key={p.name} className="flex flex-col gap-1 rounded-lg bg-field p-3 text-sm">
                      <a href={p.url} target="_blank" rel="noopener sponsored" className="font-bold">
                        {p.name} →
                      </a>
                      {p.blurb && <span className="text-xs text-muted">{p.blurb}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2 text-sm text-body">
          <h2 className={h2}>Answers and limits</h2>
          <p className="m-0">Every answer is JSON. Errors come with an HTTP status and {`{"error": "..."}`}: 401 bad key, 402 no plan for that product, 403 no bills / messaging access, 429 daily limit reached (resets at midnight UTC). Each product has its own daily allowance.</p>
          <p className="m-0 text-xs text-muted">Predictions are statistical estimates, never guarantees; show them as such, with an 18+ notice, wherever you publish them.</p>
        </div>
      </div>
    </section>
  );
}
