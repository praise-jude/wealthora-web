"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createFixtureAction, fixtureCommand, liveScoreAction, settleFixtureAction, streamAction, updateOddsAction, type SportsbookState } from "@/app/actions/sportsbook";
import { cn } from "@/components/ui/cn";
import { deriveFromResult, formatOdds, mainMarket, marketKey, marketLabel, marketsIn, outcomesOf, parseMarket, parseOdds, SPORT_MARKETS, SPORTS, type Family, type Sport } from "@/lib/betting";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const btn = "h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";
const primary = "h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60";

function Feedback({ state }: { state: SportsbookState }) {
  if (state?.error)
    return (
      <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
        {state.error}
      </p>
    );
  if (state?.success)
    return (
      <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
        {state.success}
      </p>
    );
  return null;
}

type Slot = { id: string; family: Family; line: number | null; fixed: boolean };

/** Market slots for the form: markets the fixture already has (fixed), then every market the sport can offer (lines editable). */
function slotsFor(sport: string, existing: string[]): Slot[] {
  const fixed = existing.map((key) => ({ id: key, family: parseMarket(key)!.family, line: parseMarket(key)!.line, fixed: true }));
  const open = (SPORT_MARKETS[sport as Sport] ?? []).flatMap((spec): Slot[] =>
    spec.lines ? spec.lines.map((line, i) => ({ id: `${spec.family}#${i}`, family: spec.family, line, fixed: false })) : [{ id: spec.family, family: spec.family, line: null, fixed: false }],
  );
  return [...fixed, ...open.filter((s) => !existing.includes(marketKey(s.family, s.line)))];
}

/**
 * Odds boxes for every market the sport offers. Boxes are named "odds:<market>:<outcome>", where the market key carries the line
 * (ou25 = 2.5), so changing a line renames its boxes. Empty markets are skipped.
 */
function OddsInputs({ sport, current }: { sport: string; current?: Record<string, { odds: number }> }) {
  const existing = current ? marketsIn(Object.keys(current)) : [];
  const slots = slotsFor(sport, existing);
  const [lines, setLines] = useState<Record<string, string>>({});
  const main = mainMarket(sport);

  /** Fill double chance and draw no bet from the match-result boxes (football). */
  function derive(e: React.MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form;
    if (!form) return;
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | null;
    const [h, d, a] = ["home", "draw", "away"].map((o) => parseOdds(field(`odds:1x2:${o}`)?.value ?? ""));
    if (!h || !d || !a) return window.alert("Fill in the match result odds (1, X and 2) first.");
    for (const [key, v] of Object.entries(deriveFromResult(h, d, a))) {
      const box = field(`odds:${key}`);
      if (box && !box.value) box.value = formatOdds(v);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-6 gap-y-4">
        {slots.map((slot) => {
          const lineText = lines[slot.id] ?? (slot.line === null ? "" : String(slot.line));
          const line = slot.line === null ? null : Number(lineText);
          const key = slot.fixed ? slot.id : marketKey(slot.family, line);
          const valid = Boolean(parseMarket(key)) && (slot.fixed || !existing.includes(key));
          const outcomes = valid ? outcomesOf(key, sport) : [];
          return (
            <fieldset key={slot.id} className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="flex items-center gap-2 p-0 text-xs font-semibold">
                {slot.family === "ou" || slot.family === "hc" ? (slot.family === "ou" ? "Total" : "Handicap (home)") : marketLabel(key, sport)}
                {slot.line !== null &&
                  (slot.fixed ? (
                    <span>{slot.family === "hc" && line! > 0 ? `+${line}` : line}</span>
                  ) : (
                    <input
                      aria-label="Line"
                      value={lineText}
                      onChange={(e) => setLines((l) => ({ ...l, [slot.id]: e.target.value.replace(/[^\d.+-]/g, "") }))}
                      inputMode="decimal"
                      className="h-7 w-16 rounded border border-line bg-field px-1.5 text-xs text-ink focus:border-orange focus:outline-none"
                    />
                  ))}
                {key !== main && !slot.fixed && <span className="font-normal text-muted">(optional)</span>}
              </legend>
              {!valid ? (
                <span className="text-[11px] text-danger">{existing.includes(key) ? "Already offered above." : slot.family === "ou" ? "Use a line ending in .5" : "Use a whole number (football) or one ending in .5"}</span>
              ) : (
                <div className={cn("flex gap-1.5", outcomes.length > 4 && "max-w-100 flex-wrap")}>
                  {outcomes.map((o) => {
                    const cur = current?.[`${key}:${o.key}`];
                    return (
                      <label key={o.key} className="flex w-18 flex-col gap-1 text-[11px] text-muted">
                        {o.label}
                        <input name={`odds:${key}:${o.key}`} inputMode="decimal" defaultValue={cur ? formatOdds(cur.odds) : ""} placeholder={key === main ? "1.85" : ""} className={input} autoComplete="off" />
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
      {sport === "Football" && (
        <button type="button" onClick={derive} className={cn(btn, "w-fit")}>
          Fill double chance and draw no bet from the match result
        </button>
      )}
      {slots.some((s) => s.family === "cs") && <p className="m-0 text-xs text-muted">Correct score: price only the scores you want to offer. Any other final score loses every correct-score bet.</p>}
    </div>
  );
}

/** Add a fixture. The server checks everything again. */
export function NewFixtureForm() {
  const [state, onSubmit, pending] = useFormAction<SportsbookState>(createFixtureAction);
  const [sport, setSport] = useState<string>("Football");
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Feedback state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <label className={label}>
          Sport
          <select name="sport" value={sport} onChange={(e) => setSport(e.target.value)} className={input}>
            {SPORTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          League / competition
          <input name="league" required minLength={2} maxLength={100} className={input} placeholder="e.g. Premier League" autoComplete="off" />
        </label>
        <label className={label}>
          Home team
          <input name="home" required minLength={2} maxLength={100} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Away team
          <input name="away" required minLength={2} maxLength={100} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Kick-off (Nigeria time)
          <input name="startsAt" type="datetime-local" required className={input} />
        </label>
      </div>
      <OddsInputs key={sport} sport={sport} />
      <p className="m-0 text-xs text-muted">
        Decimal odds, for example 1.85. Only {marketLabel(mainMarket(sport), sport).toLowerCase()} is required; leave any other market empty to skip it. Betting closes by itself at kick-off.
      </p>
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Saving…" : "Add fixture"}
      </button>
    </form>
  );
}

type Controls = {
  id: string; sport: string; status: string; started: boolean; openLegs: number; prices: Record<string, { odds: number }>;
  /** Live betting is switched on for this fixture. */
  inPlay: boolean;
  /** Live betting is on, the match has kicked off and its time limit hasn't passed. */
  liveOpen: boolean;
  liveHome: number | null; liveAway: number | null; liveNote: string | null;
  stream?: string | null;
};

/** Per-fixture controls: change odds, stop/resume betting, live betting, enter the result, or cancel. Every action is audit-logged. */
export function FixtureControls({ id, sport, status, started, openLegs, prices, inPlay, liveOpen, liveHome, liveAway, liveNote, stream }: Controls) {
  const router = useRouter();
  const [panel, setPanel] = useState<"" | "odds" | "settle" | "live" | "stream">("");
  const [busy, setBusy] = useState(false);
  const [quick, setQuick] = useState<SportsbookState>(undefined);
  const [oddsState, onOdds, oddsPending] = useFormAction<SportsbookState>(updateOddsAction.bind(null, id));
  const [settleState, onSettle, settlePending] = useFormAction<SportsbookState>(settleFixtureAction.bind(null, id));
  const [liveState, onLive, livePending] = useFormAction<SportsbookState>(liveScoreAction.bind(null, id));
  const [streamState, onStream, streamPending] = useFormAction<SportsbookState>(streamAction.bind(null, id));
  useEffect(() => {
    if (oddsState?.success || settleState?.success || liveState?.success || streamState?.success) router.refresh();
  }, [oddsState, settleState, liveState, streamState, router]);

  async function run(command: "close" | "open" | "void" | "undo_void" | "finish" | "live_on" | "live_off") {
    if (command === "void" && !window.confirm("Cancel this fixture? Every pick on it becomes void and single bets are refunded. It can only be undone if nobody had a bet on it.")) return;
    if (
      command === "live_on" &&
      !window.confirm("Turn on live betting for this match?\n\nBets will be taken DURING the match. Someone must watch it the whole time: enter each goal straight away (that pauses betting), update the odds, then resume. If nobody is watching, members can bet on things that already happened.")
    )
      return;
    setBusy(true);
    const r = await fixtureCommand(id, command);
    setBusy(false);
    setQuick(r);
    if (r?.success) router.refresh();
  }

  const live = status === "open" || status === "closed";
  if (!live)
    return (
      <div className="flex flex-wrap items-center gap-2">
        {openLegs > 0 && (
          <button type="button" disabled={busy} className={btn} onClick={() => run("finish")}>
            Finish settling {openLegs} pick{openLegs === 1 ? "" : "s"}
          </button>
        )}
        {status === "void" && (
          <button type="button" disabled={busy} className={btn} onClick={() => run("undo_void")}>
            Undo cancel
          </button>
        )}
        <Feedback state={quick ?? settleState} />
      </div>
    );

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {(!started || liveOpen) && (
          <button type="button" className={btn} onClick={() => setPanel(panel === "odds" ? "" : "odds")}>
            Change odds
          </button>
        )}
        {(!started || liveOpen) && (
          <button type="button" disabled={busy} className={btn} onClick={() => run(status === "open" ? "close" : "open")}>
            {status === "open" ? (started ? "Pause betting" : "Stop betting") : "Resume betting"}
          </button>
        )}
        {(!started || liveOpen) && (
          <button type="button" disabled={busy} className={btn} onClick={() => run(inPlay ? "live_off" : "live_on")}>
            {inPlay ? "Turn off live betting" : "Allow live betting"}
          </button>
        )}
        {liveOpen && (
          <button type="button" className={btn} onClick={() => setPanel(panel === "live" ? "" : "live")}>
            Live score
          </button>
        )}
        {started && (
          <button type="button" className={btn} onClick={() => setPanel(panel === "settle" ? "" : "settle")}>
            Enter result
          </button>
        )}
        <button type="button" className={btn} onClick={() => setPanel(panel === "stream" ? "" : "stream")}>
          {stream ? "▶ Live stream (on)" : "Live stream"}
        </button>
        <button type="button" disabled={busy} className={btn} onClick={() => run("void")}>
          Cancel fixture
        </button>
      </div>
      <Feedback state={quick} />
      {panel === "stream" && (
        <form onSubmit={onStream} className="flex flex-col gap-2 rounded-lg bg-field p-4">
          <Feedback state={streamState} />
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Stream link (YouTube, Facebook, Twitch, Vimeo, Dailymotion, Kick or your licensed provider). Leave empty and save to remove it.
            <input name="url" defaultValue={stream ?? ""} placeholder="https://www.youtube.com/live/…" className="h-10 rounded-lg border border-line bg-card px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
          </label>
          <span className="text-xs text-muted">Only show matches you have the broadcast rights to. Members who have made a deposit can watch it on the match page.</span>
          <button type="submit" disabled={streamPending} className={primary}>
            {streamPending ? "Saving…" : "Save stream"}
          </button>
        </form>
      )}
      {panel === "odds" && (
        <form onSubmit={onOdds} className="flex flex-col gap-3 rounded-lg bg-field p-4">
          <Feedback state={oddsState} />
          <OddsInputs sport={sport} current={prices} />
          <button type="submit" disabled={oddsPending} className={primary}>
            {oddsPending ? "Saving…" : "Save odds"}
          </button>
        </form>
      )}
      {panel === "live" && (
        <form onSubmit={onLive} className="flex flex-col gap-3 rounded-lg bg-field p-4">
          <Feedback state={liveState} />
          <p className="m-0 text-xs leading-relaxed text-muted">
            The score right now, shown to members. Saving a new score pauses betting on this match: change the odds, then press Resume betting. This is not the final result and pays nothing.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className={label}>
              Home
              <input name="home" inputMode="numeric" required maxLength={3} defaultValue={liveHome ?? 0} className={`${input} w-20`} autoComplete="off" />
            </label>
            <label className={label}>
              Away
              <input name="away" inputMode="numeric" required maxLength={3} defaultValue={liveAway ?? 0} className={`${input} w-20`} autoComplete="off" />
            </label>
            <label className={label}>
              Minute or period (optional)
              <input name="note" maxLength={40} defaultValue={liveNote ?? ""} placeholder="63'" className={`${input} w-40`} autoComplete="off" />
            </label>
          </div>
          <button type="submit" disabled={livePending} className={primary}>
            {livePending ? "Saving…" : "Save live score"}
          </button>
        </form>
      )}
      {panel === "settle" && (
        <form onSubmit={onSettle} className="flex flex-col gap-3 rounded-lg bg-field p-4">
          <Feedback state={settleState} />
          <p className="m-0 text-xs leading-relaxed text-muted">Enter the final score twice. Saving pays every winning bet straight away and can&apos;t be undone.</p>
          {(["", "2"] as const).map((n) => (
            <div key={n} className="flex items-end gap-2">
              <label className={label}>
                {n ? "Home score again" : "Home score"}
                <input name={`home${n}`} inputMode="numeric" required maxLength={3} className={`${input} w-28`} autoComplete="off" />
              </label>
              <label className={label}>
                {n ? "Away score again" : "Away score"}
                <input name={`away${n}`} inputMode="numeric" required maxLength={3} className={`${input} w-28`} autoComplete="off" />
              </label>
            </div>
          ))}
          {Object.keys(prices).some((k) => k.startsWith("ht1x2:")) && (
            <div className="flex items-end gap-2">
              <label className={label}>
                Home at half time
                <input name="htHome" inputMode="numeric" required maxLength={3} className={`${input} w-28`} autoComplete="off" />
              </label>
              <label className={label}>
                Away at half time
                <input name="htAway" inputMode="numeric" required maxLength={3} className={`${input} w-28`} autoComplete="off" />
              </label>
            </div>
          )}
          <button type="submit" disabled={settlePending} className={primary}>
            {settlePending ? "Settling…" : "Settle and pay"}
          </button>
        </form>
      )}
    </div>
  );
}
