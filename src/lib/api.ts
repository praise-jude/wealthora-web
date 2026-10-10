/** Wealthora developer API plans (shared by the dashboard, admin and the API itself). Prices in kobo, per 30 days. */
export type ApiPlan = { key: string; name: string; price: number; perDay: number; blurb: string };
export const API_PLANS: ApiPlan[] = [
  { key: "starter", name: "Starter", price: 5_000_00, perDay: 1_000, blurb: "Daily AI tips, match predictions and the record. 1,000 calls a day." },
  { key: "pro", name: "Pro", price: 15_000_00, perDay: 10_000, blurb: "Everything in Starter with 10,000 calls a day, for apps and busy bots." },
];
export const planOf = (key: string | null | undefined) => API_PLANS.find((p) => p.key === key) ?? null;
/** Calls a day for a key with no paid plan (bills-only resellers still need to read services and prices). */
export const FREE_CALLS = 200;
