/** Currencies members can pay with by bank transfer. */
export const BANK_CURRENCIES = ["NGN", "USD", "GBP", "EUR"] as const;
export type BankCurrency = (typeof BANK_CURRENCIES)[number];

export const currencyName: Record<BankCurrency, string> = {
  NGN: "Naira",
  USD: "US Dollar",
  GBP: "British Pound",
  EUR: "Euro",
};

export const isBankCurrency = (c: string): c is BankCurrency => (BANK_CURRENCIES as readonly string[]).includes(c);

/** Account number rules: Nigerian NUBAN is exactly 10 digits; other currencies accept IBAN / account numbers. */
export function accountNumberProblem(currency: string, n: string): string | null {
  if (currency === "NGN") return /^\d{10}$/.test(n) ? null : "Nigerian account numbers are exactly 10 digits.";
  return /^[A-Za-z0-9]{6,34}$/.test(n) ? null : "Enter the account number or IBAN (6–34 letters and digits, no spaces).";
}
