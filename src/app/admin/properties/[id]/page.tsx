import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PropertyForm } from "@/components/admin/PropertyForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { getPropertyAdmin, listValuations } from "@/server/queries/propertiesAdmin";
import { can } from "@/server/rbac";
import { ValuationPanel } from "@/components/admin/ValuationPanel";

export const metadata: Metadata = { title: "Edit property" };

export default async function EditPropertyPage({ params }: PageProps<"/admin/properties/[id]">) {
  const admin = await requireAdmin("properties.manage");
  const { id } = await params;
  const [p, history] = await Promise.all([getPropertyAdmin(id), listValuations(id).catch(() => [])]);
  if (!p) notFound();
  const canRevalue = can(admin.role, "investments.manage");

  return (
    <>
      <Link prefetch={false} href="/admin/properties" className="w-fit text-sm font-semibold">
        ← All properties
      </Link>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>{p.name}</CardTitle>
        <p className="m-0 font-mono text-xs text-muted">
          /{p.slug} · {p.unitsSold.toLocaleString("en-US")} of {p.totalUnits.toLocaleString("en-US")} units sold · {p.investors} investor{p.investors === 1 ? "" : "s"}
        </p>
        <PropertyForm property={p} />
      </Card>
      {canRevalue && (
        <Card className="flex flex-col gap-4 p-5">
          <CardTitle>Revalue holdings</CardTitle>
          <ValuationPanel propertyId={p.id} history={history} />
        </Card>
      )}
    </>
  );
}
