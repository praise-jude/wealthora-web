/** Public site configuration. Values come from env with safe defaults for local dev. */
export const site = {
  name: "Wealthora",
  tagline: "Your Gateway to Digital Wealth.",
  description:
    "Earn rewards, explore property investments, manage your digital assets and build your financial future from one secure platform.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "info.wealthora010@gmail.com",
  /** Optional, shown in the support banner, e.g. "24/5" or "Mon–Fri, 8am–8pm". Leave empty to hide. Only state hours you can honour. */
  supportHours: process.env.NEXT_PUBLIC_SUPPORT_HOURS ?? "",
  /** WhatsApp support number, digits only with country code (used for wa.me links). */
  supportWhatsapp: (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "17302532916").replace(/D/g, ""),
  /** Withdrawals above this amount (NGN) require a second approver. */
  withdrawalSecondApproverThreshold: Number(process.env.NEXT_PUBLIC_WITHDRAWAL_APPROVAL_THRESHOLD ?? 2_000_000),
} as const;

/** "17302532916" → "+1 730 253 2916" (US/Canada format; other numbers fall back to +digits). */
export function formatPhone(digits: string): string {
  return digits.length === 11 && digits.startsWith("1") ? `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : `+${digits}`;
}

export const whatsappUrl = (message?: string) => `https://wa.me/${site.supportWhatsapp}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
