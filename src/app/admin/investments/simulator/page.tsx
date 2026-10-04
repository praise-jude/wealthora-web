import type { Metadata } from "next";
import Link from "next/link";
import { PercentSimulator } from "@/components/admin/PercentSimulator";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { listPropertiesAdmin } from "@/server/queries/propertiesAdmin";

export const metadata: Metadata = { title: "Percentage simulator" };

export default async function SimulatorPage() {
  await requireAdmin("investments.read");
  const presets = (await listPropertiesAdmin().catch(() => []))
    .filter((p) => p.status !== "draft" && p.targetPct > 0)
    .slice(0, 6)
    .map((p) => ({ name: p.name, yearlyPct: p.targetPct }));

  return (
    <>
      <Link prefetch={false} href="/admin/investments" className="w-fit text-sm font-semibold">
        ← Investments
      </Link>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Percentage simulator</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Type an amount and a percentage, say whether it applies per day, week, month or year, and see how the value grows day by day. Use it to understand how percentages add up before you decide on any valuation.
        </p>
        <PercentSimulator presets={presets} />
      </Card>
    </>
  );
}
