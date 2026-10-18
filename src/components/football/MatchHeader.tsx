import { Countdown } from "./Countdown";
import { Crest } from "./Crest";
import type { FormResult, MatchHeaderData } from "@/server/scores";

const DOT: Record<FormResult["r"], string> = { W: "bg-success", D: "bg-[#94a3b8]", L: "bg-danger" };
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Last 5 results as dots, oldest first; each carries its letter, and hovering shows the score and opponent. */
function Form({ form }: { form: FormResult[] }) {
  if (!form.length) return null;
  return (
    <span className="flex gap-1" aria-label={`Last ${form.length} results: ${form.map((f) => f.text).join("; ")}`}>
      {form.map((f, i) => (
        <span key={i} title={f.text} className={`grid size-4 place-items-center rounded-full text-[9px] font-extrabold text-white ${DOT[f.r]}`}>{f.r}</span>
      ))}
    </span>
  );
}

function Side({ s }: { s: MatchHeaderData["home"] }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
      <Crest src={s.crest} size={56} />
      <span className="text-sm font-extrabold text-white sm:text-base">{s.name}</span>
      {s.position && <span className="text-[11px] text-white/80">{ordinal(s.position)} in the table</span>}
      <Form form={s.form} />
    </div>
  );
}

/**
 * The match header, like a scores app: round and stadium, a countdown to kick-off (or the live score and minute), badges, league
 * positions, last-5 form and the chance of each result. `chances` are fractions (0–1), from our prediction engine.
 */
export function MatchHeader({ h, chances }: { h: MatchHeaderData; chances: { home: number; draw: number; away: number } | null }) {
  const live = h.status === "live" || h.status === "ht";
  const date = new Date(h.kickoff);
  const day = date.toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "2-digit", month: "2-digit" });
  const time = date.toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="flex flex-col gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b2a6b] via-[#0a3a9a] to-[#062052] p-4 text-white sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3 text-xs font-semibold sm:text-sm">
        <span>{h.league}{h.round ? ` · Round ${h.round}` : ""}</span>
        {h.venue && <span className="text-white/85">🏟 {h.venue}</span>}
      </div>
      <div className="flex flex-col items-center gap-2">
        {h.status === "upcoming" ? (
          <>
            <Countdown to={h.kickoff} />
            <span className="text-sm font-semibold text-white/85">{time} WAT</span>
          </>
        ) : (
          <span className={`text-sm font-extrabold ${live ? "text-[#ff8a8a]" : "text-white/85"}`}>
            {h.status === "ht" ? "Half-time" : live ? (h.minute ?? "Live") : h.status === "ft" ? "Full time" : "Postponed"}
          </span>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Side s={h.home} />
        <span className="text-center text-4xl font-extrabold tabular-nums sm:text-5xl">{h.score ? `${h.score.home} – ${h.score.away}` : day.replace("/", "/")}</span>
        <Side s={h.away} />
      </div>
      {chances && h.status !== "ft" && (
        <div className="flex flex-col items-center gap-2 border-t border-white/15 pt-3">
          <span className="text-sm font-semibold">Probability of winning</span>
          <div className="flex h-2 w-full max-w-md gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${h.home.name} ${pct(chances.home)}, draw ${pct(chances.draw)}, ${h.away.name} ${pct(chances.away)}`}>
            <span className="h-full rounded-l-full bg-orange" style={{ width: pct(chances.home) }} />
            <span className="h-full bg-[#94a3b8]" style={{ width: pct(chances.draw) }} />
            <span className="h-full rounded-r-full bg-[#38bdf8]" style={{ width: pct(chances.away) }} />
          </div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs sm:text-sm">
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full bg-orange" />{h.home.name} ({pct(chances.home)})</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full bg-[#94a3b8]" />Draw ({pct(chances.draw)})</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-5 rounded-full bg-[#38bdf8]" />{h.away.name} ({pct(chances.away)})</span>
          </div>
        </div>
      )}
    </div>
  );
}
