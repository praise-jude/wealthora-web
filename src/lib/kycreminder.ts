/** The automatic KYC reminder's settings (Admin → Notifications), shared by the admin form and the daily job. */
export type KycReminder = { on: boolean; days: number; max: number; email: boolean; title: string; body: string };

export const KYC_TITLE = "Finish your KYC to unlock withdrawals";
export const KYC_BODY =
  "Your account isn't verified yet, so you can't withdraw your winnings. Open Profile → Verify your identity, add your ID details and send it. Once it's approved you can withdraw. We will never ask for your password or codes.";

export const KYC_REMINDER_DEFAULT: KycReminder = { on: false, days: 3, max: 5, email: true, title: KYC_TITLE, body: KYC_BODY };

/** Settings as saved (or sent by the form), kept inside sensible limits. */
export function cleanKycReminder(v: Partial<Record<keyof KycReminder, unknown>>): KycReminder {
  const num = (x: unknown, lo: number, hi: number, d: number) => (Number.isInteger(Number(x)) ? Math.min(hi, Math.max(lo, Number(x))) : d);
  const txt = (x: unknown, n: number, d: string) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : d);
  return {
    on: v.on === true,
    days: num(v.days, 1, 30, KYC_REMINDER_DEFAULT.days),
    max: num(v.max, 1, 20, KYC_REMINDER_DEFAULT.max),
    email: v.email !== false,
    title: txt(v.title, 150, KYC_TITLE),
    body: txt(v.body, 900, KYC_BODY),
  };
}
