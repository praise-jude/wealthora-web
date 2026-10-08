import type { Metadata } from "next";
import Link from "next/link";
import { PromosAdmin } from "@/components/admin/PromosAdmin";
import { TipsAdmin } from "@/components/admin/TipsAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { clockNow } from "@/lib/virtual";
import { requireAdmin } from "@/server/auth";
import { describePromo, listPromos } from "@/server/promotions";
import { listTipsAdmin } from "@/server/tips";

export const metadata: Metadata = { title: "Promotions" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Every promotion in one place: boosts, cashback days and league specials, plus boosted combos ("Bet of the weekend"). */
export default async function PromotionsPage() {
  await requireAdmin("rewards.manage");
  const [promos, tips] = await Promise.all([listPromos(), listTipsAdmin()]);
  const now = new Date(clockNow() + 3_600_000).toISOString().slice(0, 16);

  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Promotions</CardTitle>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          Run boosts, cashback days and league specials with a start and end time. Running promotions show as banners on the Sports page, and they switch on and off by
          themselves. Every payment is automatic and recorded; what they cost shows in Reports.
        </p>
        <PromosAdmin
          now={now}
          promos={promos.map((p) => ({ id: p.id, title: p.title, kind: p.kind, line: describePromo(p), starts: when(p.startsAt), ends: when(p.endsAt), state: p.state, paidAt: p.paidAt }))}
        />
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Bet of the weekend (boosted combos)</CardTitle>
        <TipsAdmin tips={tips.map((t) => ({ id: t.id, title: t.title, code: t.code, odds: t.odds, boostOdds: t.boostOdds, maxStake: t.maxStake, showing: t.showing, legs: t.legs.map((l) => ({ pick: l.pick, match: l.match })) }))} />
      </Card>

      <Card className="flex flex-col gap-2 p-5 text-sm">
        <CardTitle>Other promotions</CardTitle>
        <Link href="/admin/rewards" prefetch={false}>
          Deposit bonuses (welcome and reload) and free bets →
        </Link>
        <Link href="/admin/settings" prefetch={false}>
          Always-on rules: acca boost table, insurance, daily spin, login rewards, tournaments, gifts →
        </Link>
      </Card>
    </>
  );
}
