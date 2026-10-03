/**
 * Phone numbers are stored in international form, e.g. +2348012345678.
 * Nigerian numbers can be typed the way people write them (0801 234 5678, 2348012345678); anything else needs its country code (+44...).
 * Returns null when the number can't be real.
 */
export function normalizePhone(raw: string): string | null {
  const s = raw.trim().replace(/[\s().-]/g, "");
  if (!s) return null;
  let digits: string;
  if (s.startsWith("+")) digits = s.slice(1);
  else if (s.startsWith("00")) digits = s.slice(2);
  else if (/^0[789][01]\d{8}$/.test(s)) digits = "234" + s.slice(1);
  else if (/^234[789][01]\d{8}$/.test(s)) digits = s;
  else return null;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith("234") && !/^234[789][01]\d{8}$/.test(digits)) return null;
  return "+" + digits;
}

export const PHONE_HELP = "Nigerian numbers like 0801 234 5678 work as they are. For any other country, start with + and the country code, for example +44 7700 900123.";

/** +2348012345678 -> +234 801 234 5678 (display only). */
export function displayPhone(e164: string): string {
  if (/^\+234\d{10}$/.test(e164)) return `+234 ${e164.slice(4, 7)} ${e164.slice(7, 10)} ${e164.slice(10)}`;
  return e164;
}
