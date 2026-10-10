import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { Stars } from "@/components/Reviews";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { gameName } from "@/lib/gamecontrols";
import { ttl } from "@/server/appwrite";
import { bigWins } from "@/server/extras";
import { approvedReviews, proofNumbers } from "@/server/proof";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Our record: tips, payouts and reviews",
  description: `Real numbers from ${site.name}: the AI Tips win record month by month, how fast withdrawals are paid, recent big wins and reviews from members.`,
  alternates: { canonical: `${site.url}/proof` },
};

const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const GAME: Record<string, string> = { sports: "Sports", virtual: "Virtual Football", jackpot: "Jackpot", greyhounds: "Virtual Greyhounds", horses: "Virtual Horse Racing", specials: "Specials" };
const minutes = (m: number) => (m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`);

export default async function ProofPage() {
  const [p, wins, reviews] = await Promise.all([ttl("proof", 5 * 60_000, () => proofNumbers()), bigWins(8, 10_000_00).catch(() => []), approvedReviews(12)]);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[900px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Our record, in the open</h1>
          <p className="m-0 max-w-2xl text-body">Numbers straight from our records, updated every few minutes: wins and losses included.</p>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="m-0 text-xl font-extrabold">AI Tips, month by month</h2>
          {p.tipsByMonth.length === 0 ? (
            <p className="m-0 text-sm text-muted">The record starts with the first graded tips.</p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line bg-card">
              <table className="w-full text-sm">
                <thead className="bg-field text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold">Month</th>
                    <th className="px-4 py-2 text-right font-semibold">Won</th>
                    <th className="px-4 py-2 text-right font-semibold">Lost</th>
                    <th className="px-4 py-2 text-right font-semibold">Hit rate</th>
                  </tr>
                </thead>
                <tbody>
                  {p.tipsByMonth.map((m) => (
                    <tr key={m.month} className="border-t border-line">
                      <td className="px-4 py-2">{monthName(m.month)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-success">{m.won}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-danger">{m.lost}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums">{m.won + m.lost ? `${Math.round((m.won / (m.won + m.lost)) * 100)}%` : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-card p-5">
            <span className="text-xs text-muted">Withdrawals paid, last 30 days</span>
            <span className="text-3xl font-extrabold tabular-nums">{p.payouts.paid}</span>
            <span className="text-sm text-body">{p.payouts.medianMinutes !== null ? `Typical time from request to paid: ${minutes(p.payouts.medianMinutes)}` : "Times show once withdrawals are paid."}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-card p-5">
            <span className="text-xs text-muted">Member reviews</span>
            <span className="text-3xl font-extrabold tabular-nums">{p.reviews.average !== null ? `${p.reviews.average} / 5` : "–"}</span>
            <span className="text-sm text-body">{p.reviews.count ? `From ${p.reviews.count} approved review${p.reviews.count === 1 ? "" : "s"}` : "Reviews show here once members leave them."}</span>
          </div>
        </div>

        {wins.length > 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">Recent big wins</h2>
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
              {wins.map((w, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-4 py-3 text-sm">
                  <span>
                    <strong>{w.name}</strong> · {GAME[w.game] ?? gameName(w.game)}
                  </span>
                  <strong className="text-success">{formatMoney(w.amount / 100)}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}

        {reviews.length > 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">What members say</h2>
            <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
              {reviews.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
                  <Stars n={r.rating} />
                  <p className="m-0 text-sm leading-relaxed text-body">&ldquo;{r.text}&rdquo;</p>
                  <span className="text-xs text-muted">
                    {r.name}
                    {r.city ? `, ${r.city}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/tips" shape="lg">
            Today&apos;s AI Tips
          </ButtonLink>
          <ButtonLink href="/sign-up" shape="lg" variant="outline">
            Create free account
          </ButtonLink>
        </div>
        <p className="m-0 text-xs text-muted">Reviews are from real members and shown only after a check; we never write or edit them. Names are shortened for privacy. 18+.</p>
      </div>
    </section>
  );
}
