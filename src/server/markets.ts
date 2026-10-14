import "server-only";
import { create, get, list, newId, nowIso, op, Q, tableName, transact, update } from "./appwrite";
import { getFxTable } from "./fx";
import { sql } from "./sql";

/**
 * Markets: live crypto prices in naira (CoinGecko, free, no key), naira exchange rates (open.er-api.com, the market mid
 * rate, refreshed daily) and gold (CoinGecko's PAX Gold, one token = one troy ounce). Indicative prices for information
 * only: nothing on the site is bought or sold at them.
 *
 * Price alerts: a member picks an asset, "above" or "below" and a naira price; every auto-repair run (about every 10
 * minutes) compares the live price and, once it crosses, sends one notification (in-app, plus push / email / SMS / WhatsApp
 * as they chose) and marks the alert done.
 */
export type Coin = { id: string; symbol: string; name: string; image: string; price: number; change24h: number | null; marketCap: number | null; rank: number | null };
export type FxRow = { code: string; name: string; flag: string; ngn: number };
export type Gold = { ngn: number; usd: number; change24h: number | null };

export const FX_CURRENCIES: { code: string; name: string; flag: string }[] = [
  { code: "USD", name: "US dollar", flag: "🇺🇸" },
  { code: "GBP", name: "British pound", flag: "🇬🇧" },
  { code: "EUR", name: "Euro", flag: "🇪🇺" },
  { code: "CAD", name: "Canadian dollar", flag: "🇨🇦" },
  { code: "AED", name: "UAE dirham", flag: "🇦🇪" },
  { code: "CNY", name: "Chinese yuan", flag: "🇨🇳" },
  { code: "ZAR", name: "South African rand", flag: "🇿🇦" },
  { code: "GHS", name: "Ghanaian cedi", flag: "🇬🇭" },
  { code: "XOF", name: "West African CFA franc", flag: "🇸🇳" },
  { code: "INR", name: "Indian rupee", flag: "🇮🇳" },
];

const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, ms: number, load: () => Promise<T | null>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.v as T;
  const v = await load().catch((e) => {
    console.error(`[markets] ${key}:`, e instanceof Error ? e.message : e);
    return null;
  });
  if (v !== null) cache.set(key, { at: Date.now(), v });
  // Keep showing the last good answer (up to 6 hours old) rather than nothing.
  return v ?? (hit && Date.now() - hit.at < 6 * 3_600_000 ? (hit.v as T) : null);
}

const gecko = async (path: string) => {
  const res = await fetch(`https://api.coingecko.com/api/v3${path}`, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`coingecko ${res.status}`);
  return res.json() as Promise<unknown>;
};

/** The 20 biggest coins, priced in naira (cached 2 minutes). */
export function cryptoMarkets(): Promise<Coin[] | null> {
  return cached("crypto", 120_000, async () => {
    const j = (await gecko("/coins/markets?vs_currency=ngn&order=market_cap_desc&per_page=20&page=1&price_change_percentage=24h")) as Record<string, unknown>[];
    const coins = j
      .map((c) => ({
        id: String(c.id ?? ""), symbol: String(c.symbol ?? "").toUpperCase(), name: String(c.name ?? ""), image: String(c.image ?? ""),
        price: Number(c.current_price), change24h: typeof c.price_change_percentage_24h === "number" ? c.price_change_percentage_24h : null,
        marketCap: typeof c.market_cap === "number" ? c.market_cap : null, rank: typeof c.market_cap_rank === "number" ? c.market_cap_rank : null,
      }))
      .filter((c) => c.id && Number.isFinite(c.price) && c.price > 0);
    return coins.length ? coins : null;
  });
}

/** Gold per troy ounce in naira and dollars (cached 5 minutes). */
export function goldPrice(): Promise<Gold | null> {
  return cached("gold", 300_000, async () => {
    const j = (await gecko("/simple/price?ids=pax-gold&vs_currencies=ngn,usd&include_24hr_change=true")) as { "pax-gold"?: { ngn?: number; usd?: number; ngn_24h_change?: number } };
    const g = j["pax-gold"];
    return g?.ngn && g.usd ? { ngn: g.ngn, usd: g.usd, change24h: g.ngn_24h_change ?? null } : null;
  });
}

/** Naira for one unit of each currency, and when the source last updated. */
export async function nairaRates(): Promise<{ rows: FxRow[]; at: number } | null> {
  const t = await getFxTable();
  const ngn = t?.rates.NGN;
  if (!t || !ngn) return null;
  const rows = FX_CURRENCIES.flatMap((c) => (t.rates[c.code] ? [{ ...c, ngn: ngn / t.rates[c.code]! }] : []));
  return rows.length ? { rows, at: t.at } : null;
}

// ---------- Price alerts ----------

/** What a member can set an alert on. Keys: fx:<code>, crypto:<coingecko id>, gold. */
export const ALERT_ASSETS: { key: string; label: string }[] = [
  ...FX_CURRENCIES.slice(0, 5).map((c) => ({ key: `fx:${c.code}`, label: `${c.flag} ${c.code} → ₦ (${c.name})` })),
  { key: "crypto:bitcoin", label: "₿ Bitcoin (BTC)" },
  { key: "crypto:ethereum", label: "Ethereum (ETH)" },
  { key: "crypto:tether", label: "Tether (USDT)" },
  { key: "crypto:solana", label: "Solana (SOL)" },
  { key: "crypto:binancecoin", label: "BNB" },
  { key: "crypto:ripple", label: "XRP" },
  { key: "gold", label: "🥇 Gold (per ounce)" },
];
export const assetLabel = (key: string) => ALERT_ASSETS.find((a) => a.key === key)?.label ?? key;
const MAX_ACTIVE = 10;

/** Live naira price for every alertable asset (missing ones are left out). */
export async function alertPrices(): Promise<Map<string, number>> {
  const [coins, fx, gold] = await Promise.all([cryptoMarkets(), nairaRates(), goldPrice()]);
  const m = new Map<string, number>();
  for (const r of fx?.rows ?? []) m.set(`fx:${r.code}`, r.ngn);
  for (const c of coins ?? []) m.set(`crypto:${c.id}`, c.price);
  // Coins outside the top 20 that alerts can name.
  const missing = ALERT_ASSETS.filter((a) => a.key.startsWith("crypto:") && !m.has(a.key)).map((a) => a.key.slice(7));
  if (missing.length) {
    const j = (await gecko(`/simple/price?ids=${missing.join(",")}&vs_currencies=ngn`).catch(() => ({}))) as Record<string, { ngn?: number }>;
    for (const id of missing) if (j[id]?.ngn) m.set(`crypto:${id}`, j[id]!.ngn!);
  }
  if (gold) m.set("gold", gold.ngn);
  return m;
}

export type AlertRow = { $id: string; user_id: string; asset: string; direction: string; target: number; status: string; created_at: string; triggered_at: string | null; price_at: number | null };

export async function myAlerts(userId: string): Promise<AlertRow[]> {
  return (await list<AlertRow>("market_alerts", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(30)])).rows;
}

/** New alert; target is naira (kobo stored). */
export async function addAlert(userId: string, asset: string, direction: string, targetNaira: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!ALERT_ASSETS.some((a) => a.key === asset)) return { ok: false, error: "Pick what to watch." };
  if (direction !== "above" && direction !== "below") return { ok: false, error: "Pick above or below." };
  if (!Number.isFinite(targetNaira) || targetNaira <= 0 || targetNaira > 1e12) return { ok: false, error: "Enter the naira price to watch for." };
  const n = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("market_alerts")} WHERE user_id = $1 AND status = 'active'`, [userId]);
  if (Number(n.rows[0]?.n ?? 0) >= MAX_ACTIVE) return { ok: false, error: `You can have up to ${MAX_ACTIVE} alerts waiting. Remove one first.` };
  await create("market_alerts", newId(), { user_id: userId, asset, direction, target: Math.round(targetNaira * 100), status: "active", created_at: nowIso(), triggered_at: null, price_at: null });
  return { ok: true };
}

export async function removeAlert(userId: string, id: string): Promise<void> {
  const a = await get<AlertRow>("market_alerts", id);
  if (a && a.user_id === userId && a.status === "active") await update("market_alerts", id, { status: "removed" });
}

const fmt = (n: number) => `₦${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;

/** Fire every active alert whose price has crossed. Returns how many fired. */
export async function checkAlerts(): Promise<number> {
  const active = await sql<AlertRow & { id: string }>(`SELECT id, user_id, asset, direction, target FROM ${tableName("market_alerts")} WHERE status = 'active' ORDER BY created_at LIMIT 500`, []);
  if (!active.rows.length) return 0;
  const prices = await alertPrices();
  let fired = 0;
  for (const a of active.rows) {
    const p = prices.get(a.asset);
    if (!p) continue;
    const target = Number(a.target) / 100;
    if (a.direction === "above" ? p < target : p > target) continue;
    const at = nowIso();
    const label = assetLabel(a.asset);
    await transact([
      op.update("market_alerts", a.id, { status: "triggered", triggered_at: at, price_at: Math.round(p * 100) }),
      op.create("notifications", newId(), { user_id: a.user_id, title: `Price alert: ${label}`, body: `${label} is now ${fmt(p)}, ${a.direction} your ${fmt(target)}. See the markets: /markets`, read_at: null, created_at: at }),
    ]).then(() => fired++, (e) => console.error("[markets] alert", e instanceof Error ? e.message : e));
  }
  return fired;
}
