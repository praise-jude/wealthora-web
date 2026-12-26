import { tipsDay } from "@/server/aitips";
import { proResultsPicture } from "@/server/tipsposter";

export const dynamic = "force-dynamic";

/**
 * Yesterday's AI Tips Pro results as a picture (?d=YYYY-MM-DD for an earlier day), for WhatsApp Status, Instagram and Telegram.
 * Only finished, graded tips are on it, so it never gives today's Pro picks away.
 */
export async function GET(request: Request) {
  const d = new URL(request.url).searchParams.get("d") ?? tipsDay(Date.now() - 86_400_000);
  const png = await proResultsPicture(d).catch(() => null);
  if (!png) return new Response("No Pro results for that day yet.", { status: 404, headers: { "Content-Type": "text/plain" } });
  return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=1800", "Content-Disposition": `inline; filename="wealthora-pro-results-${d}.png"` } });
}
