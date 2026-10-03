import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { referralsOverview } from "@/server/queries/adminMisc";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Referrals" };

export default async function AdminReferralsPage() {
  await requireAdmin("rewards.manage");
  const [r, cfg] = await Promise.all([referralsOverview(), getSettings()]);

  return (
    <>
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        {[
          ["People referred", r.totalReferred.toLocaleString("en-US")],
          ["Members who referred", r.referrers.toLocaleString("en-US")],
          ["Referral reward", formatMoney(cfg.referralReward)],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Top referrers</CardTitle>
        {r.top.length === 0 ? (
          <p className="m-0 text-sm text-muted">No referrals yet. Members share their code from their dashboard.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {r.top.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                <Link prefetch={false} href={`/admin/users/${t.id}`} className="min-w-0 flex-1 basis-52 truncate font-semibold">
                  {t.name}
                  <span className="block truncate text-xs font-normal text-muted">
                    {t.email} · {t.code}
                  </span>
                </Link>
                <span className="text-xs text-muted">{t.joined} joined</span>
                <span className="text-xs font-semibold text-success">{t.verified} verified</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
