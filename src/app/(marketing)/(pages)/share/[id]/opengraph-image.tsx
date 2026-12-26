import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { formatOdds } from "@/lib/betting";
import { site } from "@/lib/site";
import { getShare } from "@/server/shares";

export const alt = "A Wealthora Bet ticket";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The picture font has no naira sign, so amounts are written "NGN 2,350".
const ngn = (kobo: number) => `NGN ${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const ORANGE = "#ff9300";

/** The ticket as a picture: shown as the link preview when a share link is posted, and downloadable from the share page. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const share = await getShare(id);
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/images/icon-192.png"))).toString("base64")}`;
  const host = new URL(site.url).host.replace(/^www\./, "");

  if (!share) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#000", color: "#fff", fontSize: 56, fontWeight: 800 }}>
          {site.name}
        </div>
      ),
      size,
    );
  }

  const shown = share.legs.slice(0, 5);
  const more = share.legs.length - shown.length;
  const headline =
    share.status === "won" ? (share.result !== null ? `WON ${ngn(share.result)}` : "WINNER!") : share.status === "cashed" ? "CASHED OUT" : share.status === "lost" ? "My ticket" : share.legs.length > 1 ? "My accumulator" : "My pick";
  const legMark = (s: string) => (s === "won" ? "✓" : s === "lost" ? "✗" : s === "void" ? "–" : "•");

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0b0f19", color: "#fff", fontFamily: "sans-serif", padding: 48 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={56} height={56} style={{ borderRadius: 14 }} alt="" />
            <div style={{ display: "flex", fontSize: 30, fontWeight: 800, letterSpacing: 4 }}>
              WEALTHORA <span style={{ color: ORANGE, marginLeft: 12 }}>BET</span>
            </div>
            {share.demo && <div style={{ display: "flex", marginLeft: "auto", fontSize: 22, padding: "6px 16px", borderRadius: 999, background: "#1f2937", color: "#d1d5db" }}>Demo money</div>}
          </div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 800, color: share.status === "won" ? ORANGE : "#fff", lineHeight: 1.05 }}>{headline}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
            {shown.map((l, i) => {
              // Labels are "Home v Away: pick"; the pick is what matters, the match goes small above it.
              const at = l.label.indexOf(": ");
              const match = at > 0 ? l.label.slice(0, at) : "";
              const pick = at > 0 ? l.label.slice(at + 2) : l.label;
              const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, background: "#111827", borderRadius: 14, padding: shown.length > 3 ? "6px 20px" : "10px 20px" }}>
                  <span style={{ fontSize: 28, color: l.status === "lost" ? "#f87171" : l.status === "won" ? "#4ade80" : ORANGE, width: 24 }}>{legMark(l.status)}</span>
                  <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                    {match && <span style={{ fontSize: 18, color: "#9ca3af" }}>{cut(match, 60)}</span>}
                    <span style={{ fontSize: shown.length > 3 ? 24 : 28 }}>{cut(pick, 40)}</span>
                  </div>
                  <span style={{ fontSize: 28 }}>{formatOdds(l.odds)}</span>
                </div>
              );
            })}
            {more > 0 && <div style={{ display: "flex", fontSize: 24, color: "#9ca3af", paddingLeft: 20 }}>+ {more} more pick{more === 1 ? "" : "s"}</div>}
          </div>
          <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>{`Shared by ${share.by} · ${host} · 18+ only. Bet responsibly.`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 300, marginLeft: 36, gap: 18, justifyContent: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", background: "#111827", borderRadius: 20, padding: 24 }}>
            <span style={{ fontSize: 24, color: "#9ca3af" }}>Total odds</span>
            <span style={{ fontSize: 60, fontWeight: 800 }}>{formatOdds(share.odds)}</span>
            {share.stake !== null && <span style={{ fontSize: 24, color: "#d1d5db" }}>{`Stake ${ngn(share.stake)}`}</span>}
            {share.result !== null && share.status === "open" && <span style={{ fontSize: 24, color: ORANGE }}>{`Pays ${ngn(share.result)}`}</span>}
          </div>
          {share.code ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: ORANGE, borderRadius: 20, padding: 24 }}>
              <span style={{ fontSize: 24, color: "#fff" }}>Booking code</span>
              <span style={{ fontSize: 50, letterSpacing: 4, color: "#fff" }}>{share.code}</span>
              <span style={{ fontSize: 20, color: "#fff" }}>Load these picks on {host}</span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: ORANGE, borderRadius: 20, padding: 24 }}>
              <span style={{ fontSize: 30, fontWeight: 800, color: "#fff" }}>Join me on</span>
              <span style={{ fontSize: 30, fontWeight: 800, color: "#fff" }}>{host}</span>
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );
}
