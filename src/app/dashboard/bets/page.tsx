import type { Metadata } from "next";
import Link from "next/link";
import { FaBolt, FaGift, FaPrint, FaTicket } from "react-icons/fa6";
import { BetActions } from "@/components/dashboard/BetActions";
import { ShareBet } from "@/components/dashboard/ShareBet";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatOdds, K } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { betBalance, cashOutQuotes, listBets } from "@/server/betting";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "My Bets" };

const badge: Record<string, [Tone, string]> = {
  open: ["info", "Open"],
  won: ["success", "Won"],
  lost: ["danger", "Lost"],
  void: ["neutral", "Cancelled"],
  cashed: ["success", "Cashed out"],
  edited: ["neutral", "Edited"],
};
const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

export default async function BetsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  const real = cfg.realBetting;
  const [bets, balance, offers] = await Promise.all([listBets(user.id, 50, real ? "real" : "demo"), betBalance(user.id, real ? "real" : "demo"), cfg.cashOut ? cashOutQuotes(user.id, cfg.cashOutMargin) : Promise.resolve({} as Record<string, number>)]);
  const open = bets.filter((b) => b.status === "open");

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold">My bets</h1>
        <ButtonLink href="/dashboard/sports" size="sm" shape="lg">
          Bet on sports
        </ButtonLink>
      </div>
      <Card className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 p-5 text-sm">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">{real ? "Wallet balance" : "Demo balance"}</span>
          <span className="text-lg font-extrabold tabular-nums">{money(balance)}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">Open bets</span>
          <span className="text-lg font-extrabold tabular-nums">{open.length}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">Staked on open bets</span>
          <span className="text-lg font-extrabold tabular-nums">{money(open.reduce((s, b) => s + b.stake, 0))}</span>
        </div>
      </Card>
      {bets.length === 0 ? (
        <EmptyState icon={<FaTicket />} title="No bets yet" body="Your bets and their results will show here." />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {bets.map((b) => {
            const [tone, text] = badge[b.status] ?? ["neutral", b.status];
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-bold">{b.legs.length > 1 ? `Accumulator · ${b.legs.length} picks` : "Single"}</span>
                      <span className="text-xs text-muted">
                        {b.ref} · {formatDateTime(b.createdAt)} ·{" "}
                        <Link prefetch={false} href={`/dashboard/receipt/${b.ref}`} className="inline-flex items-center gap-1 font-semibold">
                          <FaPrint aria-hidden /> Print receipt
                        </Link>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.freeBet && (
                        <StatusBadge tone="success">
                          <FaGift aria-hidden /> Free bet
                        </StatusBadge>
                      )}
                      {b.boostBps > 0 && (
                        <StatusBadge tone="info">
                          <FaBolt aria-hidden /> Boost
                        </StatusBadge>
                      )}
                      {b.mode === "demo" && <StatusBadge tone="neutral">Demo</StatusBadge>}
                      <StatusBadge tone={tone}>{text}</StatusBadge>
                    </div>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                    {b.legs.map((l, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0">
                          {l.label}
                          {l.live && <span className="ml-2 text-[10px] font-bold text-danger">LIVE</span>}
                          {l.status !== "open" && <span className="ml-2 text-xs text-muted">({l.status === "void" ? "cancelled" : l.status === "cashed" ? "cashed out" : l.status})</span>}
                        </span>
                        <span className="font-semibold tabular-nums">{formatOdds(l.odds)}</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="m-0 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
                    <div>
                      <dt className="text-xs text-muted">{b.freeBet ? "Free bet" : "Stake"}</dt>
                      <dd className="m-0 font-bold tabular-nums">{money(b.stake)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Total odds</dt>
                      <dd className="m-0 font-bold tabular-nums">{formatOdds(b.odds)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">{b.status === "open" ? (b.freeBet ? "Winnings if it wins" : "Pays if it wins") : b.status === "void" ? "Returned" : b.status === "cashed" ? "Cashed out for" : "Paid"}</dt>
                      <dd className="m-0 font-bold tabular-nums">{money(b.status === "open" ? b.potential : (b.payout ?? 0))}</dd>
                    </div>
                  </dl>
                  {b.status === "open" && (b.insured > 0 || b.cashedPart > 0) && (
                    <p className="m-0 text-xs text-muted">
                      {b.insured > 0 && `Insured: if only one pick loses you get ${money(b.insured)} back${b.mode === "real" ? " as a free bet" : ""}. `}
                      {b.cashedPart > 0 && `${money(b.cashedPart)} already cashed out; ${b.partBps / 100}% of the bet is still running.`}
                    </p>
                  )}
                  {b.status === "open" && <BetActions key={`${b.id}:${offers[b.id] ?? "none"}`} betId={b.id} offer={offers[b.id] ?? null} demo={b.mode === "demo"} editable={b.editable} autoCashout={b.autoCashout} />}
                  {b.status !== "void" && <ShareBet betId={b.id} won={b.status === "won" || b.status === "cashed"} />}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
