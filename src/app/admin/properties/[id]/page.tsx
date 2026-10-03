import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PropertyForm } from "@/components/admin/PropertyForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { getPropertyAdmin } from "@/server/queries/propertiesAdmin";

export const metadata: Metadata = { title: "Edit property" };

export default async function EditPropertyPage({ params }: PageProps<"/admin/properties/[id]">) {
  await requireAdmin("properties.manage");
  const { id } = await params;
  const p = await getPropertyAdmin(id);
  if (!p) notFound();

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
    </>
  );
}
