import type { Metadata } from "next";
import { FaIdCard } from "react-icons/fa6";
import { KycQueue } from "@/components/admin/KycQueue";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/server/auth";
import { pendingKyc } from "@/server/queries/admin";

export const metadata: Metadata = { title: "KYC" };

export default async function AdminKycPage() {
  await requireAdmin("kyc.review");
  const rows = await pendingKyc();

  if (rows.length === 0) return <EmptyState icon={<FaIdCard />} title="KYC queue is clear" body="New verification submissions will appear here, oldest first." />;

  return (
    <section className="rounded-lg border border-line bg-card" aria-labelledby="kyc-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <h2 id="kyc-title" className="m-0 text-base font-bold">
          Pending verifications
        </h2>
        <span className="text-xs text-muted">{rows.length} waiting · oldest first · every decision is audited</span>
      </div>
      <KycQueue rows={rows} />
    </section>
  );
}
