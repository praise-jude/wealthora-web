import type { Metadata } from "next";
import Link from "next/link";
import { PropertyForm } from "@/components/admin/PropertyForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "New property" };

export default async function NewPropertyPage() {
  await requireAdmin("properties.manage");
  return (
    <>
      <Link prefetch={false} href="/admin/properties" className="w-fit text-sm font-semibold">
        ← All properties
      </Link>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>New property</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">
          New listings start as a draft that members can&apos;t see. Only list properties that Wealthora actually owns or has the legal right to offer, and keep the target a fair projection.
        </p>
        <PropertyForm />
      </Card>
    </>
  );
}
