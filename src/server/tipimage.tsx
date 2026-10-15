import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/lib/site";
import { tipsDay, tipsFor, tipsRecord } from "@/server/aitips";

const ORANGE = "#ff9300";
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/**
 * Today's AI tips as a picture: "status" = 1080×1920 for WhatsApp/Instagram Status, "card" = 1200×630 for link previews.
 * `ref` = the sharer's referral code, printed on the picture so sign-ups are credited to them.
 */
export async function tipsImage(kind: "status" | "card", ref?: string | null): Promise<ImageResponse> {
  const day = tipsDay();
  const [tips, record] = await Promise.all([tipsFor(day), tipsRecord(30)]);
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/images/icon-192.png"))).toString("base64")}`;
  const host = new URL(site.url).host.replace(/^www\./, "");
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  const status = kind === "status";
  const shown = tips.filter((t) => t.result === "pending" || t.result === "won").slice(0, status ? 6 : 3);
  const size = status ? { width: 1080, height: 1920 } : { width: 1200, height: 630 };

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(160deg,#0b0f19 0%,#111827 55%,#3b1d02 100%)", color: "#fff", fontFamily: "sans-serif", padding: status ? 72 : 44, gap: status ? 34 : 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={status ? 92 : 56} height={status ? 92 : 56} style={{ borderRadius: 18 }} alt="" />
          <div style={{ display: "flex", fontSize: status ? 46 : 30, fontWeight: 800, letterSpacing: 4 }}>
            WEALTHORA <span style={{ color: ORANGE, marginLeft: 12 }}>BET</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", fontSize: status ? 44 : 26, color: ORANGE, fontWeight: 800 }}>FREE AI FOOTBALL TIPS</div>
          <div style={{ display: "flex", fontSize: status ? 70 : 44, fontWeight: 800, lineHeight: 1.05 }}>{date}</div>
          {record.rate !== null && (
            <div style={{ display: "flex", fontSize: status ? 34 : 22, color: "#d1d5db" }}>
              Last 30 days: {record.won} won · {record.lost} lost · {record.rate}% hit rate
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: status ? 22 : 10, flex: 1 }}>
          {shown.length === 0 && <div style={{ display: "flex", fontSize: status ? 40 : 28, color: "#d1d5db" }}>Today&apos;s tips are coming soon. See them at {host}/tips</div>}
          {shown.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 20, background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.12)", borderRadius: 26, padding: status ? "24px 30px" : "12px 20px" }}>
              <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 6 }}>
                <div style={{ display: "flex", fontSize: status ? 30 : 20, color: "#9ca3af" }}>{cut(t.match, status ? 40 : 46)}</div>
                <div style={{ display: "flex", fontSize: status ? 46 : 28, fontWeight: 800, color: t.result === "won" ? "#22c55e" : ORANGE }}>
                  {cut(t.label, status ? 26 : 34)}
                </div>
              </div>
              <div style={{ display: "flex", fontSize: status ? 44 : 28, fontWeight: 800, background: t.result === "won" ? "#22c55e" : ORANGE, color: "#000", borderRadius: 999, padding: status ? "10px 24px" : "6px 16px" }}>
                {t.result === "won" ? "WON" : `${Math.round(t.chance / 10)}%`}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center", background: ORANGE, color: "#000", borderRadius: 30, padding: status ? "30px 24px" : "12px 20px" }}>
          <div style={{ display: "flex", fontSize: status ? 52 : 30, fontWeight: 800 }}>{host}/tips</div>
          {ref && <div style={{ display: "flex", fontSize: status ? 34 : 22, fontWeight: 700 }}>Join free with my code: {ref}</div>}
        </div>
        <div style={{ display: "flex", justifyContent: "center", fontSize: status ? 26 : 16, color: "#9ca3af" }}>18+ · Predictions, not guarantees · Bet responsibly</div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "public, max-age=600" } },
  );
}

/**
 * The AI Tips Pro teaser picture (1080×1920, for Status / Instagram / the free Telegram channel): how many Pro tips there are
 * today and which matches they're on, locked; never the picks. Gold on black, with the honest 30-day record and the 18+ line.
 */
export async function proTeaserImage(ref?: string | null): Promise<ImageResponse> {
  const GOLD = "#f5b50a";
  const day = tipsDay();
  const [all, record] = await Promise.all([tipsFor(day, true), tipsRecord(30)]);
  const pro = all.filter((t) => t.pro && t.result === "pending");
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/images/icon-192.png"))).toString("base64")}`;
  const host = new URL(site.url).host.replace(/^www\./, "");
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(160deg,#07080c 0%,#16110a 50%,#4a3204 100%)", color: "#fff", fontFamily: "sans-serif", padding: 72, gap: 34 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={92} height={92} style={{ borderRadius: 18 }} alt="" />
          <div style={{ display: "flex", fontSize: 46, fontWeight: 800, letterSpacing: 4 }}>
            WEALTHORA <span style={{ color: GOLD, marginLeft: 12 }}>BET</span>
          </div>
        </div>
        <div style={{ display: "flex", alignSelf: "flex-start", fontSize: 34, fontWeight: 800, color: "#000", background: GOLD, borderRadius: 999, padding: "10px 28px", letterSpacing: 6 }}>💎 AI TIPS PRO</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 800, lineHeight: 1 }}>{pro.length ? `${pro.length} Pro tip${pro.length === 1 ? "" : "s"}` : "AI Tips Pro"}</div>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 800, color: GOLD }}>{pro.length ? `today, ${date}` : date}</div>
          {record.rate !== null && <div style={{ display: "flex", fontSize: 32, color: "#d1d5db" }}>Last 30 days: {record.won} won · {record.lost} lost · {record.rate}%</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, flex: 1 }}>
          {pro.slice(0, 5).map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 20, background: "rgba(255,255,255,0.06)", border: `2px solid rgba(245,181,10,0.35)`, borderRadius: 26, padding: "24px 30px" }}>
              <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 6 }}>
                <div style={{ display: "flex", fontSize: 26, color: "#9ca3af" }}>{cut(t.league, 34)}</div>
                <div style={{ display: "flex", fontSize: 40, fontWeight: 800 }}>{cut(t.match, 30)}</div>
              </div>
              <div style={{ display: "flex", fontSize: 40, fontWeight: 800, color: "#000", background: GOLD, borderRadius: 999, padding: "10px 22px" }}>🔒 PRO</div>
            </div>
          ))}
          {pro.length === 0 && <div style={{ display: "flex", fontSize: 40, color: "#d1d5db" }}>New Pro tips every morning from 08:00.</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center", background: `linear-gradient(90deg,#facc15,${GOLD})`, color: "#000", borderRadius: 30, padding: "30px 24px" }}>
          <div style={{ display: "flex", fontSize: 50, fontWeight: 800 }}>Unlock at {host}/tips</div>
          {ref && <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>Join with my code: {ref}</div>}
        </div>
        <div style={{ display: "flex", justifyContent: "center", fontSize: 26, color: "#9ca3af" }}>18+ · Predictions, not guarantees · Bet responsibly</div>
      </div>
    ),
    { width: 1080, height: 1920, headers: { "Cache-Control": "public, max-age=600" } },
  );
}
