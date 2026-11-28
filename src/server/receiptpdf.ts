import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/**
 * Real PDF files for receipts and reports (owner's request, 28 Nov 2026: printing the web page came out blank on some printers).
 * A PDF prints the same everywhere and can be saved or shared on WhatsApp. pdf-lib is pure JavaScript (works on the VPS's old CPU).
 * The built-in Helvetica font has no ₦ sign, so amounts are written "NGN 1,000.00".
 */

export type PdfDoc = {
  title: string;
  /** Big status line under the title, e.g. "SUCCESSFUL". green = good, red = failed, grey = waiting. */
  status: { text: string; tone: "good" | "bad" | "wait" };
  rows: [string, string][];
  /** A big highlighted value (electricity token, exam PIN). */
  highlight?: { label: string; value: string };
  /** A photo (data: URL, JPEG or PNG) shown beside the rows. */
  photo?: string | null;
  footer: string[];
};

const A5: [number, number] = [420, 595];
const ORANGE = rgb(1, 0.576, 0);
const INK = rgb(0.1, 0.1, 0.12);
const GREY = rgb(0.42, 0.45, 0.5);
const TONES = { good: rgb(0.08, 0.5, 0.24), bad: rgb(0.8, 0.15, 0.15), wait: rgb(0.42, 0.45, 0.5) };

/** Keep only characters the standard PDF font can draw (it has no ₦, emoji or most non-Latin letters). */
const safe = (s: string) => s.replace(/₦/g, "NGN ").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[•·]/g, (c) => (c === "•" ? "*" : "-")).replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= width) line = next;
    else {
      if (line) lines.push(line);
      // A single word longer than the line (a long reference) is cut into pieces.
      let rest = w;
      while (font.widthOfTextAtSize(rest, size) > width) {
        let n = rest.length;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      line = rest;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function renderPdf(d: PdfDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(d.title));
  pdf.setAuthor("Wealthora Bet");
  pdf.setCreator("www.wealthorabet.com");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = pdf.addPage(A5);
  const [W, H] = A5;
  const M = 34;
  let y = H - M;

  const newPageIfNeeded = (need: number) => {
    if (y - need < M + 20) {
      page = pdf.addPage(A5);
      y = H - M;
    }
  };

  // Header band.
  page.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: rgb(0.04, 0.04, 0.06) });
  page.drawText("WEALTHORA", { x: M, y: H - 42, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText("BET", { x: M + bold.widthOfTextAtSize("WEALTHORA ", 20), y: H - 42, size: 20, font: bold, color: ORANGE });
  page.drawText("www.wealthorabet.com", { x: M, y: H - 58, size: 8.5, font, color: rgb(0.8, 0.8, 0.85) });
  y = H - 100;

  page.drawText(safe(d.title.toUpperCase()), { x: M, y, size: 13, font: bold, color: INK });
  y -= 20;
  page.drawText(safe(d.status.text), { x: M, y, size: 12, font: bold, color: TONES[d.status.tone] });
  y -= 14;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: rgb(0.85, 0.85, 0.88) });
  y -= 18;

  // Photo on the right (ID reports).
  let textRight = W - M;
  if (d.photo) {
    try {
      const m = /^data:image\/(jpeg|jpg|png);base64,(.+)$/i.exec(d.photo);
      if (m) {
        const bytes = Buffer.from(m[2]!, "base64");
        const img = m[1]!.toLowerCase() === "png" ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const w = 92, h = (img.height / img.width) * w;
        page.drawImage(img, { x: W - M - w, y: y - Math.min(h, 120) + 8, width: w, height: Math.min(h, 120) });
        textRight = W - M - w - 14;
      }
    } catch {
      // A photo that can't be read is left out; the details still print.
    }
  }

  // Rows: label on the left, value (bold, wrapped) on the right of it.
  const labelW = 110;
  for (const [k, v] of d.rows) {
    const lines = wrap(v, bold, 10.5, textRight - M - labelW);
    newPageIfNeeded(lines.length * 14 + 6);
    page.drawText(safe(k), { x: M, y, size: 9.5, font, color: GREY });
    for (const [i, l] of lines.entries()) page.drawText(l, { x: M + labelW, y: y - i * 14, size: 10.5, font: bold, color: INK });
    y -= lines.length * 14 + 6;
  }

  if (d.highlight) {
    y -= 6;
    const lines = wrap(d.highlight.value, bold, 17, W - 2 * M - 20);
    const boxH = 30 + lines.length * 22;
    newPageIfNeeded(boxH + 10);
    page.drawRectangle({ x: M, y: y - boxH + 12, width: W - 2 * M, height: boxH, color: rgb(1, 0.96, 0.9), borderColor: ORANGE, borderWidth: 1.2 });
    page.drawText(safe(d.highlight.label.toUpperCase()), { x: M + 10, y: y - 4, size: 9, font: bold, color: GREY });
    for (const [i, l] of lines.entries()) page.drawText(l, { x: M + 10, y: y - 26 - i * 22, size: 17, font: bold, color: INK });
    y -= boxH + 8;
  }

  y -= 8;
  newPageIfNeeded(20);
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: rgb(0.85, 0.85, 0.88), dashArray: [3, 3] });
  y -= 14;
  for (const f of d.footer) {
    for (const l of wrap(f, font, 8.5, W - 2 * M)) {
      newPageIfNeeded(12);
      page.drawText(l, { x: M, y, size: 8.5, font, color: GREY });
      y -= 11.5;
    }
    y -= 3;
  }
  return pdf.save();
}

/** The HTTP answer for a PDF: opens in the browser's PDF viewer (print or save from there), or downloads with ?download=1. */
export function pdfResponse(bytes: Uint8Array, filename: string, download: boolean): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
