import "server-only";
import { get } from "./appwrite";
import { getSettings } from "./settings";
import { isMarket, MARKETS, marketFromPhone, type Market, type MarketCode } from "@/lib/regions";
import type { Settings } from "@/lib/settings";

/** A member's country: the one saved at sign-up, else worked out from their phone number. */
export async function memberMarket(userId: string): Promise<MarketCode> {
  const u = await get<{ country?: string | null; phone?: string | null }>("users", userId);
  return isMarket(u?.country) ? u.country : marketFromPhone(u?.phone);
}

/** ₦ per 100 units of a foreign market's money (Admin → Settings → Money rules). */
const fxOf = (code: MarketCode, cfg: Settings) => (code === "GH" ? cfg.fxGhs : code === "KE" ? cfg.fxKes : 100);

export type LocalMoney = Market & { fx: number };

/**
 * The member's own-currency setup when they live in a country that is open (Ghana, Kenya), or null (Nigeria, or the country isn't
 * open yet, in which case everything works in naira as before).
 */
export async function localMoney(userId: string, cfg?: Settings): Promise<LocalMoney | null> {
  const code = await memberMarket(userId);
  if (code === "NG") return null;
  const s = cfg ?? (await getSettings());
  const open = code === "GH" ? s.marketGH : s.marketKE;
  return open ? { ...MARKETS[code], fx: fxOf(code, s) } : null;
}

/** Local minor units (pesewas, cents) -> kobo, at `fx` naira per 100 units. Rounded down, so the house never over-credits. */
export const toKobo = (localMinor: number, fx: number) => Math.floor((localMinor * fx) / 100);
/** Kobo -> local minor units at the same rate, rounded down. */
export const toLocalMinor = (kobo: number, fx: number) => Math.floor((kobo * 100) / fx);
