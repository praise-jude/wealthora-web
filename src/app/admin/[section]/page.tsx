import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { adminNav, findNav } from "@/lib/nav";
import { requireAdmin } from "@/server/auth";
import { sectionPermission } from "@/server/rbac";

export async function generateMetadata({ params }: PageProps<"/admin/[section]">): Promise<Metadata> {
  const { section } = await params;
  return { title: findNav(adminNav, section)?.label };
}

/** Placeholder for admin sections not yet designed. The page title comes from AdminShell. */
export default async function AdminSectionPage({ params }: PageProps<"/admin/[section]">) {
  const { section } = await params;
  const item = findNav(adminNav, section);
  if (!item) notFound();
  await requireAdmin(sectionPermission[section] ?? "admin.access");

  return (
    <EmptyState
      icon={item.icon}
      title={`${item.label} module not built yet`}
      body="This admin module is part of a later phase. Actions here will require server-side RBAC and will write to the audit log."
      action={
        <ButtonLink href="/admin" size="sm" shape="lg">
          Back to overview
        </ButtonLink>
      }
    />
  );
}
