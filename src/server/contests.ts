/**
 * White-label Prediction Contests (API product "contests"): a business starts a free Predict & Win contest for its followers
 * under its own name. Players enter on the contest page (/c/<id>) or through the API with a name and phone number, no account
 * needed; one entry per phone, picks can be changed until the first kick-off. Scoring is automatic from our results (1 point
 * per correct 1 / X / 2); the business gives the prize itself. Sandbox contests work the same and are marked TEST.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash } from "node:crypto";
import { create, get, getMany, isConflict, listAll, newId, nowIso, Q, update } from "./appwrite.ts";
import { isDemoFixture, type FixtureRow } from "./betting.ts";

export const CONTEST_PICKS = ["home", "draw", "away"] as const;
type Pick = (typeof CONTEST_PICKS)[number];
type ContestRow = { user_id: string; title: string; brand: string; prize: string | null; fixtures: string; closes_at: string; status: string; test: boolean | null; created_at: string };
type EntryRow = { contest_id: string; name: string; phone_hash: string; phone_last4: string | null; picks: string; created_at: string; updated_at: string };

/** Contests running at once per plan (sandbox: 1). */
export const CONTEST_LIMIT: Record<string, number> = { contests_starter: 2, contests_pro: 10, test: 1 };

const ids = (s: string): string[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const resultOf = (f: FixtureRow): Pick | null =>
  f.status !== "settled" || f.home_score == null || f.away_score == null ? null : f.home_score > f.away_score ? "home" : f.home_score < f.away_score ? "away" : "draw";
/** Phone numbers are kept only as a hash (and the last 4 digits for the leaderboard). */
const phoneHash = (contestId: string, digits: string) => createHash("sha256").update(`contest:${contestId}:${digits}`).digest("hex");
export function cleanPhone(raw: string): string | null {
  let d = raw.replace(/[^\d]/g, "");
  if (d.startsWith("0") && d.length === 11) d = `234${d.slice(1)}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export type ContestView = {
  id: string; title: string; brand: string; prize: string | null; closesAt: string; status: "open" | "closed" | "finished"; test: boolean; url: string; entries: number;
  matches: { id: string; home: string; away: string; league: string; kickoff: string; result: Pick | null; void: boolean; score: string | null }[];
};
export type LeaderRow = { rank: number; name: string; phone: string; points: number };

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.wealthorabet.com").replace(/\/$/, "");

async function view(c: ContestRow & { $id: string }, entries?: number): Promise<ContestView> {
  const fx = await getMany<FixtureRow>("fixtures", ids(c.fixtures));
  const matches = ids(c.fixtures).flatMap((id) => {
    const f = fx.get(id);
    return f ? [{ id, home: f.home, away: f.away, league: f.league, kickoff: f.starts_at, result: resultOf(f), void: f.status === "void", score: f.status === "settled" ? `${f.home_score}–${f.away_score}` : null }] : [];
  });
  const finished = matches.length > 0 && matches.every((m) => m.result || m.void);
  const status = finished ? "finished" : c.status === "closed" || Date.parse(c.closes_at) <= Date.now() ? "closed" : "open";
  const n = entries ?? (await listAll<EntryRow>("contest_entries", [Q.equal("contest_id", c.$id), Q.select([]), Q.limit(100_000)])).length;
  return { id: c.$id, title: c.title, brand: c.brand, prize: c.prize, closesAt: c.closes_at, status, test: Boolean(c.test), url: `${site()}/c/${c.$id}`, entries: n, matches };
}

export async function getContest(id: string): Promise<ContestView | null> {
  if (!/^[A-Za-z0-9]{1,40}$/.test(id)) return null;
  const c = await get<ContestRow>("contests", id);
  return c ? view(c) : null;
}
export async function myContests(userId: string): Promise<ContestView[]> {
  const rows = await listAll<ContestRow>("contests", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(50)]);
  return Promise.all(rows.map((r) => view(r)));
}

/** Every entry scored, best first (ties share a rank). Phones show as ••••1234. */
export async function contestBoard(c: ContestView, limit = 100): Promise<LeaderRow[]> {
  const entries = await listAll<EntryRow>("contest_entries", [Q.equal("contest_id", c.id), Q.limit(100_000)]);
  const results = new Map(c.matches.filter((m) => m.result).map((m) => [m.id, m.result]));
  const scored = entries
    .map((e) => {
      let picks: Record<string, string> = {};
      try {
        picks = JSON.parse(e.picks) as Record<string, string>;
      } catch {}
      return { name: e.name, phone: `••••${e.phone_last4 ?? ""}`, points: Object.entries(picks).filter(([id, p]) => results.get(id) === p).length, at: e.updated_at };
    })
    .sort((a, b) => b.points - a.points || a.at.localeCompare(b.at));
  let rank = 0, last = -1;
  return scored.slice(0, limit).map((s, i) => {
    if (s.points !== last) rank = i + 1;
    last = s.points;
    return { rank, name: s.name, phone: s.phone, points: s.points };
  });
}

export async function createContest(
  userId: string,
  input: { title?: unknown; brand?: unknown; prize?: unknown; matches?: unknown; fixtures?: unknown },
  opts: { plan: string; test: boolean },
): Promise<{ ok: true; contest: ContestView } | { ok: false; status: number; error: string }> {
  const title = String(input.title ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const brand = String(input.brand ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const prize = String(input.prize ?? "").trim().replace(/\s+/g, " ").slice(0, 200) || null;
  if (title.length < 3) return { ok: false, status: 400, error: "Give the contest a title (3 to 80 characters)." };
  if (brand.length < 2) return { ok: false, status: 400, error: "Give your brand name (2 to 60 characters); it is shown on the contest page." };
  const now = Date.now();
  const running = (await listAll<ContestRow>("contests", [Q.equal("user_id", userId), Q.equal("status", "open"), Q.gt("closes_at", new Date(now).toISOString())])).filter((c) => Boolean(c.test) === opts.test);
  const limit = CONTEST_LIMIT[opts.test ? "test" : opts.plan] ?? 2;
  if (running.length >= limit) return { ok: false, status: 409, error: `You can run ${limit} contest${limit === 1 ? "" : "s"} at a time on this ${opts.test ? "sandbox key" : "plan"}. Wait for one to close, or end one early.` };

  const open = (await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.equal("sport", "Football"), Q.gt("starts_at", new Date(now + 2 * 3_600_000).toISOString()), Q.lt("starts_at", new Date(now + 14 * 86_400_000).toISOString()), Q.asc("starts_at"), Q.limit(500)])).filter((f) => !isDemoFixture(f));
  let chosen: (FixtureRow & { $id: string })[];
  if (Array.isArray(input.fixtures) && input.fixtures.length) {
    const want = [...new Set(input.fixtures.filter((x): x is string => typeof x === "string"))];
    chosen = open.filter((f) => want.includes(f.$id));
    if (chosen.length !== want.length) return { ok: false, status: 400, error: "Some fixtures can't be used: each must be an open football match starting 2 hours to 14 days from now (see /api/v1/sports/fixtures?sport=Football)." };
  } else {
    const n = Number(input.matches ?? 10);
    if (!Number.isInteger(n) || n < 3 || n > 15) return { ok: false, status: 400, error: "matches must be 3 to 15." };
    chosen = open.slice(0, n);
  }
  if (chosen.length < 3 || chosen.length > 15) return { ok: false, status: 409, error: "Not enough football matches coming up for a contest right now (3 to 15 needed). Try again later." };
  const closes = new Date(Math.min(...chosen.map((f) => Date.parse(f.starts_at)))).toISOString();
  const id = newId();
  await create("contests", id, { user_id: userId, title, brand, prize, fixtures: JSON.stringify(chosen.map((f) => f.$id)), closes_at: closes, status: "open", test: opts.test, created_at: nowIso() });
  return { ok: true, contest: (await getContest(id))! };
}

/** End a contest early (no more entries). Its board stays and is still scored. */
export async function closeContest(userId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const c = await get<ContestRow>("contests", id);
  if (!c || c.user_id !== userId) return { ok: false, error: "Contest not found." };
  await update("contests", id, { status: "closed" });
  return { ok: true };
}

/** Enter or change picks (one entry per phone number), until the first kick-off. */
export async function enterContest(id: string, input: { name?: unknown; phone?: unknown; picks?: unknown }, ip: string | null = null): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const c = await getContest(id);
  if (!c) return { ok: false, error: "Contest not found." };
  if (c.status !== "open") return { ok: false, error: "This contest is closed: the matches have started." };
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (name.length < 2) return { ok: false, error: "Enter your name." };
  const phone = cleanPhone(String(input.phone ?? ""));
  if (!phone) return { ok: false, error: "Enter a valid phone number." };
  const raw = (input.picks && typeof input.picks === "object" ? input.picks : {}) as Record<string, unknown>;
  const picks: Record<string, Pick> = {};
  for (const m of c.matches) {
    const p = String(raw[m.id] ?? "").toLowerCase();
    const k = p === "1" ? "home" : p === "x" ? "draw" : p === "2" ? "away" : p;
    if ((CONTEST_PICKS as readonly string[]).includes(k)) picks[m.id] = k as Pick;
  }
  if (Object.keys(picks).length < c.matches.length) return { ok: false, error: `Pick a result for all ${c.matches.length} matches.` };
  // One address can add at most 20 new players an hour to a contest (stops one person flooding the board).
  if (ip) {
    const recent = await listAll<EntryRow & { ip: string | null }>("contest_entries", [Q.equal("contest_id", c.id), Q.equal("ip", ip), Q.gt("created_at", new Date(Date.now() - 3_600_000).toISOString()), Q.select([]), Q.limit(50)]);
    if (recent.length >= 20) return { ok: false, error: "Too many entries from this connection. Try again later." };
  }
  const h = phoneHash(c.id, phone);
  const rowId = `ce${h.slice(0, 30)}${c.id.slice(0, 8)}`;
  const at = nowIso();
  try {
    await create("contest_entries", rowId, { contest_id: c.id, name, phone_hash: h, phone_last4: phone.slice(-4), picks: JSON.stringify(picks), created_at: at, updated_at: at, ip });
    return { ok: true, message: "You're in! Good luck." };
  } catch (e) {
    if (!isConflict(e)) throw e;
    await update("contest_entries", rowId, { name, picks: JSON.stringify(picks), updated_at: at });
    return { ok: true, message: "Your picks were updated." };
  }
}
