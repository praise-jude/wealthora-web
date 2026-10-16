"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enterContestAction } from "@/app/actions/contests";
import { cn } from "@/components/ui/cn";

type M = { id: string; home: string; away: string; kickoff: string };

/** Pick 1 / X / 2 for every match, then name and phone. Sending again with the same phone changes the picks. */
export function ContestForm({ id, matches }: { id: string; matches: M[] }) {
  const router = useRouter();
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const done = matches.every((m) => picks[m.id]);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await enterContestAction(id, { name, phone, picks });
          setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {matches.map((m) => (
          <li key={m.id} className="flex flex-col gap-2 rounded-xl bg-white p-3 shadow-sm">
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <strong>
                {m.home} <span className="font-normal text-gray-500">v</span> {m.away}
              </strong>
              <span className="text-xs text-gray-500">{m.kickoff}</span>
            </span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label={`${m.home} v ${m.away}`}>
              {[
                ["home", `1 · ${m.home}`],
                ["draw", "X · Draw"],
                ["away", `2 · ${m.away}`],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={picks[m.id] === k}
                  onClick={() => setPicks((p) => ({ ...p, [m.id]: k! }))}
                  className={cn("truncate rounded-lg border px-2 py-2 text-xs font-semibold", picks[m.id] === k ? "border-orange-500 bg-orange-500 text-white" : "border-gray-200 bg-gray-50 text-gray-800 hover:border-orange-400")}
                >
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} required className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-black" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" inputMode="tel" required className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-black" />
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("m-0 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700")}>
          {msg.text}
        </p>
      )}
      <button type="submit" disabled={pending || !done} className="h-12 rounded-lg bg-orange-500 text-sm font-bold text-white disabled:opacity-50">
        {pending ? "Sending…" : done ? "Enter the contest" : `Pick all ${matches.length} results`}
      </button>
      <p className="m-0 text-center text-xs text-gray-500">Free to enter. Your phone number only keeps it to one entry per person and is never shown in full.</p>
    </form>
  );
}
