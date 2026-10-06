import Link from "next/link";
import { FaIdCard } from "react-icons/fa6";
import { cn } from "@/components/ui/cn";
import type { KycStatus } from "@/lib/types";

const copy: Record<Exclude<KycStatus, "verified">, { title: string; body: string; cta: string; danger?: boolean }> = {
  not_started: {
    title: "Verify your identity",
    body: "Verify your age and identity so your withdrawals can be paid. It takes about 5 minutes.",
    cta: "Start verification →",
  },
  pending: {
    title: "Verification pending review",
    body: "Withdrawals unlock once your identity is verified. Usually within 24 hours.",
    cta: "View status →",
  },
  rejected: {
    title: "Verification was not approved",
    body: "We couldn't verify your documents. See the reason and resubmit.",
    cta: "See details →",
    danger: true,
  },
  additional_info: {
    title: "More information needed",
    body: "We need one more document to complete your verification.",
    cta: "Upload document →",
  },
};

/** Hidden when verified. */
export function KycBanner({ status, reason }: { status: KycStatus; reason?: string | null }) {
  if (status === "verified") return null;
  const c = copy[status];
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3.5 rounded-lg border px-5 py-4",
        c.danger ? "border-danger/30 bg-danger-tint" : "border-peach bg-orange-tint dark:border-orange/30",
      )}
    >
      <div className="flex items-center gap-3">
        <FaIdCard className={cn("flex-none text-xl", c.danger ? "text-danger" : "text-orange")} aria-hidden />
        <div className="flex flex-col">
          <span className="text-sm font-bold">{c.title}</span>
          <span className="text-[13px] text-body">{reason && status !== "pending" ? `${c.body} Reason: ${reason}` : c.body}</span>
        </div>
      </div>
      <Link href="/dashboard/profile#kyc" className="text-sm font-semibold">
        {c.cta}
      </Link>
    </div>
  );
}
