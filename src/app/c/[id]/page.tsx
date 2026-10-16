import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContestForm } from "@/components/ContestForm";
import { contestBoard, getContest } from "@/server/contests";

export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await getContest((await params).id).catch(() => null);
  return c
    ? { title: `${c.title} · ${c.brand}`, description: `Free Predict & Win by ${c.brand}: pick the results of ${c.matches.length} matches.${c.prize ? ` Prize: ${c.prize}.` : ""}`, robots: { index: !c.test } }
    : { title: "Contest" };
}

/** A business's white-label prediction contest (its brand on top; only a small "powered by" line from us). */
export default async function ContestPage({ params }: { params: Promise<{ id: string }> }) {
  const c = await getContest((await params).id).catch(() => null);
  if (!c) notFound();
  const board = await contestBoard(c, 50);
  const scored = c.matches.filter((m) => m.result).length;
  return (
    <main className="min-h-dvh bg-gray-100 px-4 py-8 text-black">
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        {c.test && <p className="m-0 rounded-lg bg-yellow-100 px-3 py-2 text-center text-xs font-bold text-yellow-900">TEST CONTEST (sandbox): for trying the API only.</p>}
        <div className="flex flex-col gap-1 text-center">
          <span className="text-sm font-bold uppercase tracking-wide text-orange-600">{c.brand}</span>
          <h1 className="m-0 text-3xl font-extrabold">{c.title}</h1>
          {c.prize && <p className="m-0 text-base font-semibold">🏆 {c.prize}</p>}
          <p className="m-0 text-sm text-gray-600">
            {c.status === "open"
              ? `Pick the result of all ${c.matches.length} matches. Entries close ${when(c.closesAt)} (Nigeria time).`
              : c.status === "finished"
                ? "Finished: every result is in."
                : `Entries are closed. ${scored} of ${c.matches.length} results in so far.`}
          </p>
        </div>
        {c.status === "open" ? (
          <ContestForm id={c.id} matches={c.matches.map((m) => ({ id: m.id, home: m.home, away: m.away, kickoff: when(m.kickoff) }))} />
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {c.matches.map((m) => (
              <li key={m.id} className="flex justify-between gap-2 rounded-xl bg-white p-3 text-sm shadow-sm">
                <span>
                  {m.home} v {m.away}
                </span>
                <strong>{m.void ? "Called off" : (m.score ?? "To play")}</strong>
              </li>
            ))}
          </ul>
        )}
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="m-0 text-lg font-extrabold">Leaderboard</h2>
          <p className="m-0 text-xs text-gray-500">
            {c.entries.toLocaleString("en-US")} player{c.entries === 1 ? "" : "s"} · 1 point per correct result · updates by itself as results come in
          </p>
          {board.length === 0 ? (
            <p className="m-0 text-sm text-gray-500">No entries yet. Be the first!</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-1 p-0">
              {board.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm">
                  <span>
                    <strong className="mr-2 tabular-nums">{r.rank}.</strong>
                    {r.name} <span className="text-xs text-gray-400">{r.phone}</span>
                  </span>
                  <strong className="tabular-nums">{r.points}</strong>
                </li>
              ))}
            </ol>
          )}
        </section>
        <p className="m-0 text-center text-xs text-gray-400">Run by {c.brand}, who gives the prize. Free to enter. Powered by Wealthora.</p>
      </div>
    </main>
  );
}
