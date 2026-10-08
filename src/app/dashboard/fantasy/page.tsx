import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FantasyPicker } from "@/components/dashboard/FantasyPicker";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { cn } from "@/components/ui/cn";
import { requireUser } from "@/server/auth";
import { FANTASY_CUT_BPS, FANTASY_FEE, FANTASY_SPLIT, fantasyDay, fantasyFixtures, fantasyTable, myFantasy, settleFantasy } from "@/server/fantasy";
import { gameOff } from "@/server/gamecontrols";
import { getRg } from "@/server/rg";
import { getSettings } from "@/server/settings";
import { clockNow } from "@/lib/virtual";

export const metadata: Metadata = { title: "Naija Fantasy 5" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 0);

function Table({ title, t, me }: { title: string; t: Awaited<ReturnType<typeof fantasyTable>>; me: string }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardTitle>{title}</CardTitle>
      <span className="text-sm text-muted">
        {t.rows.length} {t.rows.length === 1 ? "entry" : "entries"} · prize pool {money(t.pool)}
        {t.rows.length > 0 && t.rows.length < 3 && t.status === "open" ? " · needs 3 entries or fees are refunded" : ""}
      </span>
      {t.rows.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {t.rows.slice(0, 20).map((r, i) => (
            <li key={r.userId} className={cn("flex flex-col gap-1 rounded-md px-3 py-2 text-sm", r.userId === me ? "bg-orange-tint" : "bg-field")}>
              <span className="flex justify-between gap-2">
                <strong>
                  {r.rank ?? i + 1}. {r.name}
                  {r.userId === me ? " (you)" : ""}
                </strong>
                <span className="font-extrabold tabular-nums">
                  {r.points} pts{r.payout ? ` · won ${money(r.payout)}` : ""}
                </span>
              </span>
              <span className="text-xs text-muted">{r.picks.map((p) => `${p.captain ? "©" : ""}${p.team}${p.pts === null ? "" : ` ${p.pts}`}`).join(" · ")}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export default async function FantasyPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  if (await gameOff("fantasy")) redirect("/dashboard");
  if (!cfg.realBetting) redirect("/dashboard");
  const now = clockNow();
  await settleFantasy(now).catch(() => 0);
  const day = fantasyDay(now);
  const yesterday = fantasyDay(now - 86_400_000);
  const [fixtures, mine, today, prev, rg] = await Promise.all([fantasyFixtures(now), myFantasy(user.id, day), fantasyTable(day), fantasyTable(yesterday), getRg(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Naija Fantasy 5</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Pick 5 teams playing today and a captain. Points for wins, goals and clean sheets. Entry {money(FANTASY_FEE)}; the top 3 share the pool ({FANTASY_SPLIT.join("/")}%) after a{" "}
          {FANTASY_CUT_BPS / 100}% fee. A new contest every day. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <FantasyPicker fixtures={fixtures} initial={mine} fee={money(FANTASY_FEE)} entered={!!mine} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Table title="Today's table" t={today} me={user.id} />
        <Table title="Yesterday" t={prev} me={user.id} />
      </div>
    </>
  );
}
