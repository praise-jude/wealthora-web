import type { Metadata } from "next";
import { getSettings } from "@/server/settings";
import { Approx } from "@/components/Approx";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { myInvestments } from "@/server/queries/market";

export const metadata: Metadata = { title: "Investments" };

export default async function InvestmentsPage() {
  const user = await requireUser();
  const [rows, cfg] = await Promise.all([myInvestments(user.id), getSettings()]);
  const paid = rows.reduce((s, r) => s + r.amount, 0);
  const open = rows.filter((r) => r.status !== "closed");
  const value = open.reduce((s, r) => s + r.value, 0);
  const openPaid = open.reduce((s, r) => s + r.amount, 0);
  const totalPct = openPaid ? ((value - openPaid) / openPaid) * 100 : 0;
  const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">My investments</h1>
      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        {[
          ["Invested in total", formatMoney(paid)],
          ["Current value", formatMoney(value)],
          ["Return so far", openPaid ? pct(totalPct) : "—"],
          ["Holdings", String(rows.length)],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-xl font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      {rows.length === 0 ? (
        <Card className="flex flex-col items-start gap-3 p-6">
          <p className="m-0 text-sm text-body">You haven&apos;t invested yet. Pick a property and start with as little as its minimum.</p>
          <ButtonLink href="/dashboard/explore" size="sm">
            Explore properties
          </ButtonLink>
        </Card>
      ) : (
        <Card className="flex flex-col p-5">
          <ul className="m-0 list-none p-0">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line-soft py-3.5 first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-52 flex-col">
                  <Link prefetch={false} href={`/dashboard/explore/${r.propertySlug}`} className="truncate text-sm font-bold">
                    {r.propertyName}
                  </Link>
                  <span className="truncate text-xs text-muted">
                    {r.location} · {r.units.toLocaleString("en-US")} units · {r.date}
                  </span>
                </div>
                <div className="flex flex-col text-right text-sm">
                  <span className="font-bold">
                    {formatMoney(r.value)}
                    <Approx amount={r.value} from="NGN" className="block text-[11px] font-normal text-muted" />
                  </span>
                  <span className="text-xs text-muted">
                    paid {formatMoney(r.amount)}
                    <Approx amount={r.amount} from="NGN" />
                  </span>
                  {r.status !== "closed" && r.amount > 0 && <span className={`text-xs font-semibold ${r.value < r.amount ? "text-danger" : "text-success"}`}>{pct(((r.value - r.amount) / r.amount) * 100)}</span>}
                </div>
                {cfg.marketEnabled && r.status === "active" && r.units > 0 && (
                  <Link prefetch={false} href={`/dashboard/market/sell/${r.id}`} className="text-xs font-semibold">
                    Sell units
                  </Link>
                )}
                <StatusBadge tone={r.status === "active" ? "success" : r.status === "matured" ? "info" : "neutral"}>
                  {r.status === "active" ? "Active" : r.status === "matured" ? "Matured" : "Closed"}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
