"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createFixtureAction, fixtureCommand, liveScoreAction, settleFixtureAction, updateOddsAction, type SportsbookState } from "@/app/actions/sportsbook";
import { formatOdds, MARKETS, SPORTS } from "@/lib/betting";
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

function OddsInputs({ current }: { current?: Record<string, { odds: number }> }) {
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3">
      {MARKETS.map((m) => (
        <fieldset key={m.key} className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="p-0 text-xs font-semibold">
            {m.label}
            {m.key !== "1x2" && <span className="font-normal text-muted"> (optional)</span>}
          </legend>
          <div className="flex gap-1.5">
            {m.outcomes.map((o) => {
              const cur = current?.[`${m.key}:${o.key}`];
              return (
                <label key={o.key} className="flex w-[72px] flex-col gap-1 text-[11px] text-muted">
                  {o.label}
                  <input name={`odds:${m.key}:${o.key}`} inputMode="decimal" defaultValue={cur ? formatOdds(cur.odds) : ""} placeholder="1.85" className={input} autoComplete="off" />
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Add a fixture. The server checks everything again. */
export function NewFixtureForm() {
  const [state, onSubmit, pending] = useFormAction<SportsbookState>(createFixtureAction);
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
          <select name="sport" defaultValue="Football" className={input}>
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
      <OddsInputs />
      <p className="m-0 text-xs text-muted">Decimal odds, for example 1.85. Betting closes by itself at kick-off.</p>
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Saving…" : "Add fixture"}
      </button>
    </form>
  );
}

type Controls = {
  id: string; status: string; started: boolean; openLegs: number; prices: Record<string, { odds: number }>;
  /** Live betting is switched on for this fixture. */
  inPlay: boolean;
  /** Live betting is on, the match has kicked off and its time limit hasn't passed. */
  liveOpen: boolean;
  liveHome: number | null; liveAway: number | null; liveNote: string | null;
};

/** Per-fixture controls: change odds, stop/resume betting, live betting, enter the result, or cancel. Every action is audit-logged. */
export function FixtureControls({ id, status, started, openLegs, prices, inPlay, liveOpen, liveHome, liveAway, liveNote }: Controls) {
  const router = useRouter();
  const [panel, setPanel] = useState<"" | "odds" | "settle" | "live">("");
  const [busy, setBusy] = useState(false);
  const [quick, setQuick] = useState<SportsbookState>(undefined);
  const [oddsState, onOdds, oddsPending] = useFormAction<SportsbookState>(updateOddsAction.bind(null, id));
  const [settleState, onSettle, settlePending] = useFormAction<SportsbookState>(settleFixtureAction.bind(null, id));
  const [liveState, onLive, livePending] = useFormAction<SportsbookState>(liveScoreAction.bind(null, id));
  useEffect(() => {
    if (oddsState?.success || settleState?.success || liveState?.success) router.refresh();
  }, [oddsState, settleState, liveState, router]);

  async function run(command: "close" | "open" | "void" | "finish" | "live_on" | "live_off") {
    if (command === "void" && !window.confirm("Cancel this fixture? Every pick on it becomes void and single bets are refunded. This can't be undone.")) return;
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
        <button type="button" disabled={busy} className={btn} onClick={() => run("void")}>
          Cancel fixture
        </button>
      </div>
      <Feedback state={quick} />
      {panel === "odds" && (
        <form onSubmit={onOdds} className="flex flex-col gap-3 rounded-lg bg-field p-4">
          <Feedback state={oddsState} />
          <OddsInputs current={prices} />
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
          <button type="submit" disabled={settlePending} className={primary}>
            {settlePending ? "Settling…" : "Settle and pay"}
          </button>
        </form>
      )}
    </div>
  );
}
