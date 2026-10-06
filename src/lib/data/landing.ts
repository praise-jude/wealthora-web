/** Marketing copy for the public landing page. Upcoming matches come from the database (server/betting.ts). */

export const steps = ["Create your account", "Add funds to your wallet", "Pick your matches", "Place your bet", "Get paid when you win"];

export const features = [
  { key: "odds", title: "Clear odds", body: "See the price before you bet. Your odds are locked the moment your bet is confirmed." },
  { key: "acca", title: "Singles and accumulators", body: "Back one result, or combine up to 10 matches on one slip for a bigger return." },
  { key: "markets", title: "Football, basketball and tennis", body: "Match result, double chance, goals, both teams to score, handicaps, correct score and more." },
  { key: "payout", title: "Fast settlement", body: "Winnings go into your wallet as soon as the result is confirmed." },
  { key: "wallet", title: "One simple wallet", body: "Deposit by card, bank transfer or crypto. Every naira in and out is on your statement." },
  { key: "withdraw", title: "Withdraw your winnings", body: "Request a withdrawal to your own bank account once your identity is verified." },
] as const;

export const rewards = [
  { key: "welcome", title: "Welcome bonus", body: "New members receive a bonus in their Reward wallet. Terms apply." },
  { key: "referral", title: "Refer a friend", body: "Share your code and earn when your friend verifies and makes a qualifying deposit. Self-referrals are blocked." },
  { key: "promo", title: "Promotions", body: "Time-limited offers with clear rules and end dates." },
] as const;

export const security = [
  { key: "account", title: "Account security", body: "Protected sign-in, with lockouts after repeated failed attempts." },
  { key: "kyc", title: "Age and ID checks", body: "18+ only. Identity is verified before any withdrawal is paid." },
  { key: "ledger", title: "A full statement", body: "Every deposit, stake, win and withdrawal has its own record." },
  { key: "payments", title: "Verified payments", body: "Deposits are credited only after the payment is confirmed." },
  { key: "audit", title: "Audited decisions", body: "Results, payouts and admin actions are logged." },
] as const;

export const faq = [
  { q: "Who can open an account?", a: "Anyone aged 18 or over, where online betting is legal. We check identity before paying withdrawals." },
  { q: "When are my odds fixed?", a: "At the moment your bet is confirmed. If the odds change while you are choosing, we show you the new odds first." },
  { q: "What happens if a match is postponed?", a: "Picks on it are made void. A single bet is refunded, and an accumulator continues on its other picks." },
  { q: "How do I get my winnings?", a: "Winnings are paid into your wallet when the match is settled. You can then request a withdrawal to your own bank account." },
  { q: "Is there a limit on how much I can bet?", a: "Yes. The minimum and maximum stake and the maximum payout are shown on your bet slip." },
];
