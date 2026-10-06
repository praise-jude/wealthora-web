import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { formatOdds, K } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getMany } from "@/server/appwrite";
import { requireAdmin } from "@/server/auth";
import { biggestOpenBets, exposureByFixture } from "@/server/betting";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Risk" };

const money = (kobo: number) => formatMoney(kobo / K);

/** What the house stands to pay on open bets, by match and by pick, and the limits that cap it. */
export default async function AdminRiskPage({ searchParams }: PageProps<"/admin/risk">) {
  await requireAdmin("sportsbook.manage");
  const sp = await searchParams;
  const cfg = await getSettings();
  const mode = sp.money === "demo" || sp.money === "real" ? sp.money : cfg.realBetting ? "real" : "demo";
  const [rows, big] = await Promise.all([exposureByFixture(mode), biggestOpenBets(mode, 10)]);
  const users = await getMany<{ name: string }>("users", big.map((b) => b.userId));
  const staked = rows.reduce((s, r) => s + r.staked, 0);
  const worstTotal = rows.reduce((s, r) => s + r.worst, 0);
  const cap = cfg.maxPickLiability * K;

  return (
    <>
      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of money">
          {(["real", "demo"] as const).map((m) => (
            <Link
              key={m}
              prefetch={false}
              href={`/admin/risk?money=${m}`}
              aria-current={mode === m ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", mode === m ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {m === "real" ? "Real money" : "Demo money"}
            </Link>
          ))}
        </div>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          {mode === "demo" ? "Demo bets cost you nothing: this view is for practice. " : ""}
          &quot;Could pay&quot; is what you owe if that pick wins and every other pick on the same accumulators wins too, so it is the most a pick can cost, not a forecast.
          {!cfg.realBetting && mode === "real" ? " Real-money betting is switched off, so nothing is at risk yet." : ""}
        </p>
      </Card>

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        {[
          ["Matches with open bets", String(rows.length)],
          ["Staked on open bets", money(staked)],
          ["Worst case, all matches", money(worstTotal)],
          ["Cap per pick", cap > 0 ? money(cap) : "No cap"],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>Limits in force</CardTitle>
        <p className="m-0 text-sm text-body">
          Stake {formatMoney(cfg.minStake)} to {formatMoney(cfg.maxStake)} per bet. One bet pays at most {formatMoney(cfg.maxPayout)}.{" "}
          {cfg.maxPickLiability > 0 ? `New real-money bets on a pick are refused once its open bets could pay ${formatMoney(cfg.maxPickLiability)}.` : "There is no cap on what one pick can cost you."} Cash out is {cfg.cashOut ? `on (margin ${cfg.cashOutMargin}%)` : "off"}; accumulator boost is{" "}
          {cfg.accaBoost ? "on" : "off"}.
        </p>
        <p className="m-0 text-xs text-muted">
          Change these in <Link href="/admin/settings">Settings → Betting limits</Link>. To stop taking bets on one match, use Stop betting under <Link href="/admin/sportsbook">Sportsbook</Link>.
        </p>
      </Card>

      <Card className="flex flex-col p-5">
        <CardTitle className="mb-2">Exposure by match</CardTitle>
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No open {mode === "real" ? "real-money" : "demo"} bets.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((r) => (
              <li key={r.fixtureId} className="flex flex-col gap-2.5 border-t border-line-soft py-4 first:border-t-0">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                    <span className="text-sm font-bold">{r.name}</span>
                    <span className="text-xs text-muted">
                      {r.league} · {formatDateTime(r.startsAt)}
                    </span>
                  </div>
                  <span className="text-xs text-muted">
                    {r.bets} pick{r.bets === 1 ? "" : "s"} · staked {money(r.staked)}
                  </span>
                  {r.live && <StatusBadge tone="danger">Kicked off</StatusBadge>}
                  {cap > 0 && r.worst >= cap * 0.8 && <StatusBadge tone="warning">{r.worst >= cap ? "At the cap" : "Near the cap"}</StatusBadge>}
                  <span className="text-sm font-extrabold tabular-nums">up to {money(r.worst)}</span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                  {r.picks.map((p) => (
                    <li key={p.label} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-field px-3 py-1.5">
                      <span className="min-w-0 flex-1 basis-40 font-semibold">{p.label}</span>
                      <span className="text-xs text-muted">
                        {p.bets} bet{p.bets === 1 ? "" : "s"} · singles pay {money(p.singles)}
                      </span>
                      <span className="font-bold tabular-nums">could pay {money(p.potential)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col p-5">
        <CardTitle className="mb-2">Largest open bets</CardTitle>
        {big.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">Nothing open.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {big.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                <Link prefetch={false} href={`/admin/users/${b.userId}`} className="min-w-0 flex-1 basis-52 truncate font-semibold">
                  {users.get(b.userId)?.name ?? "Unknown"}
                  <span className="block truncate font-mono text-xs font-normal text-muted">
                    {b.ref} · {formatDateTime(b.createdAt)}
                  </span>
                </Link>
                <span className="text-xs text-muted">
                  {b.legs} pick{b.legs === 1 ? "" : "s"} · stake {money(b.stake)} · odds {b.stake > 0 ? formatOdds(Math.round((b.potential * 100) / b.stake)) : "–"}
                </span>
                <span className="font-extrabold tabular-nums">pays {money(b.potential)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
