import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/server/settings";
import { LivePulse } from "@/components/LivePulse";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { formatTime, initials } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { adminBadges, systemHealth } from "@/server/queries/admin";
import { can, roleLabel, sectionPermission } from "@/server/rbac";

export const metadata: Metadata = {
  title: { default: "Admin Centre", template: "%s · Admin · Wealthora Bet" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  const allowed = Object.entries(sectionPermission)
    .filter(([, perm]) => can(admin.role, perm))
    .map(([slug]) => slug);
  const [badges, health, settings] = await Promise.all([adminBadges(), systemHealth(), getSettings().catch(() => null)]);
  const healthIssues = health.filter((h) => h.state !== "ok").length;

  return (
    <Suspense>
      <AdminShell
        admin={{ name: admin.name, email: admin.email, initials: initials(admin.name), roleLabel: roleLabel[admin.role] }}
        allowed={allowed}
        badges={badges}
        healthIssues={healthIssues}
        canExport={can(admin.role, "reports.export")}
        refreshedAt={formatTime(new Date().toISOString())}
      >
        <LivePulse />
        {settings?.maintenanceMode && (
          <div role="alert" className="rounded-lg bg-danger px-4 py-3 text-sm font-semibold text-white">
            Maintenance mode is ON: members are locked out. Switch it off in Settings when you are ready.
          </div>
        )}
        {!admin.twoStep && (
          <div role="status" className="rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">
            <strong>Your admin account has no two-step login.</strong> Anyone who learns your password could approve withdrawals.{" "}
            <Link href="/dashboard/settings#two-step" className="font-semibold">
              Set it up now →
            </Link>
          </div>
        )}
        {children}
      </AdminShell>
    </Suspense>
  );
}
