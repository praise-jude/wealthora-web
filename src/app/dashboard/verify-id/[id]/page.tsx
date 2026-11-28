import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { idCheckFor } from "@/server/idservice";

export const metadata: Metadata = { title: "Verification report" };
export const dynamic = "force-dynamic";

/** A member's printable verification report for one of their own checks (A4; "Save as PDF" works too). */
export default async function IdReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) notFound();
  const c = await idCheckFor(user.id, id);
  if (!c || c.status !== "verified") notFound();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link prefetch={false} href="/dashboard/verify-id" className="text-sm font-semibold">
          ← ID Verification
        </Link>
        <span className="flex flex-wrap gap-2">
          <a href={`/dashboard/verify-id/${id}/pdf`} target="_blank" rel="noopener" className="inline-flex h-10 items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
            Print / Save as PDF
          </a>
          <a href={`/dashboard/verify-id/${id}/pdf?download=1`} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
            Download PDF
          </a>
        </span>
      </div>
      <article data-receipt className="mx-auto flex w-full max-w-[720px] flex-col gap-4 rounded-lg border border-line bg-white p-6 text-[13px] text-black print:max-w-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-black pb-3">
          <div className="flex flex-col">
            <span className="text-lg font-extrabold tracking-widest">WEALTHORA BET</span>
            <span className="text-[11px]">www.wealthorabet.com · support@wealthorabet.com</span>
          </div>
          <div className="flex flex-col items-end text-right">
            <span className="text-base font-extrabold">IDENTITY VERIFICATION REPORT</span>
            <span className="rounded bg-green-700 px-2 py-0.5 text-xs font-bold text-white">✓ VERIFIED</span>
          </div>
        </header>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
          <dt>Check</dt>
          <dd className="m-0 font-bold">{c.label}</dd>
          <dt>Number checked</dt>
          <dd className="m-0 font-bold">{c.number}</dd>
          <dt>Date</dt>
          <dd className="m-0 font-bold">{formatDateTime(c.createdAt)}</dd>
          <dt>Report ID</dt>
          <dd className="m-0 font-bold">WB-IDV-{c.id}</dd>
          {c.reference && (
            <>
              <dt>Partner reference</dt>
              <dd className="m-0 break-all font-bold">{c.reference}</dd>
            </>
          )}
        </dl>
        <section className="flex flex-wrap gap-5 border-y border-gray-300 py-4">
          {c.result.photo && (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL from the record, printed as is
            <img src={c.result.photo} alt="Photo on record" className="h-40 w-32 rounded border border-gray-300 object-cover" />
          )}
          <dl className="m-0 grid min-w-0 flex-1 grid-cols-[auto_1fr] content-start gap-x-4 gap-y-2">
            {c.result.fields.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-gray-600">{k}</dt>
                <dd className="m-0 break-words text-[14px] font-bold uppercase">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <footer className="flex flex-col gap-1 text-[10.5px] leading-relaxed text-gray-700">
          <span>
            Requested by {user.name} on Wealthora Bet. The details above were returned from official records through our verification partner at the time shown.
          </span>
          <span className="font-bold">
            This is a Wealthora Bet verification report. It is not a government-issued document, ID card or NIMC slip, and must not be used as one.
          </span>
          <span>Fee paid: {formatMoney(c.price / 100, "NGN", 2)} · To confirm this report, contact support@wealthorabet.com with the Report ID.</span>
        </footer>
      </article>
    </>
  );
}
