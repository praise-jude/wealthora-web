import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { API_PLANS } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { engineBacktest, engineRecord } from "@/server/engine";

export const metadata: Metadata = {
  title: "Developer API and tips widget",
  description: `Add free AI football tips to your website with one line of code, or use the ${site.name} API for predictions and for selling airtime and bills.`,
  alternates: { canonical: `${site.url}/developers` },
};

const code = "block overflow-x-auto whitespace-pre rounded-lg bg-black p-4 text-xs leading-relaxed text-green-300";
const h2 = "m-0 text-xl font-extrabold";

export const dynamic = "force-dynamic";
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;

export default async function DevelopersPage() {
  const host = site.url;
  const [bt, live] = await Promise.all([engineBacktest().catch(() => null), engineRecord(90).catch(() => null)]);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[860px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Developers</h1>
          <p className="m-0 text-body">Free AI football tips for your website, a predictions API for apps and bots, and a bills API for businesses that sell airtime and utilities.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/developer" shape="lg">
              Get an API key
            </ButtonLink>
            <ButtonLink href="/partners" shape="lg" variant="outline">
              Games for operators
            </ButtonLink>
          </div>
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

        <div className="flex flex-col gap-3">
          <h2 className={h2}>1. Free tips widget</h2>
          <p className="m-0 text-sm text-body">Paste this where the tips should show. Free, no key needed; it updates by itself every day and links back to us.</p>
          <code className={code}>{`<script src="${host}/widget.js" data-theme="dark" data-tips="5" async></script>`}</code>
          <p className="m-0 text-xs text-muted">Options: data-theme=&quot;light&quot; for light pages, data-tips 3 to 10, data-height in pixels.</p>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>2. AI Tips API</h2>
          <p className="m-0 text-sm text-body">
            Plans: {API_PLANS.map((p) => `${p.name} ${formatMoney(p.price / 100)} per 30 days (${p.perDay.toLocaleString("en-US")} calls a day)`).join(" · ")}. Pay from your wallet in Dashboard →
            Developer API. Send your key in the <code>X-API-Key</code> header.
          </p>
          <code className={code}>{`curl -H "X-API-Key: wb_live_..." ${host}/api/v1/tips

GET /api/v1/tips[?day=YYYY-MM-DD]   today's tips: match, tip, chance (0-1), odds, expected goals, reason, result
GET /api/v1/matches                  football from yesterday to 3 days ahead, with live scores and results
GET /api/v1/predictions              every match in the next 48 hours: published chances, bookmakers' view, our model's view, prices, value pick
GET /api/v1/matches/{id}             one match: win/draw/loss chances, over 2.5, both teams to score, likely scores, engine breakdown
GET /api/v1/record                   tips record, the engine's live accuracy (vs bookmakers) and its backtest`}</code>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className={h2}>3. Bills API (approved businesses)</h2>
          <p className="m-0 text-sm text-body">
            Sell airtime, data, DStv/GOtv/StarTimes, electricity (AEDC, IKEDC, EKEDC and more) and WAEC/JAMB PINs from your Wealthora wallet. Request access in Dashboard → Developer API; every
            business is checked first and gets its own limits. A failed payment is refunded to your wallet at once.
          </p>
          <code className={code}>{`GET  /api/v1/bills/services                       service ids and your limits
GET  /api/v1/bills/variations?service=mtn-data     bundles / packages / PIN types with prices
POST /api/v1/bills/verify  {"service":"ikeja-electric","number":"4501234567","type":"prepaid"}
POST /api/v1/bills/pay     {"service":"mtn","target":"08031234567","amount":500}
POST /api/v1/bills/pay     {"service":"mtn-data","target":"08031234567","variation":"mtn-10mb-100"}
GET  /api/v1/bills/status/{ref}                     pending | delivered | refunded, with token or PIN`}</code>
        </div>

        <div className="flex flex-col gap-2 text-sm text-body">
          <h2 className={h2}>Answers and limits</h2>
          <p className="m-0">Every answer is JSON. Errors come with an HTTP status and {`{"error": "..."}`}: 401 bad key, 402 no plan, 403 no bills access, 429 daily limit reached (resets at midnight UTC).</p>
          <p className="m-0 text-xs text-muted">Predictions are statistical estimates, never guarantees; show them as such, with an 18+ notice, wherever you publish them.</p>
        </div>
      </div>
    </section>
  );
}
