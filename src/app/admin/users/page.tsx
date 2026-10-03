import type { Metadata } from "next";
import Link from "next/link";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import type { KycStatus } from "@/lib/types";
import { requireAdmin } from "@/server/auth";
import { listMembers, type MemberFilter } from "@/server/queries/members";
import { roleLabel } from "@/server/rbac";

export const metadata: Metadata = { title: "Users" };

const filters: [MemberFilter, string][] = [
  ["all", "Everyone"],
  ["members", "Members"],
  ["admins", "Admins"],
  ["suspended", "Suspended"],
];
const kycTone: Record<KycStatus, [Tone, string]> = {
  not_started: ["neutral", "No KYC"],
  pending: ["warning", "KYC pending"],
  rejected: ["danger", "KYC rejected"],
  additional_info: ["warning", "KYC info needed"],
  verified: ["success", "KYC verified"],
};

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin("users.read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const filter = (filters.map((f) => f[0]) as string[]).includes(String(sp.filter)) ? (String(sp.filter) as MemberFilter) : "all";
  const { total, items } = await listMembers({ q, filter, limit: 50 });

  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <form className="flex flex-wrap items-center gap-3" role="search">
          <label className="flex h-10 min-w-0 flex-1 basis-64 items-center gap-2.5 rounded-xl border border-line bg-field px-3.5 text-sm text-muted">
            <FaMagnifyingGlass aria-hidden />
            <input name="q" defaultValue={q} placeholder="Search name, email or referral code" aria-label="Search members" className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-muted focus:outline-none" />
          </label>
          <input type="hidden" name="filter" value={filter} />
          <button type="submit" className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
            Search
          </button>
        </form>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
          {filters.map(([v, l]) => (
            <Link
              key={v}
              prefetch={false}
              href={`/admin/users?filter=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              aria-current={filter === v ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", filter === v ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {l}
            </Link>
          ))}
        </div>
      </Card>

      <Card className="flex flex-col p-5">
        <p className="m-0 mb-2 text-xs text-muted">
          {total.toLocaleString("en-US")} result{total === 1 ? "" : "s"}
          {total > items.length ? ` · showing the newest ${items.length}. Search to narrow down.` : ""}
        </p>
        {items.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No one matches that search.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((m) => {
              const [tone, label] = kycTone[m.kyc];
              return (
                <li key={m.id} className="border-t border-line-soft first:border-t-0">
                  <Link prefetch={false} href={`/admin/users/${m.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 text-ink hover:text-ink">
                    <div className="flex min-w-0 flex-1 basis-56 flex-col">
                      <span className="truncate text-sm font-semibold">
                        {m.name} <span className="font-mono text-xs font-normal text-muted">USR-{m.number}</span>
                      </span>
                      <span className="truncate text-xs text-muted">{m.email}</span>
                    </div>
                    {m.role !== "user" && <StatusBadge tone="info">{roleLabel[m.role]}</StatusBadge>}
                    <StatusBadge tone={tone}>{label}</StatusBadge>
                    {m.suspended && <StatusBadge tone="danger">Suspended</StatusBadge>}
                    <span className="w-36 flex-none text-xs text-muted max-sm:hidden">Joined {m.createdAt}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
