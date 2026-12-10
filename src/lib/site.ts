/** Public site configuration. Values come from env with safe defaults for local dev. */
export const site = {
  name: "Wealthora Bet",
  tagline: "Back your team. Clear odds, fast payouts.",
  description: "Bet on football in Nigeria with live in-play odds, free AI football tips and fast naira withdrawals. Premier League, Champions League, Europa League and more. 18+ only. Please bet responsibly.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@wealthorabet.com",
  /** Optional, shown in the support banner, e.g. "24/5" or "Mon–Fri, 8am–8pm". Leave empty to hide. Only state hours you can honour. */
  supportHours: process.env.NEXT_PUBLIC_SUPPORT_HOURS ?? "",
  /** Support phone number for calls and WhatsApp (the same line), digits only with country code (used for wa.me and tel: links). */
  supportWhatsapp: "2348053774667",
  /** Public Telegram channel with the daily AI tips (the bot posts there by itself). */
  telegramChannel: "https://t.me/wealthorabet",
  /** X (Twitter) account. */
  xHandle: "wealthorabet",
  xUrl: "https://x.com/wealthorabet",
} as const;

/** "2348053774667" → "+234 805 377 4667" (Nigerian and US/Canada formats; other numbers fall back to +digits). */
/** The staging (test) copy of the site: shows a banner, is hidden from search engines and holds only test data. */
export const isStaging = process.env.NEXT_PUBLIC_APP_ENV === "staging";

export function formatPhone(digits: string): string {
  if (digits.length === 13 && digits.startsWith("234")) return `+234 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  return digits.length === 11 && digits.startsWith("1") ? `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : `+${digits}`;
}
/** Tap-to-call link for the support line. */
export const callUrl = () => `tel:+${site.supportWhatsapp}`;

export const whatsappUrl = (message?: string) => `https://wa.me/${site.supportWhatsapp}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
