"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { saveFeedSettingsAction, syncFeedNowAction, type FeedFormState } from "@/app/actions/feed";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const btn = "h-9 rounded-md border border-line px-4 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";

function Feedback({ state }: { state: FeedFormState }) {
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

export type FeedView = {
  leagues: number[]; days: number; bookmaker: number; adjustPct: number; dailyRequests: number;
  autoImport: boolean; autoSettle: boolean; liveScores: boolean; liveOdds: boolean;
};

/** Data-feed settings and a "Sync now" button. The server checks everything again. */
export function FeedControls({ cfg, known, canSync }: { cfg: FeedView; known: [number, string][]; canSync: boolean }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<FeedFormState>(saveFeedSettingsAction);
  const [sync, setSync] = useState<FeedFormState>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const knownIds = new Set(known.map(([id]) => id));
  const extra = cfg.leagues.filter((id) => !knownIds.has(id));

  async function runSync() {
    setBusy(true);
    setSync(await syncFeedNowAction());
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {canSync && (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={runSync} disabled={busy} className={`${btn} w-fit`}>
            {busy ? "Syncing… (up to a minute)" : "Sync now"}
          </button>
          <Feedback state={sync} />
        </div>
      )}
      <details className="rounded-lg border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">Feed settings</summary>
        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-4">
          <Feedback state={state} />
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-xs font-semibold">Leagues to import</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-4 gap-y-2">
              {known.map(([id, name]) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="league" value={id} defaultChecked={cfg.leagues.includes(id)} className="size-4 accent-orange" />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
            <label className={label}>
              Other league ids (API-Football)
              <input name="extraLeagues" defaultValue={extra.join(", ")} placeholder="e.g. 71, 128" className={input} autoComplete="off" />
            </label>
            <label className={label}>
              Days ahead to import
              <input name="days" type="number" min={1} max={7} defaultValue={cfg.days} className={input} />
            </label>
            <label className={label}>
              Bookmaker id for odds
              <input name="bookmaker" type="number" min={1} defaultValue={cfg.bookmaker} className={input} />
            </label>
            <label className={label}>
              Reduce imported odds by (%)
              <input name="adjustPct" type="number" min={0} max={20} defaultValue={cfg.adjustPct} className={input} />
            </label>
            <label className={label}>
              Most API calls per day
              <input name="dailyRequests" type="number" min={10} defaultValue={cfg.dailyRequests} className={input} />
            </label>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" name="autoImport" defaultChecked={cfg.autoImport} className="mt-0.5 size-4 accent-orange" />
              <span>
                <strong>Import fixtures automatically.</strong> Each match opens for betting once the bookmaker publishes its odds.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="autoSettle" defaultChecked={cfg.autoSettle} className="mt-0.5 size-4 accent-orange" />
              <span>
                <strong>Settle and pay results automatically</strong> on the 90-minute score. Off: imported matches wait for you to enter the result.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="liveScores" defaultChecked={cfg.liveScores} className="mt-0.5 size-4 accent-orange" />
              <span>
                <strong>Live scores for matches with live betting on.</strong> A goal pauses betting on that match straight away, as if you had entered it. Checks every
                minute, so it needs a paid plan.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="liveOdds" defaultChecked={cfg.liveOdds} className="mt-0.5 size-4 accent-orange" />
              <span>
                <strong>Live odds.</strong> For matches with live betting on, odds follow the bookmaker during the match, betting pauses while they suspend prices and
                reopens on its own after a goal. Needs a paid plan with live odds.
              </span>
            </label>
            <p className="m-0 text-xs text-muted">70% of the daily calls go to syncing, 30% to match pages (head-to-head, tables, live stats).</p>
          </div>
          <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Saving…" : "Save feed settings"}
          </button>
        </form>
      </details>
    </div>
  );
}
