/**
 * "Ask Wealthora": a betting assistant members can ask in English, Pidgin, Yorùbá, Hausa or Igbo. It sees the matches open for
 * betting (with odds) and the member's own recent results, explains odds and markets, and can suggest picks, which the member
 * loads into their slip with one tap (the member always decides and places the bet). It never promises wins, and it steers members
 * who are chasing losses towards a break and their limits. Members get a daily number of questions (Admin → Settings).
 *
 * Works with whichever AI key is set in the environment, in this order:
 *   ANTHROPIC_API_KEY (Claude, paid; Fable 5.2 by default, set ASSISTANT_MODEL to change)  ·  GEMINI_API_KEY (Google Gemini Flash, free tier)  ·  GROQ_API_KEY (Llama on Groq, free tier)
 * On the free tiers the provider may use what is sent to improve its products, so nothing personal is sent then: no name and no
 * betting history, only the question, the language and the list of matches.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, list, newId, nowIso, Q, tableName } from "./appwrite.ts";
import { createBooking, listOpenFixtures } from "./betting.ts";
import { getRg } from "./rg.ts";
import { sql } from "./sql.ts";
import { aiOff } from "./gamecontrols.ts";
import { formatOdds, pickLabel } from "../lib/betting.ts";

type Provider = "claude" | "gemini" | "groq";
/**
 * The AI keys found in the environment, recognised by their shape whatever variable they were saved under (a Groq key pasted into
 * GEMINI_API_KEY still works): Claude keys start "sk-ant-", Google keys "AIza", Groq keys "gsk_". A key of unknown shape is used
 * for the provider its variable names.
 */
function keys(): Partial<Record<Provider, string>> {
  const out: Partial<Record<Provider, string>> = {};
  const vars: [string | undefined, Provider][] = [[process.env.ANTHROPIC_API_KEY, "claude"], [process.env.GEMINI_API_KEY, "gemini"], [process.env.GROQ_API_KEY, "groq"]];
  for (const [raw, named] of vars) {
    const k = raw?.trim();
    if (!k) continue;
    const kind: Provider = k.startsWith("sk-ant-") ? "claude" : k.startsWith("AIza") ? "gemini" : k.startsWith("gsk_") ? "groq" : named;
    out[kind] ??= k;
  }
  return out;
}
/** Providers to try, best first. */
const providers = (): Provider[] => (["claude", "gemini", "groq"] as Provider[]).filter((p) => keys()[p]);
const provider = (): Provider | null => providers()[0] ?? null;
const MODELS: Record<Provider, string> = {
  claude: process.env.ASSISTANT_MODEL || "claude-fable-5-2",
  gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  groq: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
};
export const assistantReady = () => provider() !== null;

type Turn = { role: "user" | "assistant"; content: string };
/** Ask the configured AI. Returns its text, or what went wrong. */
async function complete(p: Provider, system: string, messages: Turn[]): Promise<{ text: string } | { error: string }> {
  // The "ALL AI" master switch (Admin → Games → Game controls): nothing is sent to any AI while it is off.
  if (await aiOff().catch(() => false)) return { error: "AI is paused in Admin → Games → Game controls (ALL AI)." };
  const timeout = AbortSignal.timeout(45_000);
  try {
    if (p === "claude") {
      // Most capable model first, then the next best if it is missing or not enabled for this key.
      const models = [...new Set([MODELS.claude, "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5"])];
      let last = "";
      for (const model of models) {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": keys().claude!, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model, max_tokens: 1500, system, messages }),
          signal: timeout,
        });
        const data = (await res.json()) as { content?: { type: string; text?: string }[]; error?: { message?: string } };
        if (res.ok) return { text: data.content?.find((c) => c.type === "text")?.text ?? "" };
        console.error("[assistant] Claude error", model, res.status, data.error?.message);
        last = `Claude (${model}) said: ${data.error?.message ?? res.status}`;
        // Only a missing or unavailable model is worth trying the next name; a bad key or used-up quota is not.
        if (res.status !== 404 && res.status !== 403) break;
      }
      return { error: last };
    }
    if (p === "gemini") {
      // Google renames its models from time to time: try the configured one, then the current "latest" aliases.
      const models = [...new Set([MODELS.gemini, "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-lite-latest"])];
      let last = "";
      for (const model of models) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": keys().gemini! },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: system }] },
            contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            generationConfig: { maxOutputTokens: 1200, temperature: 0.6, responseMimeType: "application/json", ...(/2\.5|latest/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
          }),
          signal: timeout,
        });
        const data = (await res.json().catch(() => ({}))) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
        if (res.ok) return { text: data.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "" };
        last = `Gemini (${model}) said: ${data.error?.message ?? res.status}`;
        console.error("[assistant]", last);
        // Only a missing or unsupported model is worth trying the next name; a bad key or used-up quota is not.
        if (res.status !== 404 && !/not found|not supported|thinking/i.test(data.error?.message ?? "")) break;
      }
      return { error: last };
    }
    // Groq retires models often (Llama 3.3 70B went on 16 August 2026): try the configured one, then current replacements.
    const models = [...new Set([MODELS.groq, "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3-32b", "meta-llama/llama-4-scout-17b-16e-instruct"])];
    let last = "";
    for (const model of models) {
      for (const json of [true, false]) {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", Authorization: `Bearer ${keys().groq}` },
          body: JSON.stringify({
            model, max_tokens: 1500, temperature: 0.6,
            ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
            ...(json ? { response_format: { type: "json_object" } } : {}),
            messages: [{ role: "system", content: system }, ...messages],
          }),
          signal: timeout,
        });
        const data = (await res.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
        if (res.ok) return { text: data.choices?.[0]?.message?.content ?? "" };
        const msg = data.error?.message ?? String(res.status);
        last = `Groq (${model}) said: ${msg}`;
        console.error("[assistant]", last);
        // JSON mode not supported or its check failed: same model without it. Missing/retired model: next model. Anything else (bad key, quota): stop.
        if (json && /json|response_format/i.test(msg)) continue;
        if (res.status === 404 || /decommissioned|not found|does not exist|deprecated|not supported/i.test(msg)) break;
        return { error: last };
      }
    }
    return { error: last };
  } catch (e) {
    console.error("[assistant] request failed", e);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** One question to whichever AI is connected (trying the next one if it fails), for site features such as AI Tips. Null if none answers. */
export async function aiAnswer(system: string, prompt: string): Promise<string | null> {
  for (const p of providers()) {
    const r = await complete(p, system, [{ role: "user", content: prompt }]);
    if ("text" in r && r.text.trim()) return r.text;
  }
  return null;
}

/** Which AI is connected (for Admin → System Health). */
export const assistantStatus = () => {
  const p = provider();
  return { provider: p, model: p ? MODELS[p] : null, keys: { claude: Boolean(keys().claude), gemini: Boolean(keys().gemini), groq: Boolean(keys().groq) } };
};

/** Send one short test question to the connected AI. */
export async function testAssistant(): Promise<{ ok: true; provider: string; ms: number; reply: string } | { ok: false; error: string }> {
  const p = provider();
  if (!p) return { ok: false, error: "No AI key is set. Add GEMINI_API_KEY (or GROQ_API_KEY / ANTHROPIC_API_KEY) in the server settings, then restart the site." };
  const t0 = Date.now();
  const errors: string[] = [];
  for (const each of providers()) {
    const r = await complete(each, 'You are a test. Reply with JSON only: {"reply": "<one short friendly sentence in Nigerian Pidgin saying the assistant is working>", "picks": []}', [{ role: "user", content: "Are you working?" }]);
    if ("error" in r) {
      errors.push(r.error);
      continue;
    }
    let reply = r.text.trim();
    try {
      const j = JSON.parse(/\{[\s\S]*\}/.exec(reply)?.[0] ?? "") as { reply?: string };
      if (j.reply) reply = j.reply;
    } catch {
      /* show the raw text */
    }
    return { ok: true, provider: `${each} (${MODELS[each]})${errors.length ? ` · first tried: ${errors.join(" | ")}` : ""}`, ms: Date.now() - t0, reply: reply.slice(0, 300) };
  }
  return { ok: false, error: errors.join(" | ") };
}
const LANG_NAME: Record<string, string> = { en: "English", pcm: "Nigerian Pidgin", yo: "Yorùbá", ha: "Hausa", ig: "Igbo" };
/** Markets shown to the assistant, in this order (keeps the prompt short). */
const MARKETS: [string, string[]][] = [["1x2", ["home", "draw", "away"]], ["ou25", ["over", "under"]], ["btts", ["yes", "no"]], ["dc", ["1x", "x2", "12"]], ["ml", ["home", "away"]]];

export type AssistantReply = { ok: true; reply: string; code: string | null; picks: string[]; left: number } | { ok: false; error: string };
export type ChatLine = { q: string; a: string; at: string };

export async function questionsToday(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("ai_chats")} WHERE user_id = $1 AND created_at > $2`, [userId, new Date(Date.now() - 86_400_000).toISOString()]);
  return Number(r.rows[0]?.n ?? 0);
}

export async function chatHistory(userId: string, limit = 10): Promise<ChatLine[]> {
  const { rows } = await list<{ question: string; answer: string; created_at: string }>("ai_chats", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.reverse().map((r) => ({ q: r.question, a: r.answer, at: r.created_at }));
}

/** The member's real-money stakes and returns over the last 7 days (to notice chasing). */
async function recentForm(userId: string): Promise<{ staked: number; returned: number; bets: number }> {
  const r = await sql<{ staked: number; returned: number; bets: number }>(
    `SELECT COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(COALESCE(payout, 0)), 0)::bigint AS returned, COUNT(*)::int AS bets
       FROM ${tableName("bets")} WHERE user_id = $1 AND wallet = 'real' AND status <> 'edited' AND created_at > $2`,
    [userId, new Date(Date.now() - 7 * 86_400_000).toISOString()],
  );
  const x = r.rows[0];
  return { staked: Number(x?.staked ?? 0), returned: Number(x?.returned ?? 0), bets: Number(x?.bets ?? 0) };
}

/** `showErrors`: admins see the AI provider's real error instead of "busy" (to fix keys and limits). */
export async function askAssistant(userId: string, firstName: string, question: string, lang: string, dailyLimit: number, showErrors = false): Promise<AssistantReply> {
  const p = provider();
  if (!p) return { ok: false, error: "The assistant isn't switched on yet." };
  if (await aiOff("assistant")) return { ok: false, error: "Ask Wealthora is taking a break. Please try again later." };
  // Free AI tiers may learn from what they are sent, so they get nothing personal.
  const personal = p === "claude";
  const q = question.trim().replace(/\s+/g, " ").slice(0, 500);
  if (q.length < 2) return { ok: false, error: "Type a question." };
  const used = await questionsToday(userId);
  if (used >= dailyLimit) return { ok: false, error: `You've asked ${dailyLimit} questions today. Ask again tomorrow.` };
  const rg = await getRg(userId);

  // The open pre-match fixtures, numbered, with the main prices. Picks come back as "number:market:outcome".
  // Free AI plans cap how much text one request can carry, so they get fewer matches (soonest first) in a short form.
  const fixtures = (await listOpenFixtures()).filter((f) => !f.live).slice(0, p === "claude" ? 60 : 25);
  const lines = fixtures.map((f, i) => {
    const prices = MARKETS.flatMap(([m, outs]) => outs.filter((o) => f.prices[`${m}:${o}`]?.status === "open").map((o) => `${m}:${o}=${formatOdds(f.prices[`${m}:${o}`]!.odds)}`));
    return `${i + 1}. ${f.home} v ${f.away} (${f.league}, ${new Date(f.startsAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "2-digit", minute: "2-digit" })}) ${prices.join(" ")}`;
  });
  const form = await recentForm(userId);
  const history = await chatHistory(userId, 4);

  const system = [
    `You are "Ask Wealthora", the betting assistant of Wealthora Bet, a licensed Nigerian sportsbook. You are talking to ${personal && firstName ? firstName : "a member"}.`,
    `Always answer in ${LANG_NAME[lang] ?? "English"} (if they write in another language, answer in theirs). Be friendly, short (under 120 words) and plain.`,
    "You can explain odds, markets and bet types (Single, Accumulator, Flexi Cut, System, Bet Builder, cash out, booking codes, group tickets, Win & Save), and suggest picks from the list of matches below.",
    "Rules you must follow:",
    "- Never promise or imply a win, a 'sure' or 'banker' bet, or fixed matches. Say picks are opinions based on the odds; any bet can lose.",
    "- Only suggest picks from the list below, at most 8 picks. Prefer fewer picks: explain that every extra pick makes an accumulator less likely to win.",
    "- Never encourage borrowing, chasing losses or staking more to win money back. If the member seems upset, is chasing, or has lost a lot recently, gently suggest a break and the Safer Gambling page (deposit and loss limits, time out).",
    "- Never ask for passwords, PINs or card details. Don't discuss anything unrelated to betting on this site; politely steer back.",
    `- The member is ${rg.excluded ? "ON A BREAK FROM BETTING: do not suggest any picks; kindly remind them their break is active." : "allowed to bet."}`,
    personal
      ? `Member's last 7 days (real money): ${form.bets} bets, staked ₦${(form.staked / 100).toLocaleString("en-US")}, returned ₦${(form.returned / 100).toLocaleString("en-US")}.`
      : form.staked > 0 && form.returned < form.staked / 2 && form.bets >= 10
        ? "Note: this member has been betting a lot recently and losing more than they win; gently mention taking a break and setting limits."
        : "",
    'Reply with JSON only, no other text: {"reply": "<your answer>", "picks": ["<match number>:<market>:<outcome>", ...]}. Use "picks": [] when not suggesting picks.',
    "Markets: 1x2 (home/draw/away), ou25 (over/under 2.5 goals), btts (yes/no both teams score), dc (1x/x2/12 double chance), ml (home/away winner).",
    "",
    "Matches open for betting (Nigeria time):",
    lines.length ? lines.join("\n") : "(none right now)",
  ].join("\n");

  const messages: Turn[] = [
    ...history.flatMap((h): Turn[] => [{ role: "user", content: h.q }, { role: "assistant", content: JSON.stringify({ reply: h.a, picks: [] }) }]),
    { role: "user", content: q },
  ];
  const tidy = (t: string) => t.split("\n").filter((l, i, all) => l !== "" || all[i - 1] !== "").join("\n");
  let out: Awaited<ReturnType<typeof complete>> = { error: "" };
  const errors: string[] = [];
  for (const each of providers()) {
    out = await complete(each, tidy(system), messages);
    if (!("error" in out)) break;
    errors.push(out.error);
  }
  if ("error" in out) out = { error: errors.join(" | ") };
  // Too big for a free plan's per-request or per-minute limit: try again with only the 8 soonest matches and no history.
  if ("error" in out && /too large|tokens per minute|TPM|context|request.*large|rate.?limit|413/i.test(out.error)) {
    const fewer = `${system.slice(0, system.indexOf("Matches open for betting"))}Matches open for betting (Nigeria time):\n${lines.slice(0, 8).join("\n") || "(none right now)"}`;
    for (const each of providers()) {
      out = await complete(each, tidy(fewer), [{ role: "user", content: q }]);
      if (!("error" in out)) break;
    }
  }
  if ("error" in out) return { ok: false, error: showErrors ? `Admin only: ${out.error}` : "The assistant is busy. Please try again in a minute." };
  const text = out.text;

  let reply = text.trim();
  let raw: string[] = [];
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  if (json) {
    try {
      const parsed = JSON.parse(json) as { reply?: unknown; picks?: unknown };
      if (typeof parsed.reply === "string") reply = parsed.reply.trim();
      if (Array.isArray(parsed.picks)) raw = parsed.picks.filter((p): p is string => typeof p === "string").slice(0, 8);
    } catch {
      /* keep the plain text */
    }
  }
  if (!reply) reply = "Sorry, I couldn't answer that. Try asking another way.";

  // Turn "number:market:outcome" into real selections (one per match, still open) and save them as a booking code.
  const selIds: string[] = [];
  const labels: string[] = [];
  const seen = new Set<number>();
  if (!rg.excluded) {
    for (const p of raw) {
      const [n, m, o] = p.split(":");
      const f = fixtures[Number(n) - 1];
      const price = f?.prices[`${m}:${o}`];
      if (!f || !price || price.status !== "open" || seen.has(Number(n))) continue;
      seen.add(Number(n));
      selIds.push(price.id);
      labels.push(`${f.home} v ${f.away}: ${pickLabel(m!, o!, f.home, f.away, f.sport)} @ ${formatOdds(price.odds)}`);
    }
  }
  const booking = selIds.length ? await createBooking(userId, selIds).catch(() => null) : null;
  await create("ai_chats", newId(), { user_id: userId, question: q, answer: reply.slice(0, 4000), created_at: nowIso() });
  return { ok: true, reply, code: booking && booking.ok ? booking.code : null, picks: labels, left: Math.max(0, dailyLimit - used - 1) };
}

// ---------- Admin: the chat log ----------

export type ChatLogRow = { id: string; userId: string; name: string; email: string; question: string; answer: string; at: string; flagged: boolean; note: string | null };

/** Recent questions and answers for Admin → AI chats, newest first. `q` searches the question, the answer and the member. */
export async function chatLog(opts: { q?: string; flaggedOnly?: boolean; limit?: number } = {}): Promise<{ rows: ChatLogRow[]; today: number; week: number; members: number; flagged: number }> {
  const T = tableName;
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.flaggedOnly) where.push("c.flagged = true");
  if (opts.q?.trim()) {
    args.push(`%${opts.q.trim().toLowerCase()}%`);
    where.push(`(LOWER(c.question) LIKE $${args.length} OR LOWER(c.answer) LIKE $${args.length} OR LOWER(u.name) LIKE $${args.length} OR LOWER(u.email) LIKE $${args.length})`);
  }
  const r = await sql<{ id: string; user_id: string; name: string | null; email: string | null; question: string; answer: string; created_at: string; flagged: boolean | null; flag_note: string | null }>(
    `SELECT c.id, c.user_id, u.name, u.email, c.question, c.answer, c.created_at, c.flagged, c.flag_note
       FROM ${T("ai_chats")} c LEFT JOIN ${T("users")} u ON u.id = c.user_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY c.created_at DESC LIMIT ${Math.max(1, Math.min(300, opts.limit ?? 100))}`,
    args,
  );
  const s = await sql<{ today: number; week: number; members: number; flagged: number }>(
    `SELECT COUNT(*) FILTER (WHERE created_at > $1)::int AS today, COUNT(*)::int AS week, COUNT(DISTINCT user_id)::int AS members,
            (SELECT COUNT(*)::int FROM ${T("ai_chats")} WHERE flagged = true) AS flagged
       FROM ${T("ai_chats")} WHERE created_at > $2`,
    [new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() - 7 * 86_400_000).toISOString()],
  );
  const st = s.rows[0];
  return {
    rows: r.rows.map((x) => ({ id: x.id, userId: x.user_id, name: x.name ?? "Member", email: x.email ?? "", question: x.question, answer: x.answer, at: new Date(x.created_at).toISOString(), flagged: Boolean(x.flagged), note: x.flag_note })),
    today: Number(st?.today ?? 0), week: Number(st?.week ?? 0), members: Number(st?.members ?? 0), flagged: Number(st?.flagged ?? 0),
  };
}

/** Flag (or unflag) an answer, with a note on what was wrong. */
export async function flagChat(id: string, flagged: boolean, note: string): Promise<boolean> {
  const r = await sql(`UPDATE ${tableName("ai_chats")} SET flagged = $2, flag_note = $3 WHERE id = $1`, [id, flagged, flagged ? note.trim().slice(0, 300) || null : null]);
  return (r.rowCount ?? 0) > 0;
}
