/** Public site configuration. Values come from env with safe defaults for local dev. */
export const site = {
  name: "Wealthora Bet",
  tagline: "Back your team. Clear odds, fast payouts.",
  description: "Bet on football and more with clear odds, a simple bet slip and fast results. 18+ only. Please bet responsibly.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "info.wealthora010@gmail.com",
  /** Optional, shown in the support banner, e.g. "24/5" or "Mon–Fri, 8am–8pm". Leave empty to hide. Only state hours you can honour. */
  supportHours: process.env.NEXT_PUBLIC_SUPPORT_HOURS ?? "",
  /** WhatsApp support number, digits only with country code (used for wa.me links). */
  supportWhatsapp: (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "17302532916").replace(/\D/g, ""),
} as const;

/** "17302532916" → "+1 730 253 2916" (US/Canada format; other numbers fall back to +digits). */
export function formatPhone(digits: string): string {
  return digits.length === 11 && digits.startsWith("1") ? `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : `+${digits}`;
}

export const whatsappUrl = (message?: string) => `https://wa.me/${site.supportWhatsapp}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
