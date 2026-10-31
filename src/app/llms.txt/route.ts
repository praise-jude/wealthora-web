import { site, formatPhone } from "@/lib/site";
import { allTipsRecord } from "@/server/tipsboard";

export const revalidate = 3600;

/**
 * /llms.txt: a plain summary of the site for AI assistants (ChatGPT, Claude, Perplexity, Gemini, Copilot), in the llms.txt format:
 * what Wealthora Bet is and the public pages worth reading, with the AI Tips' real record (refreshed hourly). Only public pages are
 * listed; nothing here is a promise of winnings.
 */
export async function GET() {
  const rec = await allTipsRecord(30).catch(() => null);
  const u = site.url;
  const record = rec && rec.rate !== null ? `- AI Tips record, last 30 days: ${rec.won} won, ${rec.lost} lost (${rec.rate}% of graded tips). Every tip is graded automatically from the final score, wins and losses alike.` : "";
  const body = `# ${site.name}

> ${site.name} is a Nigerian sports betting and football information website for adults (18+): fixed-odds betting on football and other sports, free AI football predictions with an honest public record, live scores, and an app. Amounts are in naira (₦).

Key facts:
- Website: ${u} · Android app: ${u}/app
- Free daily AI football tips with the chance of each pick: ${u}/tips
${record}
- Predictions are statistics, not guarantees. Betting is for adults 18+ only; please bet responsibly.
- Support: ${site.supportEmail} · WhatsApp/phone ${formatPhone(site.supportWhatsapp)} · Telegram ${site.telegramChannel} · X ${site.xUrl}

## Main pages
- [Home](${u}/): what the site offers and how it works
- [Free AI football tips](${u}/tips): today's AI predictions, each with its chance, plus the graded record
- [Football matches and predictions](${u}/matches): today's and upcoming matches, each with model chances (win/draw/loss, goals, likely scores)
- [AI Tips Pro record](${u}/pro-record): every finished Pro tip, won or lost, with the win rate
- [Proof of payouts and record](${u}/proof): results and payout record
- [Tipster Battle](${u}/battle): free prediction game against the AI
- [Markets](${u}/markets): naira exchange rates, crypto and gold prices
- [Events and tickets](${u}/events)
- [Check a bet ticket](${u}/check)

## For businesses and developers
- [Developer API](${u}/developers): football analytics, AI predictions, odds maths, airtime/bills and SMS APIs
- [Partners](${u}/partners) · [Advertise](${u}/advertise) · [Ambassador programme](${u}/ambassador)

## Help and policies
- [Help centre](${u}/help)
- [Responsible gambling](${u}/legal/responsible-gambling): deposit limits, breaks and self-exclusion
- [Terms](${u}/legal/terms) · [Privacy](${u}/legal/privacy) · [Risk disclosure](${u}/legal/risk-disclosure) · [KYC policy](${u}/legal/kyc-policy)
`;
  return new Response(body.replace(/\n{3,}/g, "\n\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
