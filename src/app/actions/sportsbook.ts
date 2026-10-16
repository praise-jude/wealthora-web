"use server";

import { revalidatePath } from "next/cache";
import { checkPrices, mainMarket, marketLabel, parseOdds, SPORTS } from "@/lib/betting";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, type SessionUser } from "@/server/auth";
import { parseHosts, toEmbed } from "@/lib/stream";
import { getSettings } from "@/server/settings";
import { repriceAfterManualScore } from "@/server/live";
import { createFixture, finishSettlement, setBetting, setStream, setInPlay, setLiveScore, settleFixture, updateOdds, voidFixture, type AdminResult, type AuditFn, undoVoid } from "@/server/betting";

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

/**
 * Read the odds boxes (named "odds:<market>:<outcome>"). Empty boxes are skipped; the engine then checks that each market is one
 * the sport offers and fully priced.
 */
function readOdds(form: FormData): Record<string, number> | { error: string } {
  const out: Record<string, number> = {};
  for (const [name, value] of form.entries()) {
    const m = /^odds:([a-z0-9+-]{2,10}):([a-z0-9-]{1,10})$/.exec(name);
    const text = String(value).trim();
    if (!m || text === "") continue;
    const v = parseOdds(text);
    if (v === null) return { error: `${marketLabel(m[1]!)}: enter prices as decimal odds between 1.01 and 1000, for example 1.85.` };
    out[`${m[1]}:${m[2]}`] = v;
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
  const checked = checkPrices(sport, odds);
  if ("error" in checked) return { error: checked.error };
  const main = mainMarket(sport);
  if (!Object.keys(checked.prices).some((k) => k.startsWith(`${main}:`))) return { error: `Enter the ${marketLabel(main, sport).toLowerCase()} odds.` };

  await createFixture({ sport, league, home, away, startsAt: starts.toISOString(), odds: checked.prices, createdBy: admin.id }, auditAs(admin, await clientIp()));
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
  // Half-time score: only asked for when the fixture has first-half markets.
  let ht = null;
  if (String(form.get("htHome") ?? "").trim() !== "" || String(form.get("htAway") ?? "").trim() !== "") {
    const [hh, ha] = [read("htHome"), read("htAway")];
    if (Number.isNaN(hh) || Number.isNaN(ha)) return { error: "Enter the half-time score as two whole numbers." };
    ht = { home: hh, away: ha };
  }
  return done(await settleFixture(id, home, away, auditAs(admin, await clientIp()), ht));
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
  const r = await setLiveScore(id, home, away, note, auditAs(admin, await clientIp()));
  // Re-price straight away from the new score and the clock (betting carries on) when the match has prices to start from.
  if (r.ok && (await repriceAfterManualScore(id).catch(() => false))) return done({ ok: true, message: "Score saved. Prices updated for the new score; betting carries on." });
  return done(r);
}

/** Save (or with an empty link, remove) a fixture's live video. Only show streams you have the rights to. */
export async function streamAction(id: string, _prev: SportsbookState, form: FormData): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const raw = String(form.get("url") ?? "").trim();
  let url: string | null = null;
  if (raw) {
    const e = toEmbed(raw, parseHosts((await getSettings()).streamHosts));
    if ("error" in e) return { error: e.error };
    url = e.url;
  }
  const r = await setStream(id, url, auditAs(admin, await clientIp()));
  if (r.ok) revalidatePath(`/dashboard/match/${id}`);
  return done(r);
}

export async function fixtureCommand(id: string, command: "close" | "open" | "void" | "undo_void" | "finish" | "live_on" | "live_off"): Promise<SportsbookState> {
  const admin = await requireAdmin("sportsbook.manage");
  const audit = auditAs(admin, await clientIp());
  if (command === "finish") return done(await finishSettlement(id));
  if (command === "undo_void") return done(await undoVoid(id, audit));
  if (command === "live_on" || command === "live_off") return done(await setInPlay(id, command === "live_on", audit));
  return done(command === "void" ? await voidFixture(id, audit) : await setBetting(id, command === "open", audit));
}
