import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { findNav, userNav } from "@/lib/nav";

export async function generateMetadata({ params }: PageProps<"/dashboard/[section]">): Promise<Metadata> {
  const { section } = await params;
  return { title: findNav(userNav, section)?.label };
}

/** Placeholder for dashboard sections not yet designed. Keeps every nav link working. */
export default async function DashboardSectionPage({ params }: PageProps<"/dashboard/[section]">) {
  const { section } = await params;
  const item = findNav(userNav, section);
  if (!item) notFound();

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">{item.label}</h1>
      <EmptyState
        icon={item.icon}
        title={`${item.label} is on its way`}
        body="This section hasn't been built yet. Your balances and activity are safe, and you can keep using the dashboard."
        action={
          <ButtonLink href="/dashboard" size="sm">
            Back to dashboard
          </ButtonLink>
        }
      />
    </>
  );
}
