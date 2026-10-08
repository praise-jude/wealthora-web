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
import { getLang } from "@/server/lang";
import { fill, memberDict } from "@/lib/i18n/member";

export const metadata: Metadata = { title: "My Bets" };

const tones: Record<string, Tone> = { open: "info", won: "success", lost: "danger", void: "neutral", cashed: "success", edited: "neutral" };
const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

export default async function BetsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  const real = cfg.realBetting;
  const [bets, balance, offers] = await Promise.all([listBets(user.id, 50, real ? "real" : "demo"), betBalance(user.id, real ? "real" : "demo"), cfg.cashOut ? cashOutQuotes(user.id, cfg.cashOutMargin) : Promise.resolve({} as Record<string, number>)]);
  const open = bets.filter((b) => b.status === "open");
  const m = memberDict(await getLang());
  const t = m.bets;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold">{t.title}</h1>
        <ButtonLink href="/dashboard/sports" size="sm" shape="lg">
          {m.home.betSports}
        </ButtonLink>
      </div>
      <Card className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 p-5 text-sm">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">{real ? t.wallet : "Demo balance"}</span>
          <span className="text-lg font-extrabold tabular-nums">{money(balance)}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">{t.open}</span>
          <span className="text-lg font-extrabold tabular-nums">{open.length}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted">{t.staked}</span>
          <span className="text-lg font-extrabold tabular-nums">{money(open.reduce((s, b) => s + b.stake, 0))}</span>
        </div>
      </Card>
      {bets.length === 0 ? (
        <EmptyState icon={<FaTicket />} title={t.none} body={t.noneBody} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {bets.map((b) => {
            const tone = tones[b.status] ?? "neutral", text = t.status[b.status] ?? b.status;
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-bold">{b.kind ? `${b.kind} · ${b.legs.length} picks` : b.legs.length > 1 ? fill(m.bet.acca, { n: b.legs.length }) : m.bet.single}</span>
                      <span className="text-xs text-muted">
                        {b.ref} · {formatDateTime(b.createdAt)} ·{" "}
                        <Link prefetch={false} href={`/dashboard/receipt/${b.ref}`} className="inline-flex items-center gap-1 font-semibold">
                          <FaPrint aria-hidden /> {t.print}
                        </Link>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.freeBet && (
                        <StatusBadge tone="success">
                          <FaGift aria-hidden /> {m.bet.freeBet}
                        </StatusBadge>
                      )}
                      {b.boostBps > 0 && (
                        <StatusBadge tone="info">
                          <FaBolt aria-hidden /> {t.boost}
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
                          {l.status !== "open" && <span className="ml-2 text-xs text-muted">({(t.status[l.status] ?? l.status).toLowerCase()})</span>}
                        </span>
                        <span className="font-semibold tabular-nums">{formatOdds(l.odds)}</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="m-0 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
                    <div>
                      <dt className="text-xs text-muted">{b.freeBet ? m.bet.freeBet : m.bet.stake}</dt>
                      <dd className="m-0 font-bold tabular-nums">{money(b.stake)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">{m.bet.totalOdds}</dt>
                      <dd className="m-0 font-bold tabular-nums">{formatOdds(b.odds)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">{b.status === "open" ? (b.freeBet ? m.bet.winningsIf : m.bet.paysIf) : b.status === "void" ? t.returned : b.status === "cashed" ? t.cashedFor : t.paid}</dt>
                      <dd className="m-0 font-bold tabular-nums">{money(b.status === "open" ? b.potential : (b.payout ?? 0))}</dd>
                    </div>
                  </dl>
                  {b.status === "open" && (b.insured > 0 || b.cashedPart > 0) && (
                    <p className="m-0 text-xs text-muted">
                      {b.insured > 0 && `${fill(t.insured, { amount: money(b.insured) })} `}
                      {b.cashedPart > 0 && fill(t.cashedPart, { amount: money(b.cashedPart), pct: b.partBps / 100 })}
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
