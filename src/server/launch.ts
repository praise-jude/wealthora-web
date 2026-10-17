import "server-only";
import { tableName } from "./appwrite";
import { assistantReady } from "./assistant";
import { billsProvider } from "./bills";
import { engineModes } from "./engine";
import { idCheckEnabled } from "./idcheck";
import { mailConfigured } from "./mail";
import { paybetaEnabled, paybetaIsTest } from "./paybeta";
import { getSettings } from "./settings";
import { smsConfigured } from "./sms";
import { sql } from "./sql";
import { site } from "@/lib/site";

/**
 * Launch checklist (Admin → System Health): everything a real-money launch needs, each green or red with what to do. Reads the
 * server environment and settings only (plus two small counts), never changes anything.
 */
export type Check = { name: string; ok: boolean; must: boolean; detail: string };

export async function launchChecklist(): Promise<Check[]> {
  const cfg = await getSettings();
  const env = (k: string) => Boolean(process.env[k]?.trim());
  const [modes, owner] = await Promise.all([
    engineModes().catch(() => ({ value: "on", weight: "20" })),
    // Money in each owner/admin wallet (often test credits): should be zero, or real, before members join.
    sql<{ name: string; email: string; n: number }>(
      `SELECT u.name, u.email, COALESCE(SUM(l.amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} l JOIN ${tableName("users")} u ON u.id = l.user_id
        WHERE u.role <> 'user' AND l.wallet = 'funding' AND (l.status = 'completed' OR (l.amount < 0 AND l.status IN ('pending', 'processing')))
        GROUP BY u.id, u.name, u.email HAVING COALESCE(SUM(l.amount), 0) <> 0 ORDER BY n DESC`,
      [],
    ).then((r) => r.rows.map((x) => ({ name: x.name, email: x.email, n: Number(x.n) }))).catch(() => [] as { name: string; email: string; n: number }[]),
  ]);
  const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  return [
    // A switch the owner controls, not a fault: shown as On / Off (never red).
    { name: cfg.realBetting ? "Real-money betting: On" : "Real-money betting: Off", ok: cfg.realBetting, must: false, detail: cfg.realBetting ? "Members can bet with real money." : "Switched off. Turn it on in Admin → Settings on launch day (needs your licence confirmation)." },
    // Waiting on Paystack's approval, not a fault: shown as On / Off (bank transfer and crypto deposits work meanwhile).
    { name: env("PAYSTACK_SECRET_KEY") ? "Card deposits (Paystack): On" : "Card deposits (Paystack): Off", ok: env("PAYSTACK_SECRET_KEY"), must: false, detail: env("PAYSTACK_SECRET_KEY") ? "Paystack key set." : "Waiting for Paystack's approval; bank-transfer and crypto deposits work meanwhile. Then add PAYSTACK_SECRET_KEY in Vercel and set the webhook to /api/webhooks/paystack." },
    { name: "Airtime & Bills (Paybeta live)", ok: billsProvider() === "paybeta" && !paybetaIsTest(), must: false, detail: billsProvider() === "paybeta" ? (paybetaIsTest() ? "Sandbox key only." : "Live key in use.") : paybetaEnabled() ? "Sandbox key: put the live key in PAYBETA_API_KEY." : "Not set up." },
    { name: "Identity checks (Dojah / Smile ID NIN/BVN)", ok: idCheckEnabled(), must: false, detail: idCheckEnabled() ? "Automatic NIN/BVN checks on." : "Add DOJAH_APP_ID and DOJAH_SECRET_KEY (or SMILE_PARTNER_ID and SMILE_API_KEY) in Vercel for automatic KYC; until then every ID is checked by hand." },
    { name: "Site address", ok: site.url === "https://www.wealthorabet.com", must: true, detail: `Links point to ${site.url}.${site.url === "https://www.wealthorabet.com" ? "" : " Set NEXT_PUBLIC_SITE_URL=https://www.wealthorabet.com in Vercel."}` },
    { name: "Encryption key (SECRETS_KEY)", ok: env("SECRETS_KEY"), must: true, detail: env("SECRETS_KEY") ? "Set." : "Add SECRETS_KEY in Vercel so two-step secrets are encrypted." },
    { name: "Daily jobs (CRON_SECRET)", ok: env("CRON_SECRET"), must: false, detail: env("CRON_SECRET") ? "Set: payouts and settling also run from the daily cron." : "Optional: add CRON_SECRET so weekly payouts don't depend on visits." },
    { name: "Football odds and results feed", ok: env("ODDS_API_KEY") && env("FOOTBALL_DATA_KEY"), must: true, detail: env("ODDS_API_KEY") && env("FOOTBALL_DATA_KEY") ? "Odds and results keys set. For real betting at scale, a paid licensed feed is better." : "Add ODDS_API_KEY and FOOTBALL_DATA_KEY in Vercel." },
    { name: "Email (receipts, password resets)", ok: mailConfigured(), must: true, detail: mailConfigured() ? "Outgoing email works." : "Set the SMTP / mail settings in Vercel: members can't reset passwords without email." },
    { name: "SMS (Termii)", ok: smsConfigured(), must: false, detail: smsConfigured() ? "Configured. Until Termii approves your sender ID, texts go out from Termii numbers automatically. Test it in System Health." : "Optional: add TERMII_API_KEY (a sender ID is optional: without one, texts come from Termii numbers)." },
    { name: "Admin alerts (Telegram)", ok: env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_ADMIN_CHAT_ID"), must: true, detail: env("TELEGRAM_ADMIN_CHAT_ID") ? "Alerts go to your Telegram admin chat." : "Set TELEGRAM_ADMIN_CHAT_ID so withdrawals and problems reach you." },
    { name: "AI (tips reasons, Ask Wealthora)", ok: assistantReady(), must: false, detail: assistantReady() ? "An AI key is connected." : "Optional: add GROQ_API_KEY (or Gemini / Claude)." },
    { name: "Prediction engine on Auto", ok: modes.weight === "auto", must: false, detail: modes.weight === "auto" ? "The model's share follows the graded record." : `Model share is fixed at ${modes.weight}%: set it to Auto in Admin → Developer API → Prediction engine.` },
    {
      name: "Owner test money cleared", ok: !owner.some((o) => o.n > 0), must: true,
      detail: owner.some((o) => o.n > 0)
        ? `Still in admin wallets: ${owner.filter((o) => o.n > 0).map((o) => `${o.name} (${o.email}) ${naira(o.n)}`).join(" · ")}. Remove it in Admin → Wallets → Adjust (Remove money) before members join.`
        : "No money in admin wallets.",
    },
    { name: "Maintenance mode off", ok: !cfg.maintenanceMode, must: true, detail: cfg.maintenanceMode ? "Members see the 'back soon' page: switch it off in Admin → Settings." : "Off." },
  ];
}
