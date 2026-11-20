import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { initials, teamColours, type SocialCard } from "@/lib/socialcard";
import { site } from "@/lib/site";

/**
 * The social media picture for a post: 1080×1080 (Instagram, Facebook, Telegram and WhatsApp Status all take a square).
 * Dark navy broadcast style, electric blue score box, red LIVE tag, WealthoraBet branding; team badges are drawn, never crests.
 */
const NAVY = "#070d24", BLUE = "#1d6bff", RED = "#e11d2a", ORANGE = "#ff9300";
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

function Badge({ name, size }: { name: string; size: number }) {
  const [a, b] = teamColours(name);
  return (
    <div style={{ width: size, height: size, borderRadius: size, display: "flex", alignItems: "center", justifyContent: "center", background: `linear-gradient(135deg, ${a} 0%, ${a} 55%, ${b} 56%, ${b} 100%)`, border: "6px solid rgba(255,255,255,0.85)", boxShadow: "0 0 40px rgba(29,107,255,0.45)" }}>
      <div style={{ display: "flex", fontSize: size * 0.3, fontWeight: 800, color: "#fff", textShadow: "0 2px 6px rgba(0,0,0,0.8)", letterSpacing: 2 }}>{initials(name)}</div>
    </div>
  );
}

function Side({ name }: { name: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22, width: 300, height: 290 }}>
      <Badge name={name} size={190} />
      {/* One line always: long names get a smaller size (and are shortened past 16 letters). */}
      <div style={{ display: "flex", fontSize: name.length > 12 ? 30 : 40, fontWeight: 800, whiteSpace: "nowrap" }}>{cut(name, 16)}</div>
    </div>
  );
}

export async function socialCardImage(card: SocialCard): Promise<ImageResponse> {
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/images/icon-192.png"))).toString("base64")}`;
  const host = new URL(site.url).host.replace(/^www\./, "");
  const tag = card.kind === "live" ? { text: "● LIVE", bg: RED } : card.kind === "ht" ? { text: "HALF-TIME", bg: BLUE } : card.kind === "ft" ? { text: "FULL-TIME", bg: "#16a34a" } : card.kind === "fixtures" ? { text: "TODAY", bg: BLUE } : { text: "NEWS", bg: ORANGE };
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: `radial-gradient(circle at 20% 0%, #13306e 0%, ${NAVY} 55%)`, color: "#fff", fontFamily: "sans-serif", padding: 64, gap: 34 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", padding: "12px 28px", borderRadius: 14, background: tag.bg, fontSize: 36, fontWeight: 800, letterSpacing: 2 }}>{tag.text}</div>
          <div style={{ display: "flex", fontSize: 30, color: "#93c5fd", fontWeight: 700, letterSpacing: 3 }}>
            {card.kind === "fixtures" ? card.day : card.kind === "custom" ? "" : cut(card.league.toUpperCase(), 30)}
          </div>
        </div>

        {(card.kind === "live" || card.kind === "ht" || card.kind === "ft") && (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 44 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <Side name={card.home.name} />
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
                <div style={{ display: "flex", padding: "18px 40px", borderRadius: 26, background: `linear-gradient(180deg, ${BLUE}, #0b3fb3)`, fontSize: 120, fontWeight: 800, boxShadow: "0 0 50px rgba(29,107,255,0.6)" }}>
                  {`${card.score.home} - ${card.score.away}`}
                </div>
                {card.minute && <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: "#dbeafe" }}>{card.minute}</div>}
              </div>
              <Side name={card.away.name} />
            </div>
            {card.event && (
              <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "24px 30px", borderRadius: 22, background: "rgba(255,255,255,0.07)", border: "2px solid rgba(147,197,253,0.35)" }}>
                <div style={{ display: "flex", fontSize: 32, fontWeight: 800, color: "#facc15" }}>Latest:</div>
                <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>{cut(card.event, 48)}</div>
              </div>
            )}
          </div>
        )}

        {card.kind === "fixtures" && (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
              <div style={{ display: "flex", fontSize: 64, fontWeight: 800 }}>Big matches today</div>
              <div style={{ display: "flex", fontSize: 26, color: "#93c5fd" }}>Kick-off (WAT)</div>
            </div>
            {card.matches.slice(0, 7).map((m, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 22, padding: "16px 24px", borderRadius: 18, background: "rgba(255,255,255,0.07)" }}>
                <div style={{ display: "flex", width: 110, fontSize: 32, fontWeight: 800, color: "#93c5fd" }}>{m.time}</div>
                <div style={{ display: "flex", flex: 1, fontSize: 32, fontWeight: 700 }}>{cut(`${m.home} v ${m.away}`, 34)}</div>
                <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>{cut(m.league, 18)}</div>
              </div>
            ))}
          </div>
        )}

        {card.kind === "custom" && (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 28 }}>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.08 }}>{cut(card.title, 70)}</div>
            <div style={{ display: "flex", fontSize: 38, color: "#dbeafe", lineHeight: 1.35 }}>{cut(card.body, 220)}</div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 28px", borderRadius: 22, background: "rgba(29,107,255,0.16)", border: "2px solid rgba(29,107,255,0.5)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={64} height={64} style={{ borderRadius: 14 }} alt="" />
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: 4 }}>
              WEALTHORA<span style={{ color: ORANGE, marginLeft: 10 }}>BET</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#93c5fd" }}>Live scores · {host}</div>
            <div style={{ display: "flex", fontSize: 20, color: "#9ca3af" }}>18+ · Please bet responsibly</div>
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1080 },
  );
}

/**
 * JPEG of the same picture: Instagram's API takes only JPEG. sharp is loaded only here, and only when asked: on a server whose CPU
 * its ready-made builds don't support (an older virtual CPU) it can't load, and then null is returned (the PNG is served instead).
 */
export async function socialCardJpeg(card: SocialCard): Promise<Buffer | null> {
  const png = Buffer.from(await (await socialCardImage(card)).arrayBuffer());
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(png).jpeg({ quality: 88 }).toBuffer();
  } catch {
    return null;
  }
}
