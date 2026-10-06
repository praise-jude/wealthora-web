import type { Metadata } from "next";
import Link from "next/link";
import { CreateAdminForm } from "@/components/admin/CreateAdminForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireAdmin } from "@/server/auth";
import { listAdmins } from "@/server/queries/members";
import { roleLabel, type Role } from "@/server/rbac";

export const metadata: Metadata = { title: "Roles" };

const what: Record<Exclude<Role, "user">, string> = {
  super_admin: "Everything, including platform rules, roles and exports",
  finance_admin: "Withdrawals, deposits, payments, reports",
  kyc_admin: "Identity verification and fraud review",
  investment_admin: "Sportsbook: fixtures, odds and results",
  support_admin: "Members, support, Read & Earn, content",
};

export default async function AdminRolesPage() {
  const me = await requireAdmin("roles.manage");
  const admins = await listAdmins();

  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Add an admin</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">
          Super admins only. Give the new admin the temporary password privately; they should change it in Settings after signing in. To make an existing member an admin, open them under Users and change their role.
        </p>
        <CreateAdminForm />
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">People with admin access ({admins.length})</CardTitle>
        <ul className="m-0 list-none p-0">
          {admins.map((a) => (
            <li key={a.id} className="border-t border-line-soft first:border-t-0">
              <Link prefetch={false} href={`/admin/users/${a.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 text-ink hover:text-ink">
                <div className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="truncate text-sm font-semibold">
                    {a.name} {a.id === me.id && <span className="text-xs font-normal text-muted">(you)</span>}
                  </span>
                  <span className="truncate text-xs text-muted">{a.email}</span>
                </div>
                <span className="flex-1 basis-56 text-xs text-muted max-md:hidden">{what[a.role as Exclude<Role, "user">]}</span>
                <StatusBadge tone="info">{roleLabel[a.role]}</StatusBadge>
                {a.suspended && <StatusBadge tone="danger">Suspended</StatusBadge>}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
