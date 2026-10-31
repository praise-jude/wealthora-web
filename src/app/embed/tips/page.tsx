import type { Metadata } from "next";
import { site } from "@/lib/site";
import { tipsDay, tipsFor } from "@/server/aitips";
import { allTipsRecord } from "@/server/tipsboard";
import { aiOff, gameOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI Tips widget", robots: { index: false, follow: true } };

/**
 * The free embeddable AI Tips widget (shown inside other websites through /widget.js). Read-only public tips with a link back to
 * the site; ?theme=light for light pages, ?n=3..10 tips.
 */
export default async function TipsWidget({ searchParams }: PageProps<"/embed/tips">) {
  const sp = await searchParams;
  const light = sp.theme === "light";
  const n = Math.min(10, Math.max(3, Number(sp.n) || 5));
  const off = (await aiOff("tips")) || (await gameOff("widget"));
  const [tips, record] = off ? [[], null] : await Promise.all([tipsFor(tipsDay()), allTipsRecord(30)]);
  const shown = tips.filter((t) => t.result === "pending" || t.result === "won").slice(0, n);
  const c = light ? { bg: "#ffffff", card: "#f3f4f6", ink: "#111827", muted: "#6b7280", line: "#e5e7eb" } : { bg: "#0b0f19", card: "#151b2b", ink: "#ffffff", muted: "#9ca3af", line: "#232b3d" };
  const link = `${site.url}/tips?utm_source=widget`;

  return (
    <div style={{ background: c.bg, color: c.ink, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", padding: 12, minHeight: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
        <strong style={{ fontSize: 15 }}>⚽ Today&apos;s AI football tips</strong>
        {record?.rate != null && <span style={{ fontSize: 11, color: c.muted }}>30-day hit rate {record.rate}%</span>}
      </div>
      {shown.length === 0 ? (
        <p style={{ fontSize: 13, color: c.muted, margin: "8px 0" }}>Today&apos;s tips are coming soon.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {shown.map((t) => (
            <a key={t.id} href={link} target="_blank" rel="noopener" style={{ display: "flex", alignItems: "center", gap: 8, background: c.card, border: `1px solid ${c.line}`, borderRadius: 10, padding: "8px 10px", textDecoration: "none", color: c.ink }}>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 11, color: c.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.match}</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: t.result === "won" ? "#16a34a" : "#ff9300" }}>{t.label}</span>
              </span>
              <span style={{ fontSize: 13, fontWeight: 800, background: t.result === "won" ? "#16a34a" : "#ff9300", color: "#000", borderRadius: 999, padding: "3px 9px" }}>
                {t.result === "won" ? "WON" : `${Math.round(t.chance / 10)}%`}
              </span>
            </a>
          ))}
        </div>
      )}
      <a href={link} target="_blank" rel="noopener" style={{ display: "block", textAlign: "center", marginTop: 10, fontSize: 12, fontWeight: 700, color: "#ff9300", textDecoration: "none" }}>
        More tips & our record at {new URL(site.url).host} →
      </a>
      <p style={{ textAlign: "center", fontSize: 10, color: c.muted, margin: "6px 0 0" }}>Powered by {site.name} · 18+ · predictions, not guarantees</p>
    </div>
  );
}
