"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveSettings, type SettingsState } from "@/app/actions/settings";
import { SETTING_DEFS, type Settings } from "@/lib/settings";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const groups = ["Money rules", "Rewards", "Read & Earn"] as const;

/** Edit the platform rules. Only a super admin reaches this screen; the server re-checks everything on save. */
export function SettingsForm({ values }: { values: Settings }) {
  const [state, onSubmit, pending] = useFormAction<SettingsState>(saveSettings);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}

      {groups.map((g) => (
        <fieldset key={g} className="m-0 flex min-w-0 flex-col gap-4 rounded-lg border border-line p-5">
          <legend className="px-2 text-sm font-bold">{g}</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-5">
            {SETTING_DEFS.filter((d) => d.group === g).map((d) => (
              <label key={d.key} className="flex flex-col gap-1.5 text-sm font-semibold">
                {d.label}
                <div className="flex items-center gap-2">
                  {d.unit === "₦" && <span className="text-muted">₦</span>}
                  <input name={d.key} inputMode="numeric" required defaultValue={String(values[d.key])} className={input} />
                  {d.unit !== "₦" && <span className="text-xs font-normal text-muted">{d.unit}</span>}
                </div>
                <span className="text-xs font-normal leading-relaxed text-muted">{d.help}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Sign-ups</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="signupsOpen" defaultChecked={values.signupsOpen} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Allow new members to create accounts.</strong>
            <span className="block text-xs text-muted">Turn off to pause registrations (existing members are not affected).</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="cryptoTwoApprovers" defaultChecked={values.cryptoTwoApprovers} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Require a second approver for large crypto credits.</strong>
            <span className="block text-xs text-muted">Off: one admin can verify and credit any crypto deposit. On: credits above the second-approver threshold need two different admins. Withdrawals always follow the threshold.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Betting</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="realBetting" defaultChecked={values.realBetting} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Real-money betting.</strong>
            <span className="block text-xs text-muted">
              On: stakes are taken from each member&apos;s Funding wallet and winnings are paid into it, so you owe every winning bet in real money. Off: members bet with demo (play) money only.
              Bets already placed keep the kind of money they were placed with. Stakes are ₦100 to ₦5,000 and one bet pays at most ₦1,000,000.
            </span>
          </span>
        </label>
        {!values.realBetting && (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="realBettingConfirm" className="mt-1 size-4 accent-orange" />
            <span>
              <strong>I hold the betting licence needed to take real-money bets from members.</strong>
              <span className="block text-xs text-muted">Needed only when switching real-money betting on. Cancel any demo fixtures first.</span>
            </span>
          </label>
        )}
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-4 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Site notices</legend>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Notice bar across the site (leave empty for none)
          <input name="bannerText" defaultValue={values.bannerText} maxLength={300} className={input} placeholder="e.g. Weekend fixtures are now open" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Notice style
          <select name="bannerLevel" defaultValue={values.bannerLevel} className={input}>
            <option value="info">Information (blue)</option>
            <option value="warning">Warning (orange)</option>
          </select>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="maintenanceMode" defaultChecked={values.maintenanceMode} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Maintenance mode.</strong>
            <span className="block text-xs text-muted">Members see a &quot;back soon&quot; page and can&apos;t sign up or move money. Admins keep working, and payments already on their way are still recorded.</span>
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Message members see during maintenance
          <textarea name="maintenanceMessage" defaultValue={values.maintenanceMessage} maxLength={300} rows={2} className={`${input} h-auto py-2`} placeholder="We are making improvements and will be back shortly." />
        </label>
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Reason for this change <span className="font-normal text-muted">(stored in the audit log)</span>
        <input name="reason" required minLength={5} maxLength={300} className={input} placeholder="e.g. Raised the second-approver limit after board approval" />
      </label>
      <button type="submit" disabled={pending} className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Save rules"}
      </button>
    </form>
  );
}
