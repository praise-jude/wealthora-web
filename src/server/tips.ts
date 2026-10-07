/**
 * Featured picks ("Bet of the day", "Weekend 5-fold"): an admin builds a slip, gets its booking code, and features the code
 * with a title. Members add it to their slip in one tap. A tip shows only while every pick in it can still be bet on.
 */
import { create, get, getMany, list, newId, nowIso, Q, update } from "./appwrite.ts";
import { BOOKING_RE, takingBets, type FixtureRow, type SelectionRow } from "./betting.ts";
import { combinedOdds, pickLabel } from "../lib/betting.ts";

type TipRow = { title: string; note: string | null; code: string; active: boolean | null; created_by: string | null; created_at: string };

export type TipView = { id: string; title: string; note: string | null; code: string; odds: number; legs: { match: string; pick: string; odds: number; startsAt: string }[] };

/** The picks behind a booking code, if every one of them can still be bet on. */
async function openPicks(code: string): Promise<TipView["legs"] | null> {
  const row = await get<{ picks: string }>("bookings", code);
  if (!row) return null;
  let ids: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.picks);
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    return null;
  }
  if (!ids.length) return null;
  const sels = await getMany<SelectionRow>("selections", ids);
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  const legs: TipView["legs"] = [];
  for (const id of ids) {
    const s = sels.get(id);
    const f = s ? fixtures.get(s.fixture_id) : undefined;
    // Featured picks are pre-match only: once a match kicks off, the tip comes down.
    if (!s || !f || s.status !== "open" || !takingBets(f) || new Date(f.starts_at).getTime() <= Date.now()) return null;
    legs.push({ match: `${f.home} v ${f.away}`, pick: pickLabel(s.market, s.outcome, f.home, f.away, f.sport), odds: s.odds, startsAt: f.starts_at });
  }
  return legs;
}

/** Tips members can see right now, newest first. */
export async function listTips(limit = 4): Promise<TipView[]> {
  const { rows } = await list<TipRow>("tips", [Q.equal("active", true), Q.desc("created_at"), Q.limit(20)]);
  const out: TipView[] = [];
  for (const t of rows) {
    const legs = await openPicks(t.code);
    if (legs) out.push({ id: t.$id, title: t.title, note: t.note, code: t.code, odds: combinedOdds(legs.map((l) => l.odds)), legs });
    if (out.length >= limit) break;
  }
  return out;
}

/** Every active tip for the admin page, with whether it is showing (all picks still open) or has expired. */
export async function listTipsAdmin(): Promise<(TipView & { showing: boolean })[]> {
  const { rows } = await list<TipRow>("tips", [Q.equal("active", true), Q.desc("created_at"), Q.limit(30)]);
  return Promise.all(
    rows.map(async (t) => {
      const legs = await openPicks(t.code);
      return { id: t.$id, title: t.title, note: t.note, code: t.code, odds: legs ? combinedOdds(legs.map((l) => l.odds)) : 0, legs: legs ?? [], showing: Boolean(legs) };
    }),
  );
}

export type TipResult = { ok: true } | { ok: false; error: string };

export async function createTip(title: string, note: string, code: string, adminId: string): Promise<TipResult> {
  const t = title.trim().replace(/\s+/g, " ");
  const c = code.trim().toUpperCase();
  if (t.length < 3 || t.length > 80) return { ok: false, error: "Give it a title of 3 to 80 characters, for example Bet of the day." };
  if (note.length > 200) return { ok: false, error: "Keep the note under 200 characters." };
  if (!BOOKING_RE.test(c)) return { ok: false, error: "Enter the 6-character booking code of the slip you built." };
  if (!(await get("bookings", c))) return { ok: false, error: "That booking code wasn't found." };
  if (!(await openPicks(c))) return { ok: false, error: "One of the matches in that slip has started or closed. Build the slip again with matches that haven't kicked off." };
  await create("tips", newId(), { title: t, note: note.trim() || null, code: c, active: true, created_by: adminId, created_at: nowIso() });
  return { ok: true };
}

export async function removeTip(id: string): Promise<TipResult> {
  if (!(await get("tips", id))) return { ok: false, error: "That featured pick wasn't found." };
  await update("tips", id, { active: false });
  return { ok: true };
}
