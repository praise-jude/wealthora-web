/** Marketing copy for the public landing page. Property listings come from the database (server/queries/landing.ts). */

export const heroBars = [30, 42, 38, 50, 47, 58, 55, 66, 72, 80];

export const steps = [
  "Create your account",
  "Complete verification",
  "Earn eligible rewards",
  "Explore opportunities",
  "Fund your wallet",
  "Invest where eligible",
  "Track your portfolio",
];

export const ecosystem = [
  { key: "earn", title: "Earn", body: "Collect eligible rewards from promotions and bonuses." },
  { key: "refer", title: "Refer", body: "Share your code. Earn when referrals verify and qualify." },
  { key: "read", title: "Read", body: "Read approved articles in full to earn Read & Earn rewards." },
  { key: "invest", title: "Invest", body: "Buy units in vetted property offerings once verified." },
  { key: "manage", title: "Manage", body: "Track wallets, investments and distributions in one place." },
  { key: "withdraw", title: "Withdraw", body: "Move funds to your bank or crypto wallet after review." },
] as const;

export const rewards = [
  { key: "referral", title: "Referral rewards", body: "Paid after your referral verifies and completes a qualifying action. Self-referrals are blocked." },
  { key: "read", title: "Read & Earn", body: "Rewards for genuine reading — duration and scroll completion verified, with daily limits." },
  { key: "promo", title: "Promotional rewards", body: "Time-limited campaigns with clear eligibility and expiry dates." },
] as const;

export const security = [
  { key: "account", title: "Account security", body: "2FA, device monitoring and brute-force protection." },
  { key: "kyc", title: "KYC", body: "Identity checks before investment and withdrawal." },
  { key: "monitoring", title: "Monitoring", body: "Transactions screened for fraud and anomalies." },
  { key: "payments", title: "Secure payments", body: "Server-verified payments with signed webhooks." },
  { key: "audit", title: "Audit trails", body: "Every financial change has an immutable record." },
] as const;

export const faq = [
  { q: "Are returns guaranteed?", a: "No. Projected and target returns are estimates. Property investments can lose value." },
  { q: "Why do I need to verify my identity?", a: "KYC is required by law for investments and withdrawals, and protects your account from fraud." },
  { q: "Can I withdraw my rewards?", a: "Yes, once they are approved and above the minimum withdrawal threshold for your country." },
  { q: "Which currencies are supported?", a: "NGN, USD, GBP and EUR, plus BTC, ETH, USDT and USDC deposits where available." },
];
