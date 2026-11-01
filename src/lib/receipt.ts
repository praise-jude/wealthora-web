/**
 * Receipt Maker API: checks a receipt or invoice sent by a developer and writes it as a one-page A4 PDF (no PDF library needed; the
 * picture version is in src/server/apipictures.tsx). Plain TypeScript with no imports, so scripts can run it too.
 */
export type ReceiptItem = { name: string; qty: number; price: number; total: number };
export type Receipt = {
  kind: "Receipt" | "Invoice"; business: string; address: string; phone: string; number: string; date: string; customer: string; payment: string; note: string;
  items: ReceiptItem[]; subtotal: number; discount: number; taxPct: number; tax: number; total: number;
};
const MAX_ITEMS = 30;
const text = (v: unknown, n: number) => String(v ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, n);
const money = (n: number) => Math.round(n * 100) / 100;

export function parseReceipt(b: Record<string, unknown>): Receipt | { error: string } {
  const business = text(b.business, 60);
  if (!business) return { error: 'Give "business": your business name.' };
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > MAX_ITEMS) return { error: `Give "items": 1 to ${MAX_ITEMS} of {"name", "qty", "price"} (price in naira).` };
  const items: ReceiptItem[] = [];
  for (const raw of b.items as Record<string, unknown>[]) {
    const name = text(raw?.name, 48), qty = Number(raw?.qty ?? 1), price = Number(raw?.price);
    if (!name || !(qty > 0) || !(qty <= 1e6) || !(price >= 0) || !(price <= 1e11)) return { error: 'Each item needs a "name", a "qty" above 0 and a "price" of 0 or more.' };
    items.push({ name, qty, price: money(price), total: money(qty * price) });
  }
  const subtotal = money(items.reduce((a, i) => a + i.total, 0));
  const discount = Number(b.discount ?? 0), taxPct = Number(b.taxPct ?? 0);
  if (!(discount >= 0) || discount > subtotal) return { error: '"discount" must be between 0 and the subtotal.' };
  if (!(taxPct >= 0) || taxPct > 100) return { error: '"taxPct" must be between 0 and 100.' };
  const tax = money(((subtotal - discount) * taxPct) / 100);
  const date = text(b.date, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: '"date" must look like 2026-11-01.' };
  return {
    kind: b.kind === "invoice" ? "Invoice" : "Receipt", business, address: text(b.address, 90), phone: text(b.phone, 30), number: text(b.number, 30),
    date: date || new Date().toISOString().slice(0, 10), customer: text(b.customer, 60), payment: text(b.payment, 40), note: text(b.note, 120),
    items, subtotal, discount: money(discount), taxPct, tax, total: money(subtotal - discount + tax),
  };
}

export const ngn = (n: number) => `NGN ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The built-in PDF fonts only have Latin letters: anything else prints as "?". ( ) and \ are special inside a PDF string.
const pdfText = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, "\\$&");

/** One-page A4 PDF of a checked receipt. */
export function receiptPdf(r: Receipt): Uint8Array {
  const out: string[] = [];
  const at = (x: number, y: number, s: string, size = 10, font = "F1") => out.push(`BT /${font} ${size} Tf ${x} ${y} Td (${pdfText(s)}) Tj ET`);
  // Amounts use the fixed-width font (each letter 0.6 of the size wide), so they line up on the right.
  const right = (x: number, y: number, s: string, size = 10, font = "F3") => at(x - s.length * size * 0.6, y, s, size, font);
  const rule = (y: number) => out.push(`0.8 G 0.5 w 48 ${y} m 547 ${y} l S`);
  let y = 790;
  at(48, y, r.business, 18, "F2");
  right(547, y, r.kind.toUpperCase(), 14, "F4");
  for (const line of [r.address, r.phone]) if (line) at(48, (y -= 15), line, 9);
  y -= 26;
  if (r.customer) at(48, y, `${r.kind === "Invoice" ? "Bill to" : "Customer"}: ${r.customer}`);
  right(547, y, r.date, 10);
  if (r.number) { y -= 14; right(547, y, `No. ${r.number}`, 10); }
  y -= 22;
  at(48, y, "Item", 10, "F2"); at(330, y, "Qty", 10, "F2"); right(450, y, "Price", 10, "F4"); right(547, y, "Amount", 10, "F4");
  rule((y -= 7));
  for (const i of r.items) {
    y -= 15;
    at(48, y, i.name); at(330, y, String(i.qty));
    right(450, y, i.price.toLocaleString("en-US", { minimumFractionDigits: 2 }), 9); right(547, y, i.total.toLocaleString("en-US", { minimumFractionDigits: 2 }), 9);
  }
  rule((y -= 8));
  const sum = (label: string, n: number, bold = false) => { y -= 15; at(340, y, label, 10, bold ? "F2" : "F1"); right(547, y, ngn(n), bold ? 11 : 10, bold ? "F4" : "F3"); };
  sum("Subtotal", r.subtotal);
  if (r.discount) sum("Discount", -r.discount);
  if (r.tax) sum(`Tax (${r.taxPct}%)`, r.tax);
  sum("Total", r.total, true);
  if (r.payment) at(48, (y -= 26), `Payment: ${r.payment}`, 9);
  if (r.note) at(48, (y -= 15), r.note, 9);

  const content = out.join("\n");
  const font = (base: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    font("Helvetica"), font("Helvetica-Bold"), font("Courier"), font("Courier-Bold"),
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // One character, one byte (Latin-1), so the offsets above stay right.
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 0xff);
}
