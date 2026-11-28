import { formatDateTime, formatMoney } from "@/lib/format";
import { getCurrentUser } from "@/server/auth";
import { idCheckFor } from "@/server/idservice";
import { pdfResponse, renderPdf } from "@/server/receiptpdf";

export const dynamic = "force-dynamic";

/** A member's ID Verification report as a PDF (only verified checks have one). ?download=1 saves it straight away. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.redirect(new URL("/sign-in", request.url), 303);
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return new Response("Not found", { status: 404 });
  const c = await idCheckFor(user.id, id);
  if (!c || c.status !== "verified") return new Response("Not found", { status: 404 });
  const bytes = await renderPdf({
    title: "Identity verification report",
    status: { text: "VERIFIED", tone: "good" },
    rows: [
      ["Check", c.label],
      ["Number checked", c.number],
      ["Date", formatDateTime(c.createdAt)],
      ["Report ID", `WB-IDV-${c.id}`],
      ...(c.reference ? ([["Partner reference", c.reference]] as [string, string][]) : []),
      ...c.result.fields,
    ],
    photo: c.result.photo,
    footer: [
      `Requested by ${user.name} on Wealthora Bet. The details above were returned from official records through our verification partner at the time shown.`,
      "This is a Wealthora Bet verification report. It is not a government-issued document, ID card or NIMC slip, and must not be used as one.",
      `Fee paid: ${formatMoney(c.price / 100, "NGN", 2)}. To confirm this report, contact support@wealthorabet.com with the Report ID.`,
    ],
  });
  return pdfResponse(bytes, `wealthora-verification-${c.id}.pdf`, new URL(request.url).searchParams.has("download"));
}
