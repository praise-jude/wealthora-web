import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney, formatSigned } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { rewardsOverview } from "@/server/queries/adminMisc";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Rewards" };

const kindLabel: Record<string, string> = { read: "Read & Earn", referral: "Referrals", promo: "Promotions" };

export default async function AdminRewardsPage() {
  await requireAdmin("rewards.manage");
  const [r, cfg] = await Promise.all([rewardsOverview(), getSettings()]);

  return (
    <>
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Rewards paid, all time</span>
          <span className="text-[22px] font-extrabold">{formatMoney(r.total)}</span>
        </Card>
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Pending</span>
          <span className="text-[22px] font-extrabold">{formatMoney(r.pending)}</span>
        </Card>
        {r.byKind.map((k) => (
          <Card key={k.kind} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{kindLabel[k.kind] ?? k.kind}</span>
            <span className="text-[22px] font-extrabold">{formatMoney(k.amount)}</span>
          </Card>
        ))}
      </section>

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>Current rules</CardTitle>
        <p className="m-0 text-sm text-body">
          Read &amp; Earn: {cfg.readPoints} points per article × {formatMoney(cfg.readPointValue)} = {formatMoney(cfg.readPoints * cfg.readPointValue)}, up to {cfg.readDailyLimit} articles a day. Referral reward: {formatMoney(cfg.referralReward)}.
        </p>
        <p className="m-0 text-xs text-muted">
          Change these in <Link href="/admin/settings">Settings</Link> and post articles under <Link href="/admin/read-and-earn">Read &amp; Earn</Link>.
        </p>
      </Card>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Latest reward activity</CardTitle>
        {r.recent.length === 0 ? (
          <p className="m-0 text-sm text-muted">No rewards yet. They appear as members read articles.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {r.recent.map((x) => (
              <li key={x.ref} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{x.description}</span>
                  <span className="truncate text-xs text-muted">
                    {x.member} · <span className="font-mono">{x.ref}</span> · {x.status} · {x.when}
                  </span>
                </div>
                <span className="font-bold text-success">{formatSigned(x.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
