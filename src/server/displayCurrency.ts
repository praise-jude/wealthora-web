import "server-only";
import { cookies, headers } from "next/headers";
import { COUNTRY_CURRENCY, formatAny, isDisplayCurrency } from "@/lib/countries";
import { convertAmount } from "./fx";

export const DISPLAY_COOKIE = "wl_cur";

/**
 * The currency to show alongside amounts: the member's own choice if they made one, otherwise the currency of the country
 * they are visiting from. Returns null when it is the same as the amount's own currency or can't be worked out.
 */
export async function displayCurrency(): Promise<string | null> {
  const c = (await cookies()).get(DISPLAY_COOKIE)?.value;
  if (c && isDisplayCurrency(c)) return c;
  const country = ((await headers()).get("x-vercel-ip-country") ?? "").toUpperCase();
  return COUNTRY_CURRENCY[country] ?? null;
}

/** "≈ £12.40" for an amount in `from`, in the viewer's currency. Null when not needed or no rate is available. */
export async function approx(amount: number, from: string): Promise<string | null> {
  const to = await displayCurrency();
  if (!to || to === from) return null;
  const v = await convertAmount(amount, from, to);
  return v === null ? null : `≈ ${formatAny(v, to)}`;
}
