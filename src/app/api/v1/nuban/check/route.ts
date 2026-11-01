import { checkNuban } from "@/lib/nigeria";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/nuban/check?account=0123456789&bank=058 → is it well formed for that bank? Without bank: the banks it could belong to. */
export async function GET(request: Request) {
  const g = await guard(request, "nuban");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const account = u.get("account") ?? "";
  if (!account) return json({ error: "Give ?account=0123456789 (and &bank=058 if you know the bank)." }, 400);
  return json(checkNuban(account, u.get("bank")));
}

/** POST /api/v1/nuban/check {"accounts": [{"account": "0123456789", "bank": "058"}, ...]} → up to 100 at once (one call). */
export async function POST(request: Request) {
  const g = await guard(request, "nuban");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { accounts?: unknown };
  if (!Array.isArray(b.accounts) || !b.accounts.length || b.accounts.length > 100) return json({ error: 'Give "accounts": 1 to 100 of {"account", "bank"}.' }, 400);
  return json({ results: (b.accounts as { account?: unknown; bank?: unknown }[]).map((a) => checkNuban(String(a?.account ?? ""), a?.bank ? String(a.bank) : null)) });
}
