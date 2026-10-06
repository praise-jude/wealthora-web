"use server";

import { revalidatePath } from "next/cache";
import { MARKETS, parseOdds, SPORTS } from "@/lib/betting";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, type SessionUser } from "@/server/auth";
import { createFixture, finishSettlement, setBetting, setInPlay, setLiveScore, settleFixture, updateOdds, voidFixture, type AdminResult, type AuditFn } from "@/server/betting";

export type SportsbookState = { error?: string; success?: string } | undefined;

const refresh = () => {
  revalidatePath("/admin/sportsbook");
  revalidatePath("/admin/risk");
  revalidatePath("/dashboard/sports");
  revalidatePath("/dashboard/bets");
};
const auditAs = (admin: SessionUser, ip: string | null): AuditFn => (action, target) => auditOp({ actor: admin, action, target, ip });
const done = (r: AdminResult): SportsbookState => {
  if (!r.ok) return { error: r.error };
  refresh();
  return { success: r.message };
};

/** Read the odds boxes. A market counts only when every one of its prices is filled in and valid. */
function readOdds(form: FormData): Record<string, number> | { error: string } {
  const out: Record<string, number> = {};
  for (const m of MARKETS) {
    const texts = m.outcomes.map((o) => String(form.get(`odds:${m.key}:${o.key}`) ?? "").trim());
    if (texts.every((t) => t === "")) continue;
    for (const [i, o] of m.outcomes.entries()) {
      const v = parseOdds(texts[i]!);
      if (v === null) return { error: `${m.label}: enter every price as decimal odds between 1.01 and 1000, for example 1.85. Leave the whole market empty to skip it.` };
      out[`${m.key}:${o.key}`] = v;
    }
  }
  return out;
}

/** Add a fixture and open it for betting. Kick-off is entered in Nigeria time (WAT, UTC+1). */
export async function createFixtureAction(_prev: SportsbookState, form: FormData): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const sport = String(form.get("sport") ?? "");
  const league = String(form.get("league") ?? "").trim();
  const home = String(form.get("home") ?? "").trim();
  const away = String(form.get("away") ?? "").trim();
  const when = String(form.get("startsAt") ?? "");
  if (!(SPORTS as readonly string[]).includes(sport)) return { error: "Choose a sport." };
  if (league.length < 2 || league.length > 100) return { error: "League must be 2–100 characters." };
  if (home.length < 2 || home.length > 100 || away.length < 2 || away.length > 100) return { error: "Enter both team names (2–100 characters each)." };
  if (home.toLowerCase() === away.toLowerCase()) return { error: "The two teams can't be the same." };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) return { error: "Choose the kick-off date and time." };
  const starts = new Date(`${when}:00+01:00`);
  if (Number.isNaN(starts.getTime()) || starts.getTime() < Date.now() + 5 * 60_000) return { error: "Kick-off must be at least 5 minutes from now." };
  const odds = readOdds(form);
  if ("error" in odds) return { error: String(odds.error) };
  if (!odds["1x2:home"]) return { error: "Enter the match result odds (1, X and 2)." };

  await createFixture({ sport, league, home, away, startsAt: starts.toISOString(), odds, createdBy: admin.id }, auditAs(admin, await clientIp()));
  refresh();
  return { success: `${home} v ${away} is open for betting.` };
}

export async function updateOddsAction(id: string, _prev: SportsbookState, form: FormData): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const odds = readOdds(form);
  if ("error" in odds) return { error: String(odds.error) };
  return done(await updateOdds(id, odds, auditAs(admin, await clientIp())));
}

/** Enter the final score. This pays winning bets and can't be undone, so the form asks for the score twice. */
export async function settleFixtureAction(id: string, _prev: SportsbookState, form: FormData): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const read = (name: string) => {
    const t = String(form.get(name) ?? "").trim();
    return /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  };
  const [home, away, home2, away2] = [read("home"), read("away"), read("home2"), read("away2")];
  if ([home, away, home2, away2].some(Number.isNaN)) return { error: "Enter the final score in both rows." };
  if (home !== home2 || away !== away2) return { error: "The two scores don't match. Check the result and enter it again." };
  return done(await settleFixture(id, home, away, auditAs(admin, await clientIp())));
}

/** The score during a live match (not the result). A new score pauses betting until the odds are updated and betting is resumed. */
export async function liveScoreAction(id: string, _prev: SportsbookState, form: FormData): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const read = (name: string) => {
    const t = String(form.get(name) ?? "").trim();
    return /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  };
  const [home, away] = [read("home"), read("away")];
  if (Number.isNaN(home) || Number.isNaN(away)) return { error: "Enter the current score as two whole numbers." };
  const note = String(form.get("note") ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  return done(await setLiveScore(id, home, away, note, auditAs(admin, await clientIp())));
}

export async function fixtureCommand(id: string, command: "close" | "open" | "void" | "finish" | "live_on" | "live_off"): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const audit = auditAs(admin, await clientIp());
  if (command === "finish") return done(await finishSettlement(id));
  if (command === "live_on" || command === "live_off") return done(await setInPlay(id, command === "live_on", audit));
  return done(command === "void" ? await voidFixture(id, audit) : await setBetting(id, command === "open", audit));
}
