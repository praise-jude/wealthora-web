import { proTeaserImage, tipsImage } from "@/server/tipimage";

export const dynamic = "force-dynamic";

/**
 * Today's AI tips as a 1080×1920 picture for WhatsApp Status. ?ref=CODE prints the sharer's referral code on it.
 * ?pro=1: the AI Tips Pro teaser instead (how many Pro tips today and on which matches, locked).
 */
export async function GET(request: Request) {
  const u = new URL(request.url).searchParams;
  const raw = u.get("ref");
  const ref = raw && /^[A-Za-z0-9-]{3,24}$/.test(raw) ? raw.toUpperCase() : null;
  return u.get("pro") === "1" ? proTeaserImage(ref) : tipsImage("status", ref);
}
