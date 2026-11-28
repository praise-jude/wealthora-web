import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { billReceipt } from "@/server/bills";

export const metadata: Metadata = { title: "Payment receipt" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);
const WHAT: Record<string, string> = { airtime: "Airtime", data: "Data bundle", tv: "TV subscription", power: "Electricity", education: "Exam PIN" };
const NUMBER: Record<string, string> = { airtime: "Phone number", data: "Phone number", tv: "Smartcard / IUC", power: "Meter number", education: "Phone / Profile ID" };
const STATUS: Record<string, string> = { delivered: "SUCCESSFUL", refunded: "FAILED · REFUNDED", pending: "PROCESSING" };

/** A member's receipt for one airtime, data, TV, electricity or exam PIN payment, to print or save as PDF (80 mm or A4). */
export default async function BillReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) notFound();
  const b = await billReceipt(user.id, id);
  if (!b) notFound();
  const rows: [string, string][] = [
    ["Service", `${WHAT[b.kind] ?? "Bill"} · ${b.service}`],
    ...(b.plan ? ([[b.kind === "power" ? "Meter type" : "Plan", b.plan]] as [string, string][]) : []),
    [NUMBER[b.kind] ?? "Number", b.target],
    ...(b.customer ? ([["Customer", b.customer]] as [string, string][]) : []),
    ["Amount", money(b.amount)],
    ...(b.paid !== b.amount ? ([["You paid", money(b.paid)]] as [string, string][]) : []),
    ["Reference", b.reference],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link prefetch={false} href="/dashboard/bills" className="text-sm font-semibold">
          ← Airtime & Bills
        </Link>
        <span className="flex flex-wrap gap-2">
          <a href={`/dashboard/bills/receipt/${id}/pdf`} target="_blank" rel="noopener" className="inline-flex h-10 items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
            Print / Save as PDF
          </a>
          <a href={`/dashboard/bills/receipt/${id}/pdf?download=1`} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
            Download PDF
          </a>
        </span>
      </div>
      <article data-receipt className="mx-auto flex w-full max-w-95 flex-col gap-3 rounded-lg border border-line bg-white p-5 font-mono text-[13px] text-black print:max-w-[72mm] print:border-0 print:p-0">
        <header className="flex flex-col items-center gap-0.5 border-b border-dashed border-gray-400 pb-3 text-center">
          <span className="text-base font-extrabold tracking-widest">WEALTHORA BET</span>
          <span className="text-[11px]">www.wealthorabet.com</span>
          <span>PAYMENT RECEIPT</span>
          <span>{formatDateTime(b.createdAt)}</span>
          <span className="text-sm font-bold">{STATUS[b.status] ?? b.status.toUpperCase()}</span>
        </header>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd className="m-0 break-all text-right font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        {b.token && (
          <div className="flex flex-col items-center gap-1 border-y border-dashed border-gray-400 py-3 text-center">
            <span className="text-[11px] uppercase">{b.kind === "education" ? "Your PIN" : b.kind === "power" ? "Your token" : "Token"}</span>
            <span className="break-all text-lg font-extrabold tracking-wider">{b.token}</span>
          </div>
        )}
        <footer className="flex flex-col items-center gap-0.5 text-center text-[11px]">
          <span>Customer: {user.name}</span>
          <span>Paid from the Wealthora wallet. If a payment fails, the money comes straight back.</span>
          <span>Help: support@wealthorabet.com</span>
        </footer>
      </article>
      <p className="m-0 text-center text-xs text-muted print:hidden">Tip: choose &quot;Save as PDF&quot; in the print window to keep a copy on your phone.</p>
    </>
  );
}
