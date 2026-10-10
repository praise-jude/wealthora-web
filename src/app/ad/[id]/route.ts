import { NextResponse } from "next/server";
import { adClick } from "@/server/ads";
import { site } from "@/lib/site";

/** An advert click: counted for the business, then on to its link. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const to = await adClick(id).catch(() => null);
  return NextResponse.redirect(to ?? `${site.url}/advertise`, 302);
}
