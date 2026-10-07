/** VIP Club levels, shared by the member page and the server. Points: 1 for every ₦100 staked on settled bets. */
export const VIP_LEVELS = [
  { name: "Bronze", points: 0, cashbackPct: 0, perks: ["Points on every bet"] },
  { name: "Silver", points: 1_000, cashbackPct: 2, perks: ["2% weekly cashback on net losses"] },
  { name: "Gold", points: 5_000, cashbackPct: 4, perks: ["4% weekly cashback on net losses"] },
  { name: "Platinum", points: 20_000, cashbackPct: 6, perks: ["6% weekly cashback on net losses"] },
  { name: "VIP", points: 50_000, cashbackPct: 8, perks: ["8% weekly cashback on net losses"] },
] as const;
export type VipLevel = (typeof VIP_LEVELS)[number];

export const pointsFor = (stakedKobo: number) => Math.floor(stakedKobo / 100 / 100);

export function levelFor(points: number): { level: VipLevel; next: VipLevel | null; progress: number } {
  let i = 0;
  for (let j = 0; j < VIP_LEVELS.length; j++) if (points >= VIP_LEVELS[j]!.points) i = j;
  const level = VIP_LEVELS[i]!;
  const next = VIP_LEVELS[i + 1] ?? null;
  const progress = next ? Math.min(1, (points - level.points) / (next.points - level.points)) : 1;
  return { level, next, progress };
}

/** Monday 00:00 Nigeria time (UTC+1) of the week containing `t`, as a UTC timestamp. */
export function weekStart(t: number): number {
  const lagos = new Date(t + 3_600_000);
  const day = (lagos.getUTCDay() + 6) % 7; // Monday = 0
  const midnight = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate()) - day * 86_400_000;
  return midnight - 3_600_000;
}
/** "2026-10-05": the Monday a week starts on, in Nigeria time. */
export const weekKey = (start: number) => new Date(start + 3_600_000).toISOString().slice(0, 10);
