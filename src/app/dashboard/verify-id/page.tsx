import type { Metadata } from "next";
import Link from "next/link";
import { IdVerifyForm } from "@/components/dashboard/IdVerifyForm";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { idPrices, myIdChecks } from "@/server/idservice";

export const metadata: Metadata = { title: "ID Verification" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  verified: ["Verified", "text-success"],
  not_found: ["No record", "text-danger"],
  failed: ["Refunded", "text-muted"],
  pending: ["Checking", "text-muted"],
};

/** Paid ID Verification (idservice.ts): NIN, BVN, phone and CAC checks with a printable report. */
export default async function VerifyIdPage() {
  const user = await requireUser();
  const [prices, checks] = await Promise.all([idPrices(), myIdChecks(user.id)]);
  const on = Object.keys(prices).length > 0;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link prefetch={false} href="/dashboard/bills" className="text-sm font-semibold">
          ← Airtime & Bills
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">ID Verification</h1>
        <p className="m-0 max-w-2xl text-sm text-body">
          Verify a NIN, BVN, phone number or registered business against official records in seconds, and print a verification report. Paid from your wallet.
        </p>
      </div>
      {on ? (
        <section className="rounded-xl border border-line bg-card p-5">
          <IdVerifyForm prices={prices} />
        </section>
      ) : (
        <p className="m-0 rounded-xl border border-line bg-card p-5 text-sm text-body">ID Verification is coming soon. Check back shortly.</p>
      )}
      {checks.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-lg font-bold">Your checks</h2>
          <ul className="m-0 flex list-none flex-col divide-y divide-line rounded-xl border border-line bg-card p-0">
            {checks.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>
                  <strong>{c.label}</strong> <span className="text-muted">· {c.number}</span>
                  <span className="block text-xs text-muted">{formatDateTime(c.createdAt)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className={`font-bold ${STATUS[c.status]?.[1] ?? ""}`}>{STATUS[c.status]?.[0] ?? c.status}</span>
                  {c.status === "verified" && (
                    <Link prefetch={false} href={`/dashboard/verify-id/${c.id}`} className="font-bold">
                      Report
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="m-0 max-w-2xl text-xs leading-relaxed text-muted">
        Only check an ID that is yours or whose owner has agreed. Results come from official records through our verification partner. The report is a Wealthora Bet
        verification report, not a government-issued document or ID slip.
      </p>
    </div>
  );
}
