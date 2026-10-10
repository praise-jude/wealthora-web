"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveGameControlsAction, type GameControlsState } from "@/app/actions/gamecontrols";
import { cn } from "@/components/ui/cn";
import { GAMES, type GameControls } from "@/lib/gamecontrols";
import { useFormAction } from "@/lib/useFormAction";

const GROUPS = ["AI", "Platform", "Live and crash", "Draws", "Casino", "Virtual sports", "Sports"] as const;

/** Open or close each game and give it its own most-per-bet. One Save for the whole table. */
export function GameControlsForm({ controls, siteMax, stats }: { controls: GameControls; siteMax: number; stats: Record<string, { staked: number; paid: number }> }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<GameControlsState>(saveGameControlsAction);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="m-0 text-sm leading-relaxed text-body">
        Untick a game to close it: it disappears from the Games page and stops taking bets at once (bets already placed still settle and pay). Set a most-per-bet to
        limit one game below the site&apos;s maximum stake of {naira(siteMax)}; leave it empty to use the site limit.
      </p>
      {GROUPS.map((group) => (
        <fieldset key={group} className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">{group}</legend>
          {GAMES.filter((g) => g.group === group).map((g) => {
            const c = controls[g.key];
            const s = stats[g.key];
            return (
              <div key={g.key} className={cn("grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 sm:grid-cols-[1fr_150px_auto]", c?.off && "bg-field")}>
                <label className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
                  <input type="checkbox" name={`on:${g.key}`} defaultChecked={!c?.off} className="size-4 accent-orange" />
                  <span className="min-w-0">
                    {g.name}
                    <span className="block text-[11px] font-normal text-muted">
                      {s ? `7 days: staked ${naira(s.staked)} · profit ${naira(s.staked - s.paid)}` : "No plays in the last 7 days"}
                    </span>
                  </span>
                </label>
                <input
                  name={`max:${g.key}`}
                  defaultValue={c?.max ? String(c.max / 100) : ""}
                  inputMode="numeric"
                  placeholder="Most per bet ₦"
                  aria-label={`${g.name}: most per bet (₦)`}
                  className="col-span-2 h-9 rounded-md border border-line bg-card px-2.5 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none sm:col-span-1"
                />
                <span className={cn("hidden text-xs font-bold sm:block", c?.off ? "text-danger" : "text-success")}>{c?.off ? "Closed" : "Open"}</span>
              </div>
            );
          })}
        </fieldset>
      ))}
      {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
      <button type="submit" disabled={pending} className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Save game controls"}
      </button>
    </form>
  );
}
