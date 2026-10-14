import { aiAnswer, assistantReady } from "@/server/assistant";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const SYSTEM = `You are Wealthora AI, a helpful assistant inside another company's app or website, built by Wealthora (Nigeria).
You answer clearly and briefly about football, betting maths (odds, probabilities, accumulators, bankroll), personal money,
exchange rates, airtime, data and bills, and general questions. Reply in the user's language (English or Nigerian Pidgin).
Never promise wins or "sure" bets; treat any prediction as a probability. If someone seems to be chasing losses or is under 18,
gently suggest a break and responsible play. No medical, legal or tax advice beyond general information. Keep answers under 250 words.`;

/**
 * POST /api/v1/ai/chat  {"message": "...", "context": "optional extra instructions about your app, up to 1000 characters"}
 * Answers with {"reply": "..."}. Each call is one AI answer from your AI Chat plan's daily allowance.
 */
export async function POST(request: Request) {
  const g = await guard(request, "ai");
  if (!g.ok) return g.res;
  if (!assistantReady()) return json({ error: "AI Chat is not available right now." }, 503);
  const b = (await request.json().catch(() => ({}))) as { message?: unknown; context?: unknown };
  const message = String(b.message ?? "").trim();
  if (!message) return json({ error: "Give the \"message\" to answer." }, 400);
  if (message.length > 2000) return json({ error: "A message can be up to 2,000 characters." }, 400);
  const context = String(b.context ?? "").trim().slice(0, 1000);
  const reply = await aiAnswer(context ? `${SYSTEM}\n\nAbout the app you are inside (from its owner):\n${context}` : SYSTEM, message);
  if (!reply) return json({ error: "The AI didn't answer. Please try again in a moment." }, 503);
  return json({ reply: reply.trim() });
}
