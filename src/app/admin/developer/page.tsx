import type { Metadata } from "next";
import { DeveloperAdmin } from "@/components/admin/DeveloperAdmin";
import { EngineCard } from "@/components/admin/EngineCard";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { listAll, Q } from "@/server/appwrite";
import { requireAdmin } from "@/server/auth";
import { apiCustomers } from "@/server/apiplatform";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Developer API" };
export const dynamic = "force-dynamic";

type Lead = { company: string; name: string; email: string; country: string | null; licence: string | null; message: string | null; created_at: string };

export default async function AdminDeveloperPage() {
  await requireAdmin("users.manage");
  const [data, cfg, leads] = await Promise.all([apiCustomers(), getSettings(), listAll<Lead>("partner_leads", [Q.desc("created_at"), Q.limit(50)])]);
  const tiles: [string, string][] = [
    ["API customers", String(data.customers.length)],
    ["Paid plans active", String(data.customers.filter((c) => c.plan && c.paidUntil && Date.parse(c.paidUntil) > clockNow()).length)],
    ["Bills resellers", String(data.customers.filter((c) => c.bills).length)],
    ["Plan income, 30 days", formatMoney(data.revenue30 / 100)],
    ["Plan income, all time", formatMoney(data.revenueAll / 100)],
  ];
  return (
    <>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        {tiles.map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      <EngineCard />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>API customers</CardTitle>
        <p className="m-0 text-sm text-body">
          Paid tips plans are {cfg.apiSales ? <strong className="text-success">on sale</strong> : <strong>not on sale</strong>} (Admin → Settings → Betting features). Approve bills access only for
          businesses you have checked (KYC or company papers): they spend their own wallet money, at the limits you set here.
        </p>
        <DeveloperAdmin customers={data.customers} now={clockNow()} />
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Games for partners: enquiries</CardTitle>
        {leads.length === 0 ? (
          <p className="m-0 text-sm text-muted">No enquiries yet. Operators send them from the public /partners page.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {leads.map((l) => (
              <li key={l.$id} className="flex flex-col gap-0.5 rounded-lg border border-line p-3">
                <strong>
                  {l.company} · {l.name}
                </strong>
                <a href={`mailto:${l.email}`}>{l.email}</a>
                <span className="text-xs text-muted">
                  {[l.country, l.licence && `licence: ${l.licence}`, new Date(l.created_at).toLocaleDateString("en-GB")].filter(Boolean).join(" · ")}
                </span>
                {l.message && <span className="text-body">{l.message}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
