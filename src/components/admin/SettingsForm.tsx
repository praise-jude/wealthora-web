"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveSettings, type SettingsState } from "@/app/actions/settings";
import { SETTING_DEFS, type Settings } from "@/lib/settings";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const groups = ["Money rules", "Betting limits", "Promotions", "Games", "Agents", "Rewards", "Read & Earn", "Business"] as const;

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
              Bets already placed keep the kind of money they were placed with. Stake and payout limits are under Betting limits above.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="realBettingConfirm" defaultChecked={values.realBetting} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>I hold the betting licence needed to take real-money bets from members.</strong>
            <span className="block text-xs text-muted">Must be ticked to switch real-money betting on. Any demo fixtures still open are cancelled automatically.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="virtualReal" defaultChecked={values.virtualReal} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Real-money virtual games.</strong>
            <span className="block text-xs text-muted">
              On (and Real-money betting on): Virtual Football, Rocket, Mines, Plinko, Dice and Wheel are open, with stakes from the Funding wallet and winnings paid into it. Off:
              the games are closed. Their results come from the site&apos;s own random-number system, which has not been tested by a certification lab; regulators usually require
              that for real-money games.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="virtualRealConfirm" defaultChecked={values.virtualReal} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>My licence covers virtual games with real money.</strong>
            <span className="block text-xs text-muted">Must be ticked to switch real-money virtual games on.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Countries</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketGH" defaultChecked={values.marketGH} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Open Ghana.</strong>
            <span className="block text-xs text-muted">
              Members whose phone number is from Ghana pay in and withdraw in cedis by mobile money, at the rate under Money rules (now ₦{values.fxGhs.toLocaleString("en-US")} per 100). Their wallet stays in naira.
              Needs Flutterwave or Korapay connected for cedis.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketGHConfirm" defaultChecked={values.marketGH} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>I hold the Gaming Commission of Ghana licence to take bets from players in Ghana.</strong>
            <span className="block text-xs text-muted">Must be ticked to open Ghana. Taking bets there without it is against the law.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketKE" defaultChecked={values.marketKE} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Open Kenya.</strong>
            <span className="block text-xs text-muted">
              Members whose phone number is from Kenya pay in and withdraw in shillings by mobile money, at the rate under Money rules (now ₦{values.fxKes.toLocaleString("en-US")} per 100). Their wallet stays in naira.
              Needs Flutterwave or Korapay connected for shillings.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="marketKEConfirm" defaultChecked={values.marketKE} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>I hold the Kenyan Betting Control and Licensing Board (BCLB) licence to take bets from players in Kenya.</strong>
            <span className="block text-xs text-muted">Must be ticked to open Kenya. Taking bets there without it is against the law.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Betting features</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="cashOut" defaultChecked={values.cashOut} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Cash out.</strong>
            <span className="block text-xs text-muted">Members can settle an open bet early for the amount offered, while betting on its matches is still open. The offer is the bet&apos;s fair value less the cash-out margin.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="calTips" defaultChecked={values.calTips} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>AI Tips and Pro use calibrated chances.</strong>
            <span className="block text-xs text-muted">
              The calibration test (started 18 Oct 2026) makes favourites slightly stronger on the match pages. On: AI Tips and Pro use it too, for match-result and
              double-chance picks, from the next morning&apos;s tips. Some picks then cross the 70% Pro line. Switch on only after the prediction report&apos;s
              &quot;Calibration test&quot; shows calibration ahead of the bookmakers over about 100 graded matches. Off: tips use the bookmakers&apos; chances.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="autoLive" defaultChecked={values.autoLive} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Live betting on every covered match.</strong>
            <span className="block text-xs text-muted">
              On: every match in the free-feed leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Championship, Eredivisie, Primeira Liga, Champions
              League) takes live bets from kick-off. Scores come in automatically, prices move with the score and the clock, nearly-decided outcomes are suspended and
              the match settles at full time. Live scores arrive about a minute after TV, so keep the live maximum stake low (Betting limits). Off: you switch live
              betting on per match in Sportsbook (it is still priced automatically).
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="liveVideoMembersOnly" defaultChecked={values.liveVideoMembersOnly} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Live video for depositing members only.</strong>
            <span className="block text-xs text-muted">
              Off: anyone can watch a match&apos;s live stream on its public page (good for bringing visitors). On: only members who have made a deposit can watch, like the big
              bookmakers. Only add streams you have the rights to show (Admin → Sportsbook → the match&apos;s stream link).
            </span>
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          AI Tips Pro: private Telegram channel invite link
          <input name="proTelegramLink" defaultValue={values.proTelegramLink} maxLength={140} className={input} placeholder="https://t.me/+AbCdEf123" autoComplete="off" />
          <span className="text-xs font-normal text-muted">
            Shown only to Pro members. Make a private channel, add your bot as an admin, put its id in TELEGRAM_PRO_CHAT in Vercel (the bot posts the Pro tips there each
            morning) and paste the channel&apos;s invite link here.
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Admin WhatsApp numbers
          <input name="adminWhatsapp" defaultValue={values.adminWhatsapp} maxLength={120} className={input} placeholder="+2348053774667" autoComplete="off" />
          <span className="text-xs font-normal text-muted">
            These numbers get the admin alerts on WhatsApp (deposits and withdrawals to approve, payment and health warnings), through your WhatsApp Cloud API number.
            Separate several with commas. Leave empty to stop. Test it in Admin → System Health.
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Licensed video providers
          <input name="streamHosts" defaultValue={values.streamHosts} maxLength={500} className={input} placeholder="e.g. player.myprovider.com" autoComplete="off" />
          <span className="text-xs font-normal text-muted">
            YouTube, Facebook, Twitch, Vimeo, Dailymotion and Kick links always work. Add the player address of a provider you have a streaming deal with (separate several
            with commas) and its links will be accepted in the stream box too.
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="apiSales" defaultChecked={values.apiSales} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Sell developer API plans.</strong>
            <span className="block text-xs text-muted">
              Lets businesses buy the paid AI Tips API plans (Dashboard → Developer API). Tick only once your football data providers&apos; terms allow reselling predictions built on
              their data (a paid data plan usually does). The free branded widget and the approved bills API don&apos;t need this.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="billsKyc" defaultChecked={values.billsKyc} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Airtime &amp; Bills only with verified ID (KYC).</strong>
            <span className="block text-xs text-muted">
              Members must have their identity verified before they can pay bills. Recommended if &quot;Deposits to stake before paying bills&quot; is low or 0, so a stolen card
              or someone else&apos;s money can&apos;t be turned straight into airtime and tokens.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="transfersWhilePaused" defaultChecked={values.transfersWhilePaused} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Send money between members while betting is paused.</strong>
            <span className="block text-xs text-muted">
              Wallet-to-wallet transfers are always on while real-money betting is on. Tick this to allow them while betting is off too. Moving money between people can count
              as a payment service, so check with your lawyer or payment provider first. The transfer limits below, two-step codes and the rule that deposits must be played
              through still apply.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="accaBoost" defaultChecked={values.accaBoost} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Accumulator boost.</strong>
            <span className="block text-xs text-muted">Extra winnings on accumulators: 5 picks +5%, 6 +8%, 7 +10%, 8 +15%, 9 +20%, 10 +25%. Only picks at odds of 1.20 or more count. The boost is paid on winnings, never on the stake.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="instantPayouts" defaultChecked={values.instantPayouts} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Instant payouts.</strong>
            <span className="block text-xs text-muted">
              Approved bank withdrawals up to the &quot;Instant payouts up to&quot; amount are sent through Paystack straight away, after the bank confirms the account name matches.
              Needs Paystack connected with transfers enabled and transfer OTP switched off.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="missions" defaultChecked={values.missions} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Daily missions.</strong>
            <span className="block text-xs text-muted">Members complete small tasks (3 bets today, a 5-pick accumulator, a 5-day streak…) for ₦100–₦300 free bets, or play money while real money is off.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="accaInsurance" defaultChecked={values.accaInsurance} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Acca insurance.</strong>
            <span className="block text-xs text-muted">
              If exactly one pick in an accumulator loses, the stake comes back as a free bet (up to the cap under Promotions). Needs the number of picks set there, each at odds of
              1.20 or more. Not for free bets or agents&apos; counter bets.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-lg border border-line p-5">
        <legend className="px-2 text-sm font-bold">Admin security</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="adminTwoStep" defaultChecked={values.adminTwoStep} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Require two-step login for every admin.</strong>
            <span className="block text-xs text-muted">Admins who haven&apos;t set it up are sent to their Settings page to do so before they can open the Admin Centre. Set it up on your own account first.</span>
          </span>
        </label>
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
