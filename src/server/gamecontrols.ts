/**
 * Game controls from Admin → Games: switch single games off and give a game its own most-per-bet. Kept in one settings row
 * ("gameControls", JSON) and cached for a few seconds. Every place that takes a game bet asks gameBlock() first, so a switched-off
 * game refuses bets at once, even from a page that was already open.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { forget, get, nowIso, op, transact, ttl } from "./appwrite.ts";
import { GAME_KEYS, gameName, type GameControls } from "../lib/gamecontrols.ts";

const ROW = "gameControls";
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

async function load(): Promise<GameControls> {
  const row = await get<{ value: string }>("settings", ROW);
  if (!row) return {};
  try {
    const raw = JSON.parse(row.value) as Record<string, { off?: unknown; max?: unknown }>;
    const out: GameControls = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!GAME_KEYS.has(k)) continue;
      const max = typeof v.max === "number" && Number.isInteger(v.max) && v.max > 0 ? v.max : null;
      out[k] = { off: v.off === true, max };
    }
    return out;
  } catch {
    return {};
  }
}

export const getGameControls = (): Promise<GameControls> => ttl("gameControls", 5_000, load);

/** Why a bet on this game can't be taken right now (switched off, or above its own limit), or null. Stake in kobo. */
export async function gameBlock(key: string, stake?: number): Promise<string | null> {
  const c = (await getGameControls())[key];
  if (!c) return null;
  if (c.off) return `${gameName(key)} is closed for now. Try another game.`;
  if (stake !== undefined && c.max !== null && stake > c.max) return `The most you can stake on ${gameName(key)} is ${naira(c.max)}.`;
  return null;
}

/** Is the game switched off? */
export const gameOff = async (key: string) => Boolean((await getGameControls())[key]?.off);
/** An AI feature is paused when its own switch or the "ALL AI" master switch is off. */
export const aiOff = async (which?: "assistant" | "tips") => {
  const c = await getGameControls();
  return Boolean(c.ai?.off || (which && c[which]?.off));
};

/** Save every game's controls at once (admin). */
export async function saveGameControls(controls: GameControls, adminId: string): Promise<void> {
  const clean: GameControls = {};
  for (const [k, v] of Object.entries(controls)) if (GAME_KEYS.has(k) && (v.off || v.max)) clean[k] = { off: v.off, max: v.max };
  const value = JSON.stringify(clean);
  const exists = await get("settings", ROW);
  await transact([exists ? op.update("settings", ROW, { value, updated_by: adminId, updated_at: nowIso() }) : op.create("settings", ROW, { value, updated_by: adminId, updated_at: nowIso() })]);
  forget("gameControls");
}
