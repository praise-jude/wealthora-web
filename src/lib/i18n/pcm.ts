import type { Dict } from "./en";

/** Nigerian Pidgin. Machine-drafted: have a fluent speaker check it before relying on it. */
export const pcm: Dict = {
  langName: "Pidgin",
  nav: {
    tips: "AI Tips",
    app: "Get the app",
    battle: "Tipster Battle",
    proof: "Our record",
    how: "How e dey work", matches: "Matches", bonuses: "Bonus", agent: "Become agent", responsibly: "Bet with sense", check: "Check Ticket", help: "Help", signIn: "Sign in",
    createAccount: "Open Account", menu: "Menu", language: "Language",
  },
  hero: {
    title: "Back your team. Clear odds, quick payment.",
    body: "Bet for the matches wey you dey follow with simple bet slip, single and accumulator, and your winnings go enter your wallet sharp sharp.",
    cta: "Open Account", matches: "See today matches", adult: "Na only 18+", locked: "Your odds no go change once you bet", payBank: "Bank transfer or crypto", payCard: "Card, bank transfer or crypto",
  },
  slides: {
    newHere: { tag: "YOU NEW HERE?", title: "Back your team sharp sharp", body: "Open your account, put money and place your first bet. Your odds go lock the moment you bet.", cta: "Open Account" },
    boost: { tag: "ACCUMULATOR BOOST", title: "Reach 25% extra for your accumulator winnings", body: "5 picks or more wey get odds of 1.20 and above. The more picks, the bigger the boost, and e go show for your slip before you bet.", cta: "Build accumulator" },
    cashOut: { tag: "CASH OUT", title: "You don see enough? Cash out early", body: "Settle open bet for the amount wey dem offer while betting for im matches still dey open.", cta: "See how e dey work" },
    codes: { tag: "BOOKING CODE", title: "Share your slip with one code", body: "Turn your picks to 6-character code. Your friends fit load the same picks for their own slip.", cta: "Start now" },
  },
  sportsTitle: "Choose your sport",
  tipsTitle: "Today picks",
  how: {
    title: "How Wealthora Bet dey work",
    sub: "Five steps from sign-up reach payment.",
    steps: ["Open your account", "Put money for your wallet", "Choose your matches", "Place your bet", "Collect your money when you win"],
  },
  matches: {
    title: "Matches wey dey come",
    sub: "Odds fit change until dem confirm your bet. Kick-off time na Nigeria time.",
    signUp: "Sign up make you bet →",
    empty: "We dey add new matches. Check back soon.",
  },
  features: {
    title: "Everything for one slip",
    items: {
      odds: { title: "Clear odds", body: "You go see the price before you bet. Once dem confirm your bet, your odds don lock." },
      acca: { title: "Single and accumulator", body: "Back one result, or join reach 10 matches for one slip make the money big." },
      markets: { title: "Football, basketball and tennis", body: "Match result, double chance, goals, both teams to score, handicap, correct score and more." },
      payout: { title: "Quick settlement", body: "Your winnings go enter your wallet as soon as dem confirm the result." },
      wallet: { title: "One simple wallet", body: "Fund am with bank transfer or crypto. Every naira wey enter and comot dey your statement." },
      withdraw: { title: "Withdraw your winnings", body: "Ask for withdrawal go your own bank account once dem don check your ID." },
    },
  },
  rewards: {
    title: "Bonus wey get clear rules",
    body: "Bonus and referral reward dey inside separate Reward wallet, so you go always know which one be bonus and which one be your own money.",
    items: {
      welcome: { title: "Welcome bonus", body: "New members dey get bonus for their Reward wallet. Terms apply." },
      referral: { title: "Bring your friend", body: "Share your code and collect when your friend verify and deposit. You no fit refer yourself." },
      promo: { title: "Promotions", body: "Offers wey get time limit, with clear rules and end date." },
    },
  },
  security: {
    title: "Safe and fair",
    items: {
      account: { title: "Account security", body: "Strong sign-in. Dem go lock am if person try wrong password too many times." },
      kyc: { title: "Age and ID check", body: "Na only 18+. Dem go check your ID before any withdrawal." },
      ledger: { title: "Full statement", body: "Every deposit, stake, win and withdrawal get im own record." },
      payments: { title: "Payments wey dem confirm", body: "Dem go only add deposit after dem confirm the payment." },
      audit: { title: "Decisions wey dem record", body: "Results, payouts and wetin admin do, all dey for record." },
    },
  },
  faq: {
    title: "Questions wey people dey ask",
    items: [
      { q: "Who fit open account?", a: "Anybody wey don reach 18 years, for place wey online betting legal. We go check your ID before we pay withdrawal." },
      { q: "When my odds go fix?", a: "The moment dem confirm your bet. If odds change while you dey choose, we go first show you the new odds." },
      { q: "Wetin go happen if dem shift match?", a: "Picks for that match go cancel. Single bet go get refund, accumulator go continue with the other picks." },
      { q: "How I go collect my winnings?", a: "Your winnings go enter your wallet once dem settle the match. After that, you fit ask for withdrawal go your own bank account." },
      { q: "Limit dey for how much I fit bet?", a: "Yes. The smallest and biggest stake and the maximum payout dey show for your bet slip." },
    ],
    responsibleStrong: "Na only 18+. Abeg bet with sense.",
    responsibleBody: "Betting fit hook person and you fit lose your money. Bet only wetin you fit afford to lose, no chase your loss, and rest if e no sweet you again. Read our",
    responsibleLink: "Responsible Gambling",
    responsibleAfter: "page for help.",
  },
  cta: { title: "You ready?", body: "Open your account sharp sharp and place your first bet. Na only 18+." },
  agent: {
    eyebrow: "WEALTHORA BET AGENTS",
    title: "Run Wealthora Bet point for your area",
    body: "You get shop, kiosk or people wey like football? Become agent make you dey earn from every customer wey you serve. You go get your own agent area to run everything from your phone.",
    apply: "Apply to become agent",
    signInApply: "You don already join? Sign in to apply",
  },
  auth: {
    signInTitle: "Welcome back", signInBody: "Sign in make you place bet and manage your wallet.",
    signUpTitle: "Join Wealthora Bet", signUpBody: "Open your account sharp sharp and place your first bet. Na only 18+.",
    fullName: "Full name", namePh: "As e dey for your ID", email: "Email", phone: "Phone number",
    phoneHelp: "Nigerian number go work as e be. If you dey outside Nigeria, start with + and your country code (like +44 7700 900123).",
    password: "Password", passwordHelp: "At least 10 characters. No use your name or email.", forgot: "You forget password?",
    referral: "Referral code", optional: "(if you get am)",
    adultStrong: "I don reach 18 years or pass.", adultRest: "I understand say dem go check my ID and age before any withdrawal.",
    termsA: "I agree to the", terms: "Terms", termsAnd: "and", privacy: "Privacy policy", termsB: ", and I don read the", risk: "betting risk notice",
    wait: "Abeg wait…", submitUp: "Open Account", submitIn: "Sign in",
    haveAccount: "You get account already?", newHere: "You new for Wealthora Bet?", createAnAccount: "Open account",
  },
};
