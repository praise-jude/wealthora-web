import { tipsImage } from "@/server/tipimage";

export const alt = "Today's free AI football tips on Wealthora Bet";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

/** The link preview when /tips is shared: today's top three tips. */
export default function Image() {
  return tipsImage("card");
}
