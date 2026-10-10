"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { cleanConfig, getFeedConfig, saveFeedConfig, syncFeed } from "@/server/feed";
import { syncFreeFeed } from "@/server/freefeed";
import { feedAudit } from "@/server/feedRunner";

export type FeedFormState = { error?: string; success?: string } | undefined;

/** Save which leagues the data feed imports and how it behaves. */
export async function saveFeedSettingsAction(_prev: FeedFormState, form: FormData): Promise<FeedFormState> {
  const admin = await requireAdmin("sportsbook.manage");
  const ticked = form.getAll("league").map(Number);
  const extra = String(form.get("extraLeagues") ?? "").split(/[\s,]+/).filter(Boolean);
  if (extra.some((x) => !/^\d{1,5}$/.test(x))) return { error: "Other league ids must be numbers separated by commas, for example 71, 128." };
  const num = (name: string) => Number(String(form.get(name) ?? "").trim());
  const raw = {
    leagues: [...ticked, ...extra.map(Number)],
    days: num("days"),
    bookmaker: num("bookmaker"),
    adjustPct: num("adjustPct"),
    dailyRequests: num("dailyRequests"),
    autoImport: form.get("autoImport") === "on",
    autoSettle: form.get("autoSettle") === "on",
    liveScores: form.get("liveScores") === "on",
    liveOdds: form.get("liveOdds") === "on",
  };
  const cfg = cleanConfig(raw);
  if (cfg.days !== raw.days) return { error: "Days ahead must be 1 to 7." };
  if (cfg.adjustPct !== raw.adjustPct) return { error: "Odds reduction must be a whole number from 0 to 20." };
  if (cfg.dailyRequests !== raw.dailyRequests) return { error: "Daily request limit must be at least 10." };
  if (cfg.bookmaker !== raw.bookmaker) return { error: "Bookmaker must be an API-Football bookmaker id (8 is Bet365)." };
  const before = await getFeedConfig();
  await saveFeedConfig(cfg, admin.id);
  await audit({
    actor: admin,
    action: `changed data feed settings: ${cfg.leagues.length} leagues, ${cfg.days} days ahead, bookmaker ${cfg.bookmaker}, odds −${cfg.adjustPct}%, auto-settle ${cfg.autoSettle ? "on" : "off"}, live scores ${cfg.liveScores ? "on" : "off"}${before.autoImport !== cfg.autoImport ? `, import ${cfg.autoImport ? "on" : "off"}` : ""}`,
    ip: await clientIp(),
  });
  revalidatePath("/admin/sportsbook");
  return { success: "Saved." };
}

/** Run the free feed (The Odds API + football-data.org) now. */
export async function syncFreeFeedNowAction(): Promise<FeedFormState> {
  await requireAdmin("sportsbook.manage");
  const r = await syncFreeFeed({ force: true, audit: feedAudit });
  revalidatePath("/admin/sportsbook");
  revalidatePath("/tips");
  revalidatePath("/matches");
  if (!r.ran) return { error: r.summary };
  return r.error ? { error: `${r.summary} Stopped with an error: ${r.error}` } : { success: r.summary };
}

/** Run a sync straight away (imports fixtures even if the last import was recent). */
export async function syncFeedNowAction(): Promise<FeedFormState> {
  await requireAdmin("sportsbook.manage");
  const r = await syncFeed({ force: true, audit: feedAudit });
  revalidatePath("/admin/sportsbook");
  revalidatePath("/dashboard/sports");
  if (!r.ran) return { error: r.summary };
  return r.error ? { error: `${r.summary} Stopped with an error: ${r.error}` } : { success: r.summary };
}
