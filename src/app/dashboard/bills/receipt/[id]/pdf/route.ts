import { formatDateTime, formatMoney } from "@/lib/format";
import { getCurrentUser } from "@/server/auth";
import { billReceipt } from "@/server/bills";
import { pdfResponse, renderPdf } from "@/server/receiptpdf";

export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);
const WHAT: Record<string, string> = { airtime: "Airtime", data: "Data bundle", tv: "TV subscription", power: "Electricity", education: "Exam PIN" };
const NUMBER: Record<string, string> = { airtime: "Phone number", data: "Phone number", tv: "Smartcard / IUC", power: "Meter number", education: "Phone / Profile ID" };
const STATUS: Record<string, [string, "good" | "bad" | "wait"]> = { delivered: ["SUCCESSFUL", "good"], refunded: ["FAILED - REFUNDED", "bad"], pending: ["PROCESSING", "wait"] };

/** A member's bill receipt as a PDF: opens in the browser's PDF viewer to print or save; ?download=1 saves it straight away. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.redirect(new URL("/sign-in", request.url), 303);
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return new Response("Not found", { status: 404 });
  const b = await billReceipt(user.id, id);
  if (!b) return new Response("Not found", { status: 404 });
  const [status, tone] = STATUS[b.status] ?? [b.status.toUpperCase(), "wait"];
  const bytes = await renderPdf({
    title: "Payment receipt",
    status: { text: status, tone },
    rows: [
      ["Date", formatDateTime(b.createdAt)],
      ["Service", `${WHAT[b.kind] ?? "Bill"} - ${b.service}`],
      ...(b.plan ? ([[b.kind === "power" ? "Meter type" : "Plan", b.plan]] as [string, string][]) : []),
      [NUMBER[b.kind] ?? "Number", b.target],
      ...(b.customer ? ([["Customer", b.customer]] as [string, string][]) : []),
      ["Amount", money(b.amount)],
      ...(b.paid !== b.amount ? ([["You paid", money(b.paid)]] as [string, string][]) : []),
      ["Reference", b.reference],
      ["Account", user.name],
    ],
    highlight: b.token ? { label: b.kind === "education" ? "Your PIN" : b.kind === "power" ? "Your token" : "Token", value: b.token } : undefined,
    footer: ["Paid from the Wealthora Bet wallet. If a payment fails, the money comes straight back.", "Help: support@wealthorabet.com"],
  });
  return pdfResponse(bytes, `wealthora-receipt-${b.reference}.pdf`, new URL(request.url).searchParams.has("download"));
}
