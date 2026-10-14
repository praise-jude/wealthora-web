import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatMoney, formatSigned } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { walletsOverview } from "@/server/queries/adminMisc";
import { AdjustWalletBox } from "@/components/admin/AdjustWalletBox";

export const metadata: Metadata = { title: "Wallets" };

export default async function AdminWalletsPage({ searchParams }: { searchParams: Promise<{ adjust?: string }> }) {
  const admin = await requireAdmin("payments.read");
  const w = await walletsOverview();
  const superAdmin = admin.role === "super_admin";
  const adjust = (await searchParams).adjust;

  return (
    <>
      {superAdmin && <AdjustWalletBox key={adjust ?? ""} initialEmail={adjust} />}
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-3">
        {[
          ["Held in Funding wallets", formatMoney(w.fundingTotal), `${w.holders} member${w.holders === 1 ? "" : "s"} with a balance`],
          ["Paid into Reward wallets", formatMoney(w.rewardTotal), "Read & Earn, referrals, promos"],
        ].map(([k, v, n]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
            <span className="text-xs text-muted">{n}</span>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] items-start gap-4">
        <Card className="flex flex-col gap-1 p-5">
          <CardTitle className="mb-2">Largest Funding balances</CardTitle>
          {w.top.length === 0 ? (
            <p className="m-0 text-sm text-muted">No balances yet.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {w.top.map((t) => (
                <li key={t.id} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-sm first:border-t-0">
                  <Link prefetch={false} href={`/admin/users/${t.id}`} className="min-w-0 flex-1 truncate font-semibold">
                    {t.name}
                    <span className="block truncate text-xs font-normal text-muted">{t.email}</span>
                  </Link>
                  <span className="font-bold">{formatMoney(t.balance)}</span>
                  {superAdmin && (
                    <Link prefetch={false} href={`/admin/wallets?adjust=${encodeURIComponent(t.email)}`} className="rounded-md border border-orange px-2 py-1 text-xs font-bold text-orange no-underline">
                      Adjust
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-1 p-5">
          <CardTitle className="mb-2">Latest money movements</CardTitle>
          {w.recent.length === 0 ? (
            <p className="m-0 text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {w.recent.map((r) => (
                <li key={r.id} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{r.description}</span>
                    <span className="truncate text-xs text-muted">
                      {r.member} · <span className="font-mono">{r.ref}</span> · {r.wallet === "reward" ? "Reward" : "Funding"} · {r.status} · {r.when}
                    </span>
                  </div>
                  <span className={cn("font-bold", r.amount > 0 ? "text-success" : "text-ink")}>{formatSigned(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <p className="m-0 text-xs text-muted">Balances are always calculated from the ledger, so there is no way to edit one directly. To correct a mistake, add a documented entry through the right flow (a deposit credit, a return, or an investment payout).</p>
    </>
  );
}
