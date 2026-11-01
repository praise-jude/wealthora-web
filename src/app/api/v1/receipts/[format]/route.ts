import { parseReceipt, receiptPdf } from "@/lib/receipt";
import { receiptImage } from "@/server/apipictures";
import { file, guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Receipt Maker: POST /api/v1/receipts/pdf or /png with the receipt as JSON (see /developers); the file comes straight back. */
export async function POST(request: Request, { params }: { params: Promise<{ format: string }> }) {
  const g = await guard(request, "receipts");
  if (!g.ok) return g.res;
  const format = (await params).format;
  if (format !== "pdf" && format !== "png") return json({ error: "Use /api/v1/receipts/pdf or /api/v1/receipts/png." }, 404);
  const r = parseReceipt(((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in r) return json(r, 400);
  return format === "pdf" ? file(new Blob([receiptPdf(r).slice()]), "application/pdf") : file(await receiptImage(r).arrayBuffer(), "image/png");
}
