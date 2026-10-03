export type CurrencyCode = "NGN" | "USD" | "GBP" | "EUR";

const locales: Record<CurrencyCode, string> = {
  NGN: "en-NG",
  USD: "en-US",
  GBP: "en-GB",
  EUR: "en-IE",
};

export function formatMoney(amount: number, currency: CurrencyCode = "NGN", fractionDigits = 0): string {
  return new Intl.NumberFormat(locales[currency], {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

/** Signed amount with a true minus sign, e.g. "+₦500,000" / "−₦300,000". */
export function formatSigned(amount: number, currency: CurrencyCode = "NGN"): string {
  const abs = formatMoney(Math.abs(amount), currency);
  return amount < 0 ? `−${abs}` : `+${abs}`;
}

/** "₦2.84B", "₦612M", "₦38.2M" */
export function formatCompactMoney(amount: number, currency: CurrencyCode = "NGN"): string {
  return new Intl.NumberFormat(locales[currency], { style: "currency", currency, notation: "compact", maximumFractionDigits: 2 }).format(amount);
}

export const APP_TIMEZONE = process.env.NEXT_PUBLIC_APP_TIMEZONE ?? "Africa/Lagos";

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE });

/** "Today", "Yesterday", or "Sep 29" in the app's timezone. */
export function formatDayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: APP_TIMEZONE });
}

/** "09:42" in the app's timezone. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: APP_TIMEZONE });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE });
}

/** "19h ago", "3d ago", "12m ago" */
export function timeAgo(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 48) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
