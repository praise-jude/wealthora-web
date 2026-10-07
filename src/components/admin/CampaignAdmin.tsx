"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createCampaignAction, endCampaignAction, type PromoState } from "@/app/actions/promos";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

function Feedback({ state }: { state: PromoState }) {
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

/** Start a deposit bonus campaign. The bonus is a free bet, so its minimum odds and expiry are the wagering rules. */
export function NewCampaignForm({ defaultOdds, defaultDays }: { defaultOdds: string; defaultDays: number }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<PromoState>(createCampaignAction);
  const [kind, setKind] = useState("first");
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Feedback state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        <label className={label}>
          Name (shown to members)
          <input name="name" required minLength={3} maxLength={80} placeholder="Welcome bonus" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          For
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={input}>
            <option value="first">A member&apos;s first deposit</option>
            <option value="reload">Every deposit (reload)</option>
          </select>
        </label>
        <label className={label}>
          Bonus, % of the deposit
          <input name="percent" type="number" required min={1} max={200} defaultValue={100} className={input} />
        </label>
        <label className={label}>
          Largest bonus, ₦
          <input name="maxBonus" inputMode="numeric" required placeholder="10000" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Smallest deposit that counts, ₦
          <input name="minDeposit" inputMode="numeric" required defaultValue="1000" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Free bet minimum odds
          <input name="minOdds" inputMode="decimal" required defaultValue={defaultOdds} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Free bet lasts (days)
          <input name="days" type="number" required min={1} max={90} defaultValue={defaultDays} className={input} />
        </label>
        {kind === "reload" && (
          <label className={label}>
            Most bonuses per member
            <input name="perMember" type="number" required min={1} max={100} defaultValue={1} className={input} />
          </label>
        )}
        <label className={label}>
          Starts (Nigeria time)
          <input name="startsAt" type="datetime-local" required className={input} />
        </label>
        <label className={label}>
          Ends (Nigeria time)
          <input name="endsAt" type="datetime-local" required className={input} />
        </label>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">
        The bonus is given as a free bet straight after a qualifying deposit is credited (bank transfer, crypto or card). If the free bet wins, the member keeps the winnings but not
        the stake; it needs the minimum odds and expires after the days you set. That is what stops people taking the bonus and leaving.
      </p>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Start campaign"}
      </button>
    </form>
  );
}

export function EndCampaignButton({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<PromoState>(undefined);
  const [busy, setBusy] = useState(false);
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={busy}
        className="h-8 w-fit rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger disabled:opacity-60"
        onClick={async () => {
          if (!window.confirm("Stop this campaign now? Free bets already given stay valid.")) return;
          setBusy(true);
          setState(await endCampaignAction(id));
          setBusy(false);
          router.refresh();
        }}
      >
        Stop
      </button>
      <Feedback state={state} />
    </span>
  );
}
