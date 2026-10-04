/** Country (ISO 3166 alpha-2) -> the currency people there use. Used to show amounts in a member's local money. */
export const COUNTRY_CURRENCY: Record<string, string> = {
  NG: "NGN", GH: "GHS", KE: "KES", ZA: "ZAR", TZ: "TZS", UG: "UGX", RW: "RWF", ET: "ETB", EG: "EGP", MA: "MAD", DZ: "DZD", TN: "TND",
  SN: "XOF", CI: "XOF", BJ: "XOF", TG: "XOF", BF: "XOF", ML: "XOF", NE: "XOF", CM: "XAF", GA: "XAF", CG: "XAF", TD: "XAF",
  GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", IE: "EUR", DE: "EUR", FR: "EUR", IT: "EUR", ES: "EUR", PT: "EUR", NL: "EUR", BE: "EUR",
  AT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR", MT: "EUR", CY: "EUR", SK: "EUR", SI: "EUR", EE: "EUR", LV: "EUR", LT: "EUR", HR: "EUR",
  CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", RU: "RUB", UA: "UAH",
  AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", BH: "BHD", OM: "OMR", IL: "ILS", JO: "JOD",
  IN: "INR", PK: "PKR", BD: "BDT", LK: "LKR", CN: "CNY", HK: "HKD", JP: "JPY", KR: "KRW", SG: "SGD", MY: "MYR", TH: "THB", ID: "IDR", PH: "PHP", VN: "VND",
  BR: "BRL", MX: "MXN", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", JM: "JMD", TT: "TTD",
};

/** Currencies a member can pick by hand in their profile. */
export const DISPLAY_CURRENCIES = [
  "NGN", "USD", "GBP", "EUR", "GHS", "KES", "ZAR", "CAD", "AUD", "AED", "SAR", "QAR", "INR", "PKR", "CNY", "JPY", "SGD", "MYR", "TRY",
  "EGP", "MAD", "XOF", "XAF", "TZS", "UGX", "RWF", "ETB", "BRL", "MXN", "CHF", "SEK", "NOK", "DKK", "PLN", "NZD", "HKD", "KRW", "THB", "PHP", "IDR",
] as const;

export const isDisplayCurrency = (c: string): boolean => (DISPLAY_CURRENCIES as readonly string[]).includes(c);

/** Any ISO currency with its own symbol, e.g. "£12.40", "GH₵40.00", "CA$18.00". */
export function formatAny(amount: number, currency: string): string {
  try {
    const digits = ["JPY", "KRW", "VND", "UGX", "RWF", "XOF", "XAF", "TZS", "IDR", "CLP"].includes(currency) ? 0 : 2;
    const fmt = (display: "symbol" | "narrowSymbol") => new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: display, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
    const s = fmt("symbol");
    // Some currencies have no symbol in this locale (they come out as "GHS 40.50"); prefer their own symbol (GH₵, ₺) when one exists.
    if (/^[A-Z]{3}\s/.test(s)) {
      const n = fmt("narrowSymbol");
      if (!/^[A-Z]{3}\s/.test(n)) return n;
    }
    return s;
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
