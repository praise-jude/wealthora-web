/**
 * The sportsbook's prices in a small form for the page: "market:outcome" → odds x100, plus the keys that are suspended.
 * The browser rebuilds each selection id (always selectionId(fixture, market, outcome)) and status (Sportsbook.tsx).
 */
export function compactPrices(prices: Record<string, { odds: number; status: string }>): { odds: Record<string, number>; off?: string[] } {
  const odds: Record<string, number> = {};
  const off: string[] = [];
  for (const [k, p] of Object.entries(prices)) {
    odds[k] = p.odds;
    if (p.status !== "open") off.push(k);
  }
  return off.length ? { odds, off } : { odds };
}
