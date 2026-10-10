import { tipsImage } from "@/server/tipimage";

export const dynamic = "force-dynamic";

/** Today's AI tips as a 1080×1920 picture for WhatsApp Status. ?ref=CODE prints the sharer's referral code on it. */
export async function GET(request: Request) {
  const ref = new URL(request.url).searchParams.get("ref");
  return tipsImage("status", ref && /^[A-Za-z0-9-]{3,24}$/.test(ref) ? ref.toUpperCase() : null);
}
