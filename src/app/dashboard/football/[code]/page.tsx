import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Crest } from "@/components/football/Crest";
import { ProLock } from "@/components/football/ProLock";
import { requireUser } from "@/server/auth";
import { competition, leagueTable, roundMatches, scoresPro, topScorers } from "@/server/scores";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/dashboard/football/[code]">): Promise<Metadata> {
  const c = competition((await params).code);
  return { title: c ? `${c.name} table` : "League not found" };
}

const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "2-digit", minute: "2-digit" });
// Form comes as "W,D,L,W,W": coloured blocks, newest last.
const FORM: Record<string, string> = { W: "bg-success", D: "bg-muted", L: "bg-danger" };

export default async function LeaguePage({ params }: PageProps<"/dashboard/football/[code]">) {
  const user = await requireUser();
  // Live Scores Pro (comes with AI Tips Pro): today's scores stay free, this page doesn't.
  if (!(await scoresPro(user)))
    return (
      <div className="flex max-w-[720px] flex-col gap-4">
        <Link href="/dashboard/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>
        <ProLock what="League tables and top scorers" />
      </div>
    );
  const c = competition((await params).code);
  if (!c) notFound();
  const [table, scorers] = await Promise.all([leagueTable(c.code).catch(() => null), topScorers(c.code).catch(() => [])]);
  const round = table?.matchday ? await roundMatches(c.code, table.matchday).catch(() => []) : [];

  return (
    <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Link href="/dashboard/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>
          <h1 className="m-0 text-2xl font-extrabold">{c.name}</h1>
          <p className="m-0 text-sm text-body">{c.country}{table?.matchday ? ` · round ${table.matchday}` : ""}</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Table</h2>
            {!table ? (
              <p className="m-0 p-4 text-sm text-muted">No league table for this competition right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-sm">
                  <thead>
                    <tr className="text-xs text-muted">
                      {["#", "Team", "P", "W", "D", "L", "GD", "Pts", "Form"].map((h) => (
                        <th key={h} scope="col" className={`px-2 py-2 font-semibold ${h === "Team" ? "text-left" : "text-center"}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.table.map((r) => (
                      <tr key={r.team} className="border-t border-line">
                        <td className="px-2 py-2 text-center tabular-nums text-muted">{r.pos}</td>
                        <td className="px-2 py-2">
                          <span className="flex items-center gap-2">
                            <Crest src={r.crest} size={18} />
                            <span className="truncate font-semibold">{r.team}</span>
                          </span>
                        </td>
                        {[r.played, r.won, r.draw, r.lost, r.gd > 0 ? `+${r.gd}` : r.gd].map((v, i) => (
                          <td key={i} className="px-2 py-2 text-center tabular-nums">{v}</td>
                        ))}
                        <td className="px-2 py-2 text-center font-extrabold tabular-nums">{r.points}</td>
                        <td className="px-2 py-2">
                          <span className="flex justify-center gap-0.5">
                            {(r.form ?? "").split(",").filter(Boolean).slice(-5).map((f, i) => (
                              <span key={i} title={f === "W" ? "Won" : f === "D" ? "Drew" : "Lost"} className={`inline-block size-2.5 rounded-sm ${FORM[f] ?? "bg-line"}`} />
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-5">
            <div className="overflow-hidden rounded-xl border border-line bg-card">
              <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Top scorers</h2>
              {scorers.length === 0 ? (
                <p className="m-0 p-4 text-sm text-muted">Not available yet.</p>
              ) : (
                <ol className="m-0 list-none divide-y divide-line p-0">
                  {scorers.map((s, i) => (
                    <li key={`${s.player}${i}`} className="flex items-center gap-3 px-4 py-2 text-sm">
                      <span className="w-4 text-right text-muted tabular-nums">{i + 1}</span>
                      <Crest src={s.crest} size={18} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-semibold">{s.player}</span>
                        <span className="truncate text-xs text-muted">{s.team}{s.assists ? ` · ${s.assists} assists` : ""}{s.penalties ? ` · ${s.penalties} pens` : ""}</span>
                      </span>
                      <span className="font-extrabold tabular-nums">{s.goals}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {round.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-line bg-card">
                <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Round {table?.matchday}</h2>
                <ul className="m-0 list-none divide-y divide-line p-0">
                  {round.map((m) => (
                    <li key={m.id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2 text-[13px]">
                      <span className="truncate text-right">{m.home.name}</span>
                      <span className={`min-w-14 text-center font-extrabold tabular-nums ${m.status === "live" || m.status === "ht" ? "text-danger" : ""}`}>
                        {m.score ? `${m.score.home}–${m.score.away}` : m.status === "off" ? "Off" : time(m.kickoff)}
                      </span>
                      <span className="truncate">{m.away.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
        <p className="m-0 text-xs text-muted">Data from football-data.org. Tables update through the day.</p>
    </div>
  );
}
