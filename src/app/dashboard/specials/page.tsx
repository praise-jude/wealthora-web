import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { SpecialsBoard } from "@/components/dashboard/SpecialsBoard";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { gameOff } from "@/server/gamecontrols";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { mySpecialBets, openSpecials } from "@/server/specials";

export const metadata: Metadata = { title: "Specials" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function SpecialsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  if (await gameOff("specials")) redirect("/dashboard/sports");
  if (!cfg.realBetting) redirect("/dashboard");
  const [specials, balance, bets, rg] = await Promise.all([openSpecials(), betBalance(user.id, "real"), mySpecialBets(user.id), getRg(user.id)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Specials</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Markets you won&apos;t find on the normal coupon: player specials, Super Eagles, Naija entertainment and more, priced by our traders. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <SpecialsBoard specials={specials} balance={balance} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My specials bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">Your specials bets will show here.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                <span className="flex min-w-0 flex-col">
                  <strong>
                    {b.label} @ {formatOdds(b.odds)}
                  </strong>
                  <span className="text-xs text-muted">
                    {b.title} · {b.ref} · {formatDateTime(b.createdAt)} · stake {money(b.stake)}
                  </span>
                </span>
                <StatusBadge tone={b.status === "won" ? "success" : b.status === "lost" ? "danger" : "neutral"}>
                  {b.status === "won" ? `Won ${money(b.payout ?? 0)}` : b.status === "lost" ? "Lost" : b.status === "void" ? "Refunded" : `To win ${money(b.potential)}`}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
