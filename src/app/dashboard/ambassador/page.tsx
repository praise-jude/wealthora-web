import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AmbassadorKit } from "@/components/dashboard/AmbassadorKit";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { clockNow } from "@/lib/virtual";
import { ACTIVE_POINTS, ambassadorTable, MIN_PRIZE_POINTS, myAmbassador, VERIFIED_POINTS } from "@/server/ambassador";
import { get } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Ambassador" };
export const dynamic = "force-dynamic";

export default async function AmbassadorPage() {
  const user = await requireUser();
  if (await gameOff("ambassador")) redirect("/dashboard/referrals");
  const now = clockNow();
  const [cfg, me, table, row] = await Promise.all([getSettings(), myAmbassador(user.id, now), ambassadorTable(now), get<{ ambassador: boolean | null }>("users", user.id)]);
  const prizes = [cfg.ambassadorPrize1, cfg.ambassadorPrize2, cfg.ambassadorPrize3];
  const link = `${site.url}/sign-up?ref=${encodeURIComponent(user.referralCode)}`;
  const month = new Date(now + 3_600_000).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const tiles: [string, string][] = [
    ["Points this month", String(me.points)],
    ["Your place", me.rank ? `#${me.rank}` : row?.ambassador ? "–" : "Join to be ranked"],
    ["Friends verified this month", String(me.verifiedThisMonth)],
    ["Friends invited (all time)", `${me.invited} (${me.verifiedAll} verified)`],
  ];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Wealthora Ambassador</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Bring friends to Wealthora and climb the monthly table: <strong>{VERIFIED_POINTS} points</strong> for each friend who verifies their ID that month, and <strong>{ACTIVE_POINTS} points</strong> for each
          verified friend who uses the site on 3 or more days.
          {prizes.some((p) => p > 0)
            ? ` The top three each month win airtime: ${prizes.map((p, i) => (p > 0 ? `${["1st", "2nd", "3rd"][i]} ${formatMoney(p)}` : "")).filter(Boolean).join(", ")}.`
            : ""}
        </p>
      </div>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        {tiles.map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-xl font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Your marketing kit</CardTitle>
          <AmbassadorKit joined={Boolean(row?.ambassador)} link={link} code={user.referralCode} site={site.url} />
        </Card>
        <Card className="flex flex-col gap-3 self-start p-5">
          <CardTitle>Top ambassadors · {month}</CardTitle>
          {table.length === 0 ? (
            <p className="m-0 text-sm text-muted">No points yet this month. Be the first!</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {table.slice(0, 15).map((r, i) => (
                <li key={r.userId} className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm ${r.userId === user.id ? "bg-orange-tint" : "bg-field"}`}>
                  <span>
                    <strong>{i + 1}.</strong> {r.name}
                    {r.userId === user.id ? " (you)" : ""}
                  </span>
                  <strong className="tabular-nums">{r.points} pts</strong>
                </li>
              ))}
            </ol>
          )}
          <p className="m-0 text-xs text-muted">Prizes need at least {MIN_PRIZE_POINTS} points. Only friends who pass ID verification count, so fake accounts earn nothing.</p>
        </Card>
      </div>
    </>
  );
}
