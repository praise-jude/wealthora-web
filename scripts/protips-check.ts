/**
 * Read-only diagnostic for "AI Tips drop to the free channel but not the Pro channel".
 * Re-runs the exact preconditions of postTipsToTelegram() (tipsposter.ts) and reports the real state — it posts nothing.
 *   npm run check:protips
 */
import "./load-env.ts";
import { get } from "../src/server/appwrite.ts";
import { PREFIX } from "../src/server/appwrite.ts";
import { tipsFor, tipsDay } from "../src/server/aitips.ts";

const t = `${PREFIX()}settings`;
const row = async (key: string) => (await get<{ value: string }>("settings", key).catch(() => null))?.value ?? null;

const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
const tg = async (method: string): Promise<Record<string, unknown>> => {
  if (!TOKEN) return { ok: false, description: "TELEGRAM_BOT_TOKEN not set" };
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { signal: AbortSignal.timeout(8000) });
  return (await res.json()) as Record<string, unknown>;
};

console.log("=== Telegram config ===");
console.log(`TELEGRAM_BOT_TOKEN:      ${TOKEN ? "set" : "NOT SET"}`);
console.log(`TELEGRAM_TIPS_CHAT:      ${process.env.TELEGRAM_TIPS_CHAT?.trim() || "(not set)"}  <- free tips channel`);
console.log(`TELEGRAM_PRO_CHAT:       ${process.env.TELEGRAM_PRO_CHAT?.trim() || "(not set)"}  <- Pro channel (env override)`);

// Pro channel id: env wins, else the one connected with /pro.
const proFromEnv = process.env.TELEGRAM_PRO_CHAT?.trim();
const proFromDb = await row("proChatId");
const proChat = proFromEnv || proFromDb;
console.log(`\n=== Pro channel resolution (proChatId) ===`);
console.log(`  env TELEGRAM_PRO_CHAT: ${proFromEnv || "(none)"}`);
console.log(`  db  settings proChatId:${proFromDb || "(none — channel never connected with /pro)"}`);
console.log(`  => posting target:     ${proChat || "NONE — this is why Pro never posts"}`);
const proTitle = await row("proChatTitle");
const proLink = await row("proTelegramLink");
if (proTitle) console.log(`  connected title:       ${proTitle}`);
if (proLink) console.log(`  invite link saved:     ${proLink.slice(0, 48)}…`);

// Can the bot actually post to the Pro channel? (same check as telegramChannelCheck)
if (proChat && TOKEN) {
  const me = (await tg("getMe")) as { result?: { id?: number } };
  const chat = (await tg(`getChat?chat_id=${encodeURIComponent(proChat)}`)) as { ok?: boolean; result?: { title?: string }; description?: string };
  if (!chat.ok) console.log(`  getChat FAILED:        ${chat.description}  <- wrong/unknown chat id, or bot was removed`);
  else {
    const member = (await tg(`getChatMember?chat_id=${encodeURIComponent(proChat)}&user_id=${me.result?.id ?? 0}`)) as { result?: { status?: string; can_post_messages?: boolean } };
    const canPost = member.result?.status === "creator" || (member.result?.status === "administrator" && member.result.can_post_messages !== false);
    console.log(`  channel title:         ${chat.result?.title ?? "?"}`);
    console.log(`  bot status:            ${member.result?.status ?? "?"}  can_post=${member.result?.can_post_messages}`);
    console.log(`  => bot can post here:  ${canPost ? "YES" : "NO — add the bot as an admin who can post messages"}`);
  }
}

// How many tips today, and how many would the Pro post include? (Pro needs >= 3 pending)
const day = tipsDay();
const all = (await tipsFor(day, true)).filter((x) => x.result === "pending");
const free = all.filter((x) => !x.pro);
const pro = all.filter((x) => x.pro);
console.log(`\n=== Today's tips (${day}) ===`);
console.log(`  pending total:  ${all.length}   free: ${free.length}   pro-only: ${pro.length}`);
console.log(`  Pro post needs all.length >= 3 -> ${all.length >= 3 ? "OK" : `BLOCKED (only ${all.length})`}`);

// Is today's Pro marker already claimed (stuck)? A claimed marker means it already posted — or a prior failed send
// left it claimed and the remove() didn't run.
const proKey = `tgPro${day.replace(/-/g, "")}`;
const freeKey = `tgTips${day.replace(/-/g, "")}`;
const proMark = await row(proKey);
const freeMark = await row(freeKey);
console.log(`\n=== Daily "already posted" markers ===`);
console.log(`  ${proKey}:  ${proMark ? `CLAIMED at ${proMark} (Pro already posted today, OR stuck from a failed send)` : "not claimed (will post on next run)"}`);
console.log(`  ${freeKey}: ${freeMark ? `CLAIMED at ${freeMark}` : "not claimed"}`);
