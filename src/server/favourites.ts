/**
 * Favourite teams and leagues: starred on the Sports page, used to filter it, and a notification when a favourite team gets a
 * new fixture. Plain TypeScript with explicit .ts imports so the betting engine can call it.
 */
import { createHash } from "node:crypto";
import { create, get, isConflict, listAll, newId, nowIso, op, Q, remove, transact } from "./appwrite.ts";

export type FavKind = "team" | "league";
const favId = (userId: string, kind: FavKind, name: string) => `fv${userId}${createHash("sha256").update(`${kind}:${name.toLowerCase()}`).digest("hex").slice(0, 16)}`.slice(0, 80);

export async function listFavourites(userId: string): Promise<{ teams: string[]; leagues: string[] }> {
  const rows = await listAll<{ kind: string; name: string }>("favourites", [Q.equal("user_id", userId)]);
  return { teams: rows.filter((r) => r.kind === "team").map((r) => r.name), leagues: rows.filter((r) => r.kind === "league").map((r) => r.name) };
}

/** Star or unstar a team or league. At most 50 favourites each. */
export async function setFavourite(userId: string, kind: FavKind, name: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const n = name.trim().slice(0, 100);
  if (!n || (kind !== "team" && kind !== "league")) return { ok: false, error: "Choose a team or league." };
  const id = favId(userId, kind, n);
  if (!on) {
    if (await get("favourites", id)) await remove("favourites", id);
    return { ok: true };
  }
  const mine = await listAll("favourites", [Q.equal("user_id", userId), Q.equal("kind", kind)]);
  if (mine.length >= 50) return { ok: false, error: "You can have up to 50 favourites of each kind." };
  try {
    await create("favourites", id, { user_id: userId, kind, name: n, created_at: nowIso() });
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
  return { ok: true };
}

/** Tell members who starred either team that a new fixture is open (up to 500). Best effort, never throws. */
export async function notifyFavourites(f: { home: string; away: string; league: string; startsAt: string }): Promise<void> {
  try {
    const fans = await listAll<{ user_id: string; name: string }>("favourites", [Q.equal("kind", "team"), Q.equal("name", [f.home, f.away]), Q.limit(500)]);
    const users = [...new Map(fans.map((x) => [x.user_id, x.name])).entries()];
    if (!users.length) return;
    const when = new Date(f.startsAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const at = nowIso();
    await transact(
      users.map(([userId, team]) =>
        op.create("notifications", newId(), { user_id: userId, title: `${team} play ${when}`, body: `${f.home} v ${f.away} (${f.league}) is open for betting.`, read_at: null, created_at: at }),
      ),
    );
  } catch (e) {
    console.error("[favourites] notify failed", e);
  }
}
