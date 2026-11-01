import { ImageResponse } from "next/og";
import { ngn, type Receipt } from "@/lib/receipt";

/**
 * Pictures for the developer API, made only from what the caller sends. Their logos aren't fetched (a URL from a customer must never
 * make our server call out), so the brand is their name and colour.
 */
const BG = "linear-gradient(160deg,#0b0f19 0%,#111827 100%)";
const text = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const STATUS_COLOUR: Record<string, string> = { won: "#22c55e", lost: "#ef4444" };
const MAX_PICKS = 8;

export type Pick = { match: string; pick: string; odds: string; result: string };
export type Picture = { brand: string; title: string; subtitle: string; footer: string; accent: string; format: "status" | "card"; picks: Pick[] };

export function parsePicture(b: Record<string, unknown>): Picture | { error: string } {
  const brand = text(b.brand, 30);
  if (!brand) return { error: 'Give "brand": the name to print on the picture.' };
  if (!Array.isArray(b.picks) || !b.picks.length || b.picks.length > MAX_PICKS) return { error: `Give "picks": 1 to ${MAX_PICKS} of {"match", "pick", "odds", "result"}.` };
  const picks = (b.picks as Record<string, unknown>[]).map((p) => {
    const odds = Number(p?.odds);
    return { match: text(p?.match, 44), pick: text(p?.pick, 34), odds: odds > 1 && odds < 10_000 ? odds.toFixed(2) : "", result: p?.result === "won" || p?.result === "lost" ? p.result : "" };
  });
  if (picks.some((p) => !p.match || !p.pick)) return { error: 'Each pick needs a "match" and a "pick".' };
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(b.accent ?? "")) ? String(b.accent) : "#ff9300";
  return { brand, title: text(b.title, 40) || "Today's picks", subtitle: text(b.subtitle, 60), footer: text(b.footer, 60), accent, format: b.format === "card" ? "card" : "status", picks };
}

/** A customer's picks as a picture: "status" = 1080×1920 for WhatsApp/Instagram, "card" = 1200×630 for Telegram and link previews. */
export function pictureImage(p: Picture): ImageResponse {
  const s = p.format === "status";
  const picks = s ? p.picks : p.picks.slice(0, 4);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: "#fff", fontFamily: "sans-serif", padding: s ? 72 : 40, gap: s ? 32 : 14 }}>
        <div style={{ display: "flex", fontSize: s ? 46 : 30, fontWeight: 800, letterSpacing: 3, color: p.accent }}>{p.brand.toUpperCase()}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", fontSize: s ? 72 : 42, fontWeight: 800, lineHeight: 1.05 }}>{p.title}</div>
          {p.subtitle && <div style={{ display: "flex", fontSize: s ? 34 : 22, color: "#d1d5db" }}>{p.subtitle}</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: s ? 20 : 8, flex: 1 }}>
          {picks.map((x, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.12)", borderRadius: 24, padding: s ? "22px 30px" : "8px 20px" }}>
              <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 4 }}>
                <div style={{ display: "flex", fontSize: s ? 28 : 18, color: "#9ca3af" }}>{x.match}</div>
                <div style={{ display: "flex", fontSize: s ? 40 : 24, fontWeight: 800, color: STATUS_COLOUR[x.result] ?? p.accent }}>{x.pick}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                {x.odds && <div style={{ display: "flex", fontSize: s ? 38 : 24, fontWeight: 800 }}>{x.odds}</div>}
                {x.result && <div style={{ display: "flex", fontSize: s ? 26 : 16, fontWeight: 800, color: STATUS_COLOUR[x.result] }}>{x.result.toUpperCase()}</div>}
              </div>
            </div>
          ))}
        </div>
        {p.footer && <div style={{ display: "flex", fontSize: s ? 32 : 20, fontWeight: 700 }}>{p.footer}</div>}
        <div style={{ display: "flex", fontSize: s ? 24 : 15, color: "#9ca3af" }}>18+ · Bet responsibly · No win is guaranteed</div>
      </div>
    ),
    s ? { width: 1080, height: 1920 } : { width: 1200, height: 630 },
  );
}

/** A receipt or invoice as a picture to send on WhatsApp; it grows with the number of items. */
export function receiptImage(r: Receipt): ImageResponse {
  const row = (label: string, value: string, strong = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: strong ? 34 : 26, fontWeight: strong ? 800 : 400 }}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
  const height = 620 + r.items.length * 76 + (r.discount ? 40 : 0) + (r.tax ? 40 : 0) + (r.address ? 34 : 0) + (r.phone ? 34 : 0) + (r.customer ? 40 : 0) + (r.number ? 40 : 0) + (r.payment ? 40 : 0) + (r.note ? 40 : 0);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fff", color: "#111827", fontFamily: "sans-serif", padding: 60, gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 44, fontWeight: 800, maxWidth: 720 }}>{r.business}</div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: "#6b7280" }}>{r.kind.toUpperCase()}</div>
        </div>
        {r.address && <div style={{ display: "flex", fontSize: 24, color: "#6b7280" }}>{r.address}</div>}
        {r.phone && <div style={{ display: "flex", fontSize: 24, color: "#6b7280" }}>{r.phone}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 18, color: "#374151" }}>
          {row("Date", r.date)}
          {r.number && row("No.", r.number)}
          {r.customer && row(r.kind === "Invoice" ? "Bill to" : "Customer", r.customer)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", borderTop: "2px solid #e5e7eb", borderBottom: "2px solid #e5e7eb", padding: "14px 0", marginTop: 14 }}>
          {r.items.map((i, n) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 76 }}>
              <div style={{ display: "flex", flexDirection: "column", maxWidth: 640 }}>
                <span style={{ fontSize: 26 }}>{i.name}</span>
                <span style={{ fontSize: 20, color: "#6b7280" }}>{i.qty} × {ngn(i.price)}</span>
              </div>
              <span style={{ fontSize: 26, fontWeight: 700 }}>{ngn(i.total)}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
          {row("Subtotal", ngn(r.subtotal))}
          {r.discount > 0 && row("Discount", ngn(-r.discount))}
          {r.tax > 0 && row(`Tax (${r.taxPct}%)`, ngn(r.tax))}
          {row("Total", ngn(r.total), true)}
        </div>
        {r.payment && <div style={{ display: "flex", fontSize: 24, color: "#374151", marginTop: 12 }}>Payment: {r.payment}</div>}
        {r.note && <div style={{ display: "flex", fontSize: 24, color: "#374151" }}>{r.note}</div>}
      </div>
    ),
    { width: 1000, height },
  );
}
