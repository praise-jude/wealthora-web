import type { Metadata } from "next";
import { FaCircleCheck, FaListCheck } from "react-icons/fa6";
import { ClaimButton } from "@/components/dashboard/LoyaltyButtons";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { markVisit, missionsFor } from "@/server/missions";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Missions" };

export default async function MissionsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.missions)
    return (
      <>
        <h1 className="m-0 text-2xl font-extrabold">Missions</h1>
        <EmptyState icon={<FaListCheck />} title="No missions right now" body="Check back soon." />
      </>
    );
  await markVisit(user.id);
  const real = cfg.realBetting;
  const missions = await missionsFor(user.id, real ? "real" : "demo");

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Missions</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Finish a mission, then claim your reward{real ? ": a free bet to use on any bet at odds of 1.50 or more within 3 days" : " (play money while real betting is off)"}. Daily missions reset at midnight, weekly ones on Monday.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {missions.map((m) => (
          <li key={m.id}>
            <Card className="flex flex-wrap items-center gap-4 p-4">
              <span className={`grid size-10 flex-none place-items-center rounded-full ${m.done ? "bg-success-tint text-success" : "bg-field text-muted"}`} aria-hidden>
                {m.done ? <FaCircleCheck /> : <FaListCheck />}
              </span>
              <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                <span className="font-bold">
                  {m.title} <span className="text-xs font-normal text-muted">· {m.period === "day" ? "today" : "this week"}</span>
                </span>
                <span className="text-xs text-muted">{m.detail}</span>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-40 overflow-hidden rounded-full bg-field" role="progressbar" aria-valuenow={m.progress} aria-valuemin={0} aria-valuemax={m.goal} aria-label={`${m.title} progress`}>
                    <div className="h-full rounded-full bg-orange" style={{ width: `${(m.progress / m.goal) * 100}%` }} />
                  </div>
                  <span className="text-xs tabular-nums text-muted">
                    {m.progress}/{m.goal}
                  </span>
                </div>
              </div>
              <span className="text-sm font-extrabold text-orange">{formatMoney(m.reward / 100)}</span>
              {m.claimed ? <span className="text-xs font-semibold text-success">Claimed</span> : m.done ? <ClaimButton missionId={m.id} /> : null}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
