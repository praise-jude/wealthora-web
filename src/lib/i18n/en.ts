/**
 * English: the source text for the public pages (home, sign-in, sign-up, header). Every other language file has the same shape
 * (the type is taken from this one), so a missing translation is a type error.
 */
export const en = {
  langName: "English",
  nav: {
    tips: "AI Tips",
    app: "Get the app",
    battle: "Tipster Battle",
    proof: "Our record",
    how: "How it works", matches: "Matches", bonuses: "Bonuses", agent: "Become an agent", responsibly: "Bet responsibly", help: "Help", check: "Check ticket", signIn: "Sign in",
    createAccount: "Create Account", menu: "Menu", language: "Language",
  },
  hero: {
    title: "Back your team. Clear odds, fast payouts.",
    body: "Bet on the matches you follow with a simple bet slip, singles and accumulators, and winnings paid straight into your wallet.",
    cta: "Create Account", matches: "See today's matches", adult: "18+ only", locked: "Odds locked when you bet", payBank: "Bank transfer or crypto", payCard: "Card, bank transfer or crypto",
  },
  slides: {
    newHere: { tag: "NEW HERE?", title: "Back your team in minutes", body: "Create your account, add funds and place your first bet. Odds are locked the moment you bet.", cta: "Create Account" },
    boost: { tag: "ACCUMULATOR BOOST", title: "Up to 25% extra on your accumulator winnings", body: "5 picks or more at odds of 1.20 and above. The more picks, the bigger the boost, shown in your slip before you bet.", cta: "Build an accumulator" },
    cashOut: { tag: "CASH OUT", title: "Seen enough? Cash out early", body: "Settle an open bet for the amount offered while betting on its matches is still open.", cta: "See how it works" },
    codes: { tag: "BOOKING CODES", title: "Share your slip with one code", body: "Turn your picks into a 6-character code. Friends load the same picks into their own slip.", cta: "Get started" },
  },
  sportsTitle: "Pick your sport",
  tipsTitle: "Today's picks",
  how: {
    title: "How Wealthora Bet Works",
    sub: "Five steps from sign-up to payout.",
    steps: ["Create your account", "Add funds to your wallet", "Pick your matches", "Place your bet", "Get paid when you win"],
  },
  matches: {
    title: "Upcoming Matches",
    sub: "Odds can change until your bet is confirmed. Kick-off times are Nigeria time.",
    signUp: "Sign up to bet →",
    empty: "New fixtures are being added. Check back soon.",
  },
  features: {
    title: "Everything on One Slip",
    items: {
      odds: { title: "Clear odds", body: "See the price before you bet. Your odds are locked the moment your bet is confirmed." },
      acca: { title: "Singles and accumulators", body: "Back one result, or combine up to 10 matches on one slip for a bigger return." },
      markets: { title: "Football, basketball and tennis", body: "Match result, double chance, goals, both teams to score, handicaps, correct score and more." },
      payout: { title: "Fast settlement", body: "Winnings go into your wallet as soon as the result is confirmed." },
      wallet: { title: "One simple wallet", body: "Fund it by bank transfer or crypto. Every naira in and out is on your statement." },
      withdraw: { title: "Withdraw your winnings", body: "Request a withdrawal to your own bank account once your identity is verified." },
    },
  },
  rewards: {
    title: "Bonuses With Clear Rules",
    body: "Bonuses and referral rewards sit in a separate Reward wallet, so you always know what is a bonus and what is your own money.",
    items: {
      welcome: { title: "Welcome bonus", body: "New members receive a bonus in their Reward wallet. Terms apply." },
      referral: { title: "Refer a friend", body: "Share your code and earn when your friend verifies and makes a qualifying deposit. Self-referrals are blocked." },
      promo: { title: "Promotions", body: "Time-limited offers with clear rules and end dates." },
    },
  },
  security: {
    title: "Safe and Fair",
    items: {
      account: { title: "Account security", body: "Protected sign-in, with lockouts after repeated failed attempts." },
      kyc: { title: "Age and ID checks", body: "18+ only. Identity is verified before any withdrawal is paid." },
      ledger: { title: "A full statement", body: "Every deposit, stake, win and withdrawal has its own record." },
      payments: { title: "Verified payments", body: "Deposits are credited only after the payment is confirmed." },
      audit: { title: "Audited decisions", body: "Results, payouts and admin actions are logged." },
    },
  },
  faq: {
    title: "Frequently Asked Questions",
    items: [
      { q: "Who can open an account?", a: "Anyone aged 18 or over, where online betting is legal. We check identity before paying withdrawals." },
      { q: "When are my odds fixed?", a: "At the moment your bet is confirmed. If the odds change while you are choosing, we show you the new odds first." },
      { q: "What happens if a match is postponed?", a: "Picks on it are made void. A single bet is refunded, and an accumulator continues on its other picks." },
      { q: "How do I get my winnings?", a: "Winnings are paid into your wallet when the match is settled. You can then request a withdrawal to your own bank account." },
      { q: "Is there a limit on how much I can bet?", a: "Yes. The minimum and maximum stake and the maximum payout are shown on your bet slip." },
    ],
    responsibleStrong: "18+ only. Please bet responsibly.",
    responsibleBody: "Betting can be addictive and you can lose your stake. Bet only what you can afford to lose, never chase losses, and take a break if it stops being fun. Read our",
    responsibleLink: "Responsible Gambling",
    responsibleAfter: "page for help.",
  },
  cta: { title: "Ready for the next round?", body: "Create your account in minutes and place your first bet. 18+ only." },
  agent: {
    eyebrow: "WEALTHORA BET AGENTS",
    title: "Run a Wealthora Bet point in your area",
    body: "Have a shop, a kiosk or a crowd that loves football? Become an agent and earn from every customer you serve. You get your own agent area to run it all from your phone.",
    apply: "Apply to become an agent",
    signInApply: "Already a member? Sign in to apply",
  },
  auth: {
    signInTitle: "Welcome back", signInBody: "Sign in to place bets and manage your wallet.",
    signUpTitle: "Join Wealthora Bet", signUpBody: "Create your account in minutes and place your first bet. 18+ only.",
    fullName: "Full name", namePh: "As shown on your ID", email: "Email", phone: "Phone number",
    phoneHelp: "Nigerian numbers work as written. Outside Nigeria, start with + and your country code (for example +44 7700 900123).",
    password: "Password", passwordHelp: "At least 10 characters. Don't use your name or email.", forgot: "Forgot password?",
    referral: "Referral code", optional: "(optional)",
    adultStrong: "I am 18 years old or older.", adultRest: "I understand my identity and age will be checked before any withdrawal is paid.",
    termsA: "I agree to the", terms: "Terms", termsAnd: "and", privacy: "Privacy policy", termsB: ", and I have read the", risk: "betting risk notice",
    wait: "Please wait…", submitUp: "Create Account", submitIn: "Sign in",
    haveAccount: "Already have an account?", newHere: "New to Wealthora Bet?", createAnAccount: "Create an account",
  },
};

export type Dict = typeof en;
