import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { tipSelections } from "@/server/aitips";
import { createBooking } from "@/server/betting";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

/**
 * "Bet this tip": /dashboard/tip-bet?t=<tip id>[,<tip id>...] turns AI tips into a booking code and opens the bet slip with them.
 * Only while real-money betting is on; the member still checks the slip, sets the stake and places the bet themselves.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/tips?${q}`, url.origin));
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`, url.origin));
  if (!(await getSettings()).realBetting) return back("bet=off");
  const ids = (url.searchParams.get("t") ?? "").split(",").filter((x) => /^[A-Za-z0-9]{1,80}$/.test(x)).slice(0, 10);
  const sels = ids.length ? await tipSelections(ids) : [];
  if (!sels.length) return back("bet=gone");
  const r = await createBooking(user.id, sels);
  if (!r.ok) return back("bet=gone");
  return NextResponse.redirect(new URL(`/dashboard/sports?code=${r.code}`, url.origin));
}
