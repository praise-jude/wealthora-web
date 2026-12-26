/**
 * Countries the site serves. Wallets are always kept in naira; members in Ghana and Kenya pay in and withdraw in their own money
 * (mobile money) at the rate set in Admin → Settings, fixed when they pay. Each foreign country is switched on separately in
 * Admin → Settings → Countries, only once the company holds that country's betting licence.
 */
export type MarketCode = "NG" | "GH" | "KE";

export type Market = {
  code: MarketCode;
  name: string;
  currency: "NGN" | "GHS" | "KES";
  /** The currency's symbol as members there write it. */
  symbol: string;
  dial: string;
  /** Mobile money networks members can withdraw to. */
  momo: string[];
  /** ID documents accepted for verification; the first ones are checked automatically when Smile ID is connected. */
  ids: string[];
  regulator: string;
};

export const MARKETS: Record<MarketCode, Market> = {
  NG: { code: "NG", name: "Nigeria", currency: "NGN", symbol: "₦", dial: "+234", momo: [], ids: ["NIN"], regulator: "National Lottery Regulatory Commission" },
  GH: { code: "GH", name: "Ghana", currency: "GHS", symbol: "GH₵", dial: "+233", momo: ["MTN Mobile Money", "Telecel Cash", "AT Money"], ids: ["Ghana Card", "Passport", "Driver's licence", "Voter ID"], regulator: "Gaming Commission of Ghana" },
  KE: { code: "KE", name: "Kenya", currency: "KES", symbol: "KSh", dial: "+254", momo: ["M-Pesa", "Airtel Money"], ids: ["National ID", "Passport", "Alien ID"], regulator: "Betting Control and Licensing Board" },
};

export const FOREIGN_MARKETS: MarketCode[] = ["GH", "KE"];
export const isMarket = (c: string | null | undefined): c is MarketCode => c === "NG" || c === "GH" || c === "KE";

/** The country a stored phone number (+233…, +254…) belongs to; Nigeria for anything else. */
export function marketFromPhone(phone: string | null | undefined): MarketCode {
  if (phone?.startsWith("+233")) return "GH";
  if (phone?.startsWith("+254")) return "KE";
  return "NG";
}

/** Local mobile numbers for withdrawals: Ghana 0XX XXX XXXX / +233…, Kenya 07XX… / 01XX… / +254…. Returns +E.164, or null. */
export function momoNumber(market: MarketCode, raw: string): string | null {
  const s = raw.replace(/[\s().-]/g, "");
  if (market === "GH") {
    const m = /^(?:\+?233|0)([235]\d{8})$/.exec(s);
    return m ? `+233${m[1]}` : null;
  }
  if (market === "KE") {
    const m = /^(?:\+?254|0)([17]\d{8})$/.exec(s);
    return m ? `+254${m[1]}` : null;
  }
  return null;
}

/** ID number formats (Nigeria: NIN only, 11 digits; Ghana and Kenya have their own). Null = fine. */
export function idNumberProblem(idType: string, n: string): string | null {
  if (idType === "NIN") return /^\d{11}$/.test(n) ? null : "Your NIN has 11 digits. Enter it without spaces.";
  if (idType === "Ghana Card") return /^GHA-?\d{9}-?\d$/i.test(n) ? null : "Enter your Ghana Card number as it's printed, e.g. GHA-123456789-0.";
  if (idType === "National ID") return /^\d{7,9}$/.test(n) ? null : "Kenyan National ID numbers have 7 to 9 digits.";
  return null;
}
