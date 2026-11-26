/** Wealthora developer API products and plans (shared by the dashboard, admin, the docs and the API itself). Prices in kobo, per 30 days. */
export type ApiPlan = { key: string; name: string; price: number; perDay: number; blurb: string };

/**
 * Products sold by subscription. Each has its own plans and is put on sale (or taken off) in Admin → Developer API.
 * "tips" is the original AI Tips plan (kept in api_accounts.plan with the keys "starter" / "pro"); the others are in api_subs.
 * Messaging and bills aren't subscriptions: an admin approves the business and each message or payment is paid from its wallet.
 */
export type ProductKey = "tips" | "analytics" | "ai" | "markets" | "sports" | "betmath" | "tgbot" | "lookup" | "previews" | "vtustore" | "odds" | "rankings" | "slipcheck" | "contests" | "nuban" | "receipts" | "pictures" | "ngdata";
export type ApiProduct = { key: ProductKey; name: string; tagline: string; plans: ApiPlan[]; needs: string };

const plan = (key: string, name: string, naira: number, perDay: number, blurb: string): ApiPlan => ({ key, name, price: naira * 100, perDay, blurb });

export const API_PRODUCTS: ApiProduct[] = [
  {
    key: "tips", name: "AI Tips & Predictions", tagline: "Daily AI football tips, full match predictions, value picks and our graded record.",
    needs: "Football data licence that allows reselling predictions.",
    plans: [
      plan("starter", "Starter", 5_000, 1_000, "Daily AI tips, match predictions and the record. 1,000 calls a day."),
      plan("pro", "Pro", 15_000, 10_000, "Everything in Starter with 10,000 calls a day, for apps and busy bots."),
    ],
  },
  {
    key: "analytics", name: "Football Analytics", tagline: "Team attack and defence ratings, form, home advantage, and any match's chances in every market.",
    needs: "Football results licence that allows commercial use.",
    plans: [
      plan("analytics_starter", "Starter", 7_500, 1_000, "Team ratings and match model for the top European leagues. 1,000 calls a day."),
      plan("analytics_pro", "Pro", 20_000, 10_000, "Everything in Starter with 10,000 calls a day."),
    ],
  },
  {
    key: "ai", name: "AI Chat", tagline: "A ready AI assistant for your app: football, betting maths, money and bills questions, in English and Pidgin.",
    needs: "An AI key in the server settings (ANTHROPIC_API_KEY, GEMINI_API_KEY or GROQ_API_KEY) on a paid plan.",
    plans: [
      plan("ai_starter", "Starter", 10_000, 300, "300 AI answers a day."),
      plan("ai_pro", "Pro", 30_000, 2_000, "2,000 AI answers a day."),
    ],
  },
  {
    key: "markets", name: "Markets & Currency", tagline: "Naira exchange rates, a convert endpoint, the top 20 crypto in naira and gold.",
    needs: "Commercial plans from your market and exchange-rate data providers that allow redistribution.",
    plans: [
      plan("markets_starter", "Starter", 5_000, 2_000, "Rates, convert, crypto and gold. 2,000 calls a day."),
      plan("markets_pro", "Pro", 15_000, 20_000, "Everything in Starter with 20,000 calls a day."),
    ],
  },
  {
    key: "sports", name: "Sports Data", tagline: "Fixtures, live scores, results and odds for football, basketball, tennis, ice hockey, American football, MMA and boxing.",
    needs: "Sports data licence that allows redistribution (fixtures, scores, odds).",
    plans: [
      plan("sports_starter", "Starter", 10_000, 2_000, "Fixtures, live scores, results and odds. 2,000 calls a day."),
      plan("sports_pro", "Pro", 30_000, 20_000, "Everything in Starter with 20,000 calls a day."),
    ],
  },
  {
    key: "betmath", name: "Bet Maths", tagline: "Accumulator returns, odds conversion, bookmaker margin, Kelly stakes, system bets and arbitrage: ready maths for betting apps and bots.",
    needs: "Nothing: it's our own maths.",
    plans: [
      plan("betmath_starter", "Starter", 3_000, 5_000, "Every bet maths endpoint. 5,000 calls a day."),
      plan("betmath_pro", "Pro", 8_000, 50_000, "Everything in Starter with 50,000 calls a day."),
    ],
  },
  {
    key: "tgbot", name: "Tipster Telegram Bot", tagline: "Our bot posts daily AI tips and yesterday's results to YOUR Telegram channel, under your own name, every morning.",
    needs: "Nothing extra: it uses our own AI Tips (the same licence question as AI Tips if you resell them widely).",
    plans: [
      plan("tgbot_starter", "Starter", 5_000, 1, "1 Telegram channel, daily tips and results with your brand."),
      plan("tgbot_pro", "Pro", 12_000, 3, "Up to 3 Telegram channels."),
    ],
  },
  {
    key: "lookup", name: "Phone Network Lookup", tagline: "Which network a Nigerian number is on (MTN, Glo, Airtel, 9mobile), in local and +234 form: stop wrong-network airtime and SMS.",
    needs: "Nothing: NCC prefix tables.",
    plans: [
      plan("lookup_starter", "Starter", 2_000, 10_000, "10,000 lookups a day (100 numbers per call)."),
      plan("lookup_pro", "Pro", 6_000, 100_000, "100,000 lookups a day."),
    ],
  },
  {
    key: "previews", name: "AI Match Previews", tagline: "Ready match previews for your blog or app: chances, expected goals, likely scores, and a 150 to 600-word article written from our model.",
    needs: "An AI key in the server settings on a paid plan (for the articles); the football data licence question as for AI Tips.",
    plans: [
      plan("previews_starter", "Starter", 7_500, 300, "300 previews a day."),
      plan("previews_pro", "Pro", 20_000, 3_000, "3,000 previews a day."),
    ],
  },
  {
    key: "vtustore", name: "VTU Store (white-label)", tagline: "Your own airtime and data shop at wealthorabet.com/s/your-name, with your brand and prices; orders are delivered from your reseller wallet.",
    needs: "Approved reseller (Bills) account.",
    plans: [
      plan("vtustore_starter", "Starter", 5_000, 1, "1 branded store page, unlimited orders."),
    ],
  },
  {
    key: "odds", name: "Odds Feed", tagline: "Ready-priced odds for every match we cover, at YOUR margin, and a price-any-match endpoint: football from our model, basketball, hockey, NFL and tennis from our ratings.",
    needs: "Odds data licence that allows redistribution: most matches are priced from bookmakers' odds (each one says its \"source\"); only own-model and ratings prices are ours. Buyers set their own margin and limits; the prices are estimates, not a guarantee.",
    plans: [
      plan("odds_starter", "Starter", 25_000, 5_000, "The full odds feed and match pricing. 5,000 calls a day."),
      plan("odds_pro", "Pro", 75_000, 50_000, "Everything in Starter with 50,000 calls a day, for a live sportsbook."),
    ],
  },
  {
    key: "rankings", name: "Power Rankings", tagline: "Ratings tables for the NBA, EuroLeague, NHL, NFL, ATP and WTA, and any matchup's win chance, from our own rating model.",
    needs: "Nothing: our own ratings from results.",
    plans: [
      plan("rankings_starter", "Starter", 4_000, 2_000, "Every rankings table and matchup. 2,000 calls a day."),
      plan("rankings_pro", "Pro", 12_000, 20_000, "Everything in Starter with 20,000 calls a day."),
    ],
  },
  {
    key: "slipcheck", name: "Bet Slip Checker", tagline: "Send picks (our match ids or just the team names) and get each one back as won, lost, void or pending, graded automatically from results.",
    needs: "Nothing: our own results.",
    plans: [
      plan("slipcheck_starter", "Starter", 3_000, 2_000, "Up to 50 picks per call. 2,000 calls a day."),
      plan("slipcheck_pro", "Pro", 9_000, 20_000, "Everything in Starter with 20,000 calls a day."),
    ],
  },
  {
    key: "contests", name: "Prediction Contests (white-label)", tagline: "Run a free Predict & Win contest for your followers under your own name: your page, your prize, our matches and automatic scoring.",
    needs: "Nothing: free-to-enter contests, prizes are given by the business that runs them.",
    plans: [
      plan("contests_starter", "Starter", 10_000, 2_000, "Up to 2 contests running at a time, unlimited players."),
      plan("contests_pro", "Pro", 30_000, 20_000, "Up to 10 contests running at a time, unlimited players."),
    ],
  },
  {
    key: "nuban", name: "NUBAN Check", tagline: "Catch mistyped Nigerian account numbers before you send money: checks a 10-digit number against a bank, or lists the banks it could belong to.",
    needs: "Nothing: the public CBN formula. It checks the number is well formed, not that the account exists or whose it is.",
    plans: [
      plan("nuban_starter", "Starter", 3_000, 5_000, "5,000 calls a day (100 accounts per call)."),
      plan("nuban_pro", "Pro", 9_000, 50_000, "50,000 calls a day."),
    ],
  },
  {
    key: "receipts", name: "Receipt Maker", tagline: "Send your sale as JSON and get a clean receipt or invoice back as a PDF or a picture for WhatsApp, with totals, discount and tax worked out.",
    needs: "Nothing: our own code.",
    plans: [
      plan("receipts_starter", "Starter", 5_000, 1_000, "1,000 receipts a day."),
      plan("receipts_pro", "Pro", 15_000, 10_000, "10,000 receipts a day."),
    ],
  },
  {
    key: "pictures", name: "Betting Picture Maker", tagline: "Turn your own picks into branded pictures for WhatsApp Status, Telegram and Instagram: your name, your colour, won and lost marked.",
    needs: "Nothing: the customer sends their own picks.",
    plans: [
      plan("pictures_starter", "Starter", 5_000, 500, "500 pictures a day."),
      plan("pictures_pro", "Pro", 15_000, 5_000, "5,000 pictures a day."),
    ],
  },
  {
    key: "ngdata", name: "Nigeria Data Pack", tagline: "The 36 states and FCT with all 774 LGAs, bank codes, public holidays and naira amounts in words: one key instead of keeping your own lists.",
    needs: "Nothing: public facts.",
    plans: [
      plan("ngdata_starter", "Starter", 2_000, 5_000, "Every endpoint. 5,000 calls a day."),
      plan("ngdata_pro", "Pro", 6_000, 50_000, "Everything in Starter with 50,000 calls a day."),
    ],
  },
];

export const productOf = (key: string | null | undefined) => API_PRODUCTS.find((p) => p.key === key) ?? null;
/** The plan with this key, and its product. */
export function planInfo(key: string | null | undefined): { product: ApiProduct; plan: ApiPlan } | null {
  for (const product of API_PRODUCTS) {
    const p = product.plans.find((x) => x.key === key);
    if (p) return { product, plan: p };
  }
  return null;
}
/** The original AI Tips plans (api_accounts.plan). */
export const API_PLANS: ApiPlan[] = API_PRODUCTS[0]!.plans;
export const planOf = (key: string | null | undefined) => API_PLANS.find((p) => p.key === key) ?? null;
/** Calls a day for a key with no paid plan (bills-only resellers still need to read services and prices). */
export const FREE_CALLS = 200;
/** Most characters in one API text message (3 SMS pages); each started 160 characters is one page. */
export const SMS_MAX_CHARS = 480;
export const smsPages = (text: string) => Math.max(1, Math.ceil(text.length / 160));
