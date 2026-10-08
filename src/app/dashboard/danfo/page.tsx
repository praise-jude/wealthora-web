import type { Metadata } from "next";
import { FaBus } from "react-icons/fa6";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { RocketGame } from "@/components/dashboard/RocketGame";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { K } from "@/lib/betting";
import { formatX } from "@/lib/crash";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { danfo } from "@/server/crash";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Danfo Rush" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

export default async function DanfoPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("danfo")) redirect("/dashboard/games?closed=danfo");
  if (!cfg.realBetting || !cfg.virtualReal)
    return (
      <>
        <h1 className="m-0 text-2xl font-extrabold">Danfo Rush</h1>
        <EmptyState icon={<FaBus />} title="Danfo Rush is coming soon" body="Ride the danfo, watch the multiplier climb, and jump off before LASTMA stops it. Check back soon." />
      </>
    );
  const limits = betLimits(cfg);
  // The state call settles finished rounds first, so the bet list after it is up to date.
  const state = await danfo.crashState(user.id, limits);
  const [balance, bets, rg] = await Promise.all([betBalance(user.id, "real"), danfo.myCrashBets(user.id), getRg(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Danfo Rush</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Board the danfo before it moves, watch the multiplier climb as it speeds through Lagos, and jump off (cash out) before LASTMA stops it. Wait too long and you lose your stake. A new trip every few seconds; results come from the site&apos;s own random-number system. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <RocketGame game="danfo" initial={{ ...state, balance }} minStake={limits.minStake} maxStake={limits.maxStake} />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My Danfo Rush bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No Danfo Rush bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-field p-3 text-sm">
                <span className="text-xs text-muted">
                  {b.ref} · {formatDateTime(b.createdAt)} · stake {money(b.stake)}
                  {b.crash !== null && ` · flew away at ${formatX(b.crash)}`}
                </span>
                <StatusBadge tone={b.status === "won" ? "success" : b.status === "lost" ? "danger" : "info"}>
                  {b.status === "won" ? `Won ${money(b.payout ?? 0)} at ${formatX(b.cashout ?? 0)}` : b.status === "lost" ? "Lost" : "In play"}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
