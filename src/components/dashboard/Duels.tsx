"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaWhatsapp } from "react-icons/fa6";
import { acceptDuelAction, cancelDuelAction, createDuelAction } from "@/app/actions/duels";
import { cn } from "@/components/ui/cn";
import type { DuelView } from "@/server/duels";

type Msg = { error?: string; success?: string } | null;
type Fx = { id: string; home: string; away: string; league: string; startsAt: string };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const feePct = (bps: number) => `${bps / 100}%`;

function Note({ msg }: { msg: Msg }) {
  if (msg?.error) return <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>;
  if (msg?.success) return <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>;
  return null;
}

/** Make a challenge: a match, your result, the stake and a message for your friend. */
export function DuelMaker({ fixtures, limits, feeBps }: { fixtures: Fx[]; limits: { minStake: number; maxStake: number }; feeBps: number }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [fx, setFx] = useState<Fx | null>(null);
  const [pick, setPick] = useState<"home" | "draw" | "away" | null>(null);
  const [stake, setStake] = useState("1000");
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const shown = fixtures.filter((f) => !q || `${f.home} ${f.away} ${f.league}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30);
  const k = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;

  function make() {
    if (!fx || !pick) return;
    setMsg(null);
    start(async () => {
      const r = await createDuelAction(fx.id, pick, stake, message);
      if (!r.ok) setMsg({ error: r.error });
      else router.push(`/dashboard/duels/${r.code}?new=1`);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        1. Pick a match
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a team or league" className={input} />
      </label>
      <div className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-lg border border-line p-1">
        {shown.length === 0 && <span className="p-3 text-sm text-muted">No matches open for duels right now.</span>}
        {shown.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setFx(f);
              setPick(null);
            }}
            className={cn("flex flex-col rounded-md px-3 py-2 text-left text-sm", fx?.id === f.id ? "bg-orange text-white" : "hover:bg-field")}
          >
            <strong>
              {f.home} v {f.away}
            </strong>
            <span className={cn("text-xs", fx?.id === f.id ? "text-white/80" : "text-muted")}>
              {f.league} · {when(f.startsAt)}
            </span>
          </button>
        ))}
      </div>
      {fx && (
        <>
          <span className="text-xs font-semibold">2. Your result (your friend gets everything else)</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["home", "draw", "away"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPick(p)} className={cn("min-h-11 rounded-md px-3 py-2 text-sm font-bold", pick === p ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}>
                {p === "home" ? `${fx.home} win` : p === "away" ? `${fx.away} win` : "Draw"}
              </button>
            ))}
          </div>
          {pick && (
            <p className="m-0 rounded-md bg-field px-3 py-2 text-xs text-body">
              You: <strong>{pick === "home" ? `${fx.home} to win` : pick === "away" ? `${fx.away} to win` : "a draw"}</strong>. Your friend:{" "}
              <strong>{pick === "home" ? `${fx.away} win or draw` : pick === "away" ? `${fx.home} win or draw` : "either team to win"}</strong>.
            </p>
          )}
        </>
      )}
      <label className="flex flex-col gap-1 text-xs font-semibold">
        3. Stake each (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
        <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Message to your friend (optional)
        <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} placeholder="Your team no fit beat my team!" className={input} />
      </label>
      {k > 0 && (
        <span className="text-sm">
          Winner takes <strong>{naira(Math.floor((k * 2 * (10_000 - feeBps)) / 10_000))}</strong> (both stakes less a {feePct(feeBps)} fee)
        </span>
      )}
      <button type="button" disabled={pending || !fx || !pick || k < limits.minStake || k > limits.maxStake} onClick={make} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Making…" : "Make the challenge"}
      </button>
      <Note msg={msg} />
    </div>
  );
}

/** Type a friend's code to open their challenge. */
export function DuelCodeBox() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (/^[A-Za-z2-9]{6}$/.test(code.trim())) router.push(`/dashboard/duels/${code.trim().toUpperCase()}`);
      }}
      className="flex gap-2"
    >
      <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} placeholder="Friend's code, e.g. K7PX2M" aria-label="Challenge code" className={`${input} uppercase placeholder:normal-case`} />
      <button type="submit" className="h-11 shrink-0 rounded-lg bg-orange px-4 text-sm font-bold text-white">
        Open
      </button>
    </form>
  );
}

const STATUS: Record<string, string> = { open: "Waiting for a friend", matched: "On: waiting for the result", settled: "Finished", expired: "Nobody accepted (refunded)", cancelled: "Cancelled (refunded)", void: "Match void (refunded)" };

/** One duel: who backs what, the prize, and accept / cancel / share. */
export function DuelCard({ d, me, link, isNew }: { d: DuelView; me: string; link: string; isNew?: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const mine = d.creatorId === me;
  const share = `${d.creatorName} has challenged you on Wealthora Bet! ${d.match.home} v ${d.match.away}: I say ${d.creatorSide.toLowerCase()}. ${naira(d.stake)} each, winner takes ${naira(d.prize)}. Code ${d.code}: ${link}`;
  const act = (f: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await f();
      setMsg(r.ok ? { success: r.message } : { error: r.error });
      router.refresh();
    });
  const won = d.status === "settled" && d.winnerId === me;
  const lost = d.status === "settled" && d.winnerId !== me && (mine || d.opponentId === me);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
      {isNew && mine && d.status === "open" && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">Challenge made! Now send it to your friend.</p>}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">
          {d.match.league} · {when(d.match.startsAt)}
        </span>
        <strong className="text-xl">
          {d.match.home} v {d.match.away}
          {d.match.score ? ` · ${d.match.score}` : ""}
        </strong>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <div className={cn("flex flex-col rounded-lg border p-3", d.status === "settled" && d.winnerId === d.creatorId ? "border-success bg-success-tint" : "border-line")}>
          <span className="text-xs text-muted">{d.creatorName}{mine ? " (you)" : ""}</span>
          <strong>{d.creatorSide}</strong>
        </div>
        <span className="text-center text-sm font-black text-orange">VS</span>
        <div className={cn("flex flex-col rounded-lg border p-3", d.status === "settled" && d.winnerId === d.opponentId ? "border-success bg-success-tint" : "border-line")}>
          <span className="text-xs text-muted">{d.opponentName ? `${d.opponentName}${d.opponentId === me ? " (you)" : ""}` : "Your friend"}</span>
          <strong>{d.opponentSide}</strong>
        </div>
      </div>
      {d.message && <p className="m-0 rounded-md bg-field px-3 py-2 text-sm italic">&ldquo;{d.message}&rdquo; · {d.creatorName}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {naira(d.stake)} each · winner takes <strong>{naira(d.prize)}</strong>
        </span>
        <span className={cn("rounded-full px-3 py-1 text-xs font-bold", won ? "bg-success-tint text-success" : lost ? "bg-danger-tint text-danger" : "bg-field text-body")}>
          {won ? `You won ${naira(d.payout ?? 0)}!` : lost ? "You lost this one" : STATUS[d.status] ?? d.status}
        </span>
      </div>
      {d.status === "open" && mine && (
        <div className="flex flex-wrap gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg bg-success px-4 text-sm font-bold text-white no-underline">
            <FaWhatsapp aria-hidden /> Send on WhatsApp
          </a>
          <button type="button" onClick={() => navigator.clipboard?.writeText(share).then(() => setMsg({ success: "Copied. Paste it to your friend." }))} className="h-11 rounded-lg border border-line px-4 text-sm font-bold hover:border-orange">
            Copy link · {d.code}
          </button>
          <button type="button" disabled={pending} onClick={() => act(() => cancelDuelAction(d.code))} className="h-11 rounded-lg border border-danger px-4 text-sm font-bold text-danger disabled:opacity-60">
            Cancel and refund
          </button>
        </div>
      )}
      {d.status === "open" && !mine && (
        <button type="button" disabled={pending} onClick={() => act(() => acceptDuelAction(d.code))} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Accepting…" : `Accept: stake ${naira(d.stake)} on ${d.opponentSide.toLowerCase()}`}
        </button>
      )}
      <Note msg={msg} />
      <p className="m-0 text-xs text-muted">Real money from each player&apos;s wallet. Settled on the official full-time result. Not accepted before kick-off, or the match is void: every stake comes back. 18+ only.</p>
    </div>
  );
}
