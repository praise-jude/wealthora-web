import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberControls } from "@/components/admin/MemberControls";
import { AdjustBalance } from "@/components/admin/AdjustBalance";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { formatMoney, formatSigned } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import type { KycStatus } from "@/lib/types";
import { requireAdmin } from "@/server/auth";
import { memberDetail } from "@/server/queries/members";
import { can, roleLabel } from "@/server/rbac";

export const metadata: Metadata = { title: "Member" };

const kycTone: Record<KycStatus, [Tone, string]> = {
  not_started: ["neutral", "Not started"],
  pending: ["warning", "Pending review"],
  rejected: ["danger", "Rejected"],
  additional_info: ["warning", "More info needed"],
  verified: ["success", "Verified"],
};

export default async function AdminMemberPage({ params }: PageProps<"/admin/users/[id]">) {
  const admin = await requireAdmin("users.read");
  const { id } = await params;
  const m = await memberDetail(id);
  if (!m) notFound();
  const [tone, kycLabel] = kycTone[m.kyc.status];
  const targetIsSuper = m.role === "super_admin";
  const canManage = can(admin.role, "users.manage") && (!targetIsSuper || admin.role === "super_admin");

  return (
    <>
      <Link prefetch={false} href="/admin/users" className="w-fit text-sm font-semibold">
        ← All users
      </Link>

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <div className="grid size-14 flex-none place-items-center rounded-full bg-blue text-lg font-bold text-white" aria-hidden>
          {m.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
        </div>
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <h2 className="m-0 truncate text-xl font-extrabold">{m.name}</h2>
          <span className="truncate text-sm text-body">{m.email}</span>
          <span className="text-sm text-body">{m.phone ? displayPhone(m.phone) : "No phone number yet"}</span>
          <span className="font-mono text-xs text-muted">
            USR-{m.number} · code {m.referralCode} · joined {m.createdAt}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {m.role !== "user" && <StatusBadge tone="info">{roleLabel[m.role]}</StatusBadge>}
          <StatusBadge tone={tone}>KYC: {kycLabel}{m.kyc.status === "verified" ? ` · Level ${m.kyc.level}` : ""}</StatusBadge>
          {m.agentBps !== null && <StatusBadge tone="info">Agent · {m.agentBps / 100}%</StatusBadge>}
          {m.twoStep && <StatusBadge tone="success">Two-step login</StatusBadge>}
          {m.onBreak && <StatusBadge tone="warning">{m.onBreak.kind === "exclusion" ? "Self-excluded" : "Time-out"} until {m.onBreak.until}</StatusBadge>}
          {m.suspended && <StatusBadge tone="danger">Suspended</StatusBadge>}
        </div>
      </Card>

      <section aria-label="Balances" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        {[
          ["Funding wallet", formatMoney(m.balances.funding), "available"],
          ["Reward wallet", formatMoney(m.balances.reward), `${formatMoney(m.balances.rewardPending)} pending`],
          ["Activity", `${m.counts.withdrawals} withdrawals`, `${m.counts.readsRewarded} articles read · ${m.counts.referrals} referrals`],
        ].map(([label, value, note]) => (
          <Card key={label} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{label}</span>
            <span className="text-lg font-extrabold">{value}</span>
            <span className="text-xs text-muted">{note}</span>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] items-start gap-4">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Controls</CardTitle>
          <MemberControls
            id={m.id}
            name={m.name}
            role={m.role}
            suspended={m.suspended}
            sessions={m.activeSessions}
            twoStep={m.twoStep}
            isSelf={m.id === admin.id}
            canManage={canManage}
            canChangeRole={can(admin.role, "roles.manage")}
          />
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line-soft pt-4 text-xs">
            <Link prefetch={false} href="/admin/payments" className="font-semibold">Bank account pairing →</Link>
            <Link prefetch={false} href="/admin/crypto" className="font-semibold">Crypto wallet pairing →</Link>
            <Link prefetch={false} href={`/admin/search?q=${encodeURIComponent(m.email)}`} className="font-semibold">Find in search →</Link>
          </div>
          {admin.role === "super_admin" && <AdjustBalance userId={m.id} balance={formatMoney(m.balances.funding)} />}
          {m.kyc.reason && <p className="m-0 rounded-md bg-field px-3 py-2 text-xs text-body">Last KYC note: {m.kyc.reason}</p>}
          {m.referredBy && <p className="m-0 text-xs text-muted">Referred by {m.referredBy}.</p>}
        </Card>

        <Card className="flex flex-col gap-1.5 p-5">
          <CardTitle className="mb-1">Recent activity</CardTitle>
          {m.recent.length === 0 ? (
            <p className="m-0 text-sm text-muted">No transactions yet.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {m.recent.map((t) => (
                <li key={t.id} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{t.description}</span>
                    <span className="text-xs text-muted">
                      <span className="font-mono">{t.ref}</span> · {t.wallet === "reward" ? "Reward" : "Funding"} · {t.date}
                    </span>
                  </div>
                  <span className={cn("font-bold", t.amount > 0 ? "text-success" : "text-ink")}>{formatSigned(t.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
