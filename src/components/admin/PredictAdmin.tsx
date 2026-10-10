"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createRoundAction, roundCommand, type PredictState } from "@/app/actions/predict";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

function Feedback({ state }: { state: PredictState }) {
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

/** Start a round: title, prize, optional amount paid into winners' Reward wallets, and 5–15 football matches. */
export function NewRoundForm({ matches }: { matches: { id: string; label: string; kickoff: string }[] }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<PredictState>(createRoundAction);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Feedback state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
        <label className={label}>
          Title
          <input name="title" required minLength={3} maxLength={80} placeholder="Weekend Predictor, week 1" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Prize (shown to members)
          <input name="prize" required minLength={2} maxLength={120} placeholder="₦50,000 to the top scorer" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Amount to pay winners, ₦ (optional)
          <input name="prizeAmount" inputMode="numeric" placeholder="50000" className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Pay the prize as
          <select name="prizeType" defaultValue="reward" className={input}>
            <option value="reward">Reward wallet money</option>
            <option value="airtime">Airtime (winners claim it under Rewards; paid from VTpass)</option>
          </select>
        </label>
        <label className={label}>
          Sponsor (optional, shown on the round)
          <input name="sponsor" maxLength={60} placeholder="e.g. Royal Inventra" className={input} autoComplete="off" />
        </label>
      </div>
      <fieldset className="m-0 flex flex-col gap-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-semibold">Jackpot pool (optional, real money)</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
          <label className={label}>
            Entry fee, ₦ (empty = free)
            <input name="entryFee" inputMode="numeric" placeholder="200" className={input} autoComplete="off" />
          </label>
          <label className={label}>
            House cut, % (0 to 50)
            <input name="housePct" inputMode="numeric" placeholder="10" className={input} autoComplete="off" />
          </label>
          <label className={label}>
            Guaranteed pool, ₦
            <input name="guarantee" inputMode="numeric" placeholder="100000" className={input} autoComplete="off" />
          </label>
        </div>
        <p className="m-0 text-xs text-muted">
          With an entry fee, members pay it from their wallet with their first picks. The pool is every fee less your cut, or the guaranteed amount if that is more, and
          the top scorers share it in their wallets. You pay the difference when the guarantee is higher. Cancelling refunds every fee.
        </p>
      </fieldset>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-xs font-semibold">Matches ({count} chosen, 5 to 15). Football only, at least 30 minutes before kick-off.</legend>
        {matches.length === 0 ? (
          <p className="m-0 text-sm text-muted">No football matches are open far enough ahead. Add fixtures first.</p>
        ) : (
          <div className="grid max-h-80 grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-x-4 gap-y-1.5 overflow-y-auto rounded-lg border border-line p-3">
            {matches.map((m) => (
              <label key={m.id} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="match" value={m.id} className="mt-0.5 size-4 accent-orange" onChange={(e) => setCount((c) => c + (e.target.checked ? 1 : -1))} />
                <span>
                  {m.label}
                  <span className="block text-xs text-muted">{m.kickoff}</span>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <p className="m-0 text-xs text-muted">
        With an amount, &quot;Pay prize&quot; splits it equally between the top scorers once every match has a result, into their Reward wallets. Without one, the prize is only
        described and you hand it over yourself.
      </p>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Starting…" : "Start the round"}
      </button>
    </form>
  );
}

export function RoundButtons({ id, canPay, canCancel }: { id: string; canPay: boolean; canCancel: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<PredictState>(undefined);
  const [busy, setBusy] = useState(false);
  async function run(cmd: "pay" | "cancel") {
    if (cmd === "cancel" && !window.confirm("Cancel this round? Nobody can win it after this, and any entry fees are refunded.")) return;
    if (cmd === "pay" && !window.confirm("Pay the prize now? It goes straight into the winners' wallets and can't be undone.")) return;
    setBusy(true);
    setState(await roundCommand(id, cmd));
    setBusy(false);
    router.refresh();
  }
  if (!canPay && !canCancel) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {canPay && (
          <button type="button" disabled={busy} onClick={() => run("pay")} className="h-9 rounded-md bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
            Pay prize
          </button>
        )}
        {canCancel && (
          <button type="button" disabled={busy} onClick={() => run("cancel")} className="h-9 rounded-md border border-line px-4 text-xs font-semibold text-ink hover:border-danger hover:text-danger disabled:opacity-60">
            Cancel round
          </button>
        )}
      </div>
      <Feedback state={state} />
    </div>
  );
}
