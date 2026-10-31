import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/lib/site";
import { tipsDay, tipsFor, type Tip } from "@/server/aitips";
import { allTipsRecord } from "@/server/tipsboard";

const ORANGE = "#ff9300";
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 2)}...` : t);

/**
 * Today's AI tips as a picture: "status" = 1080×1920 for WhatsApp/Instagram Status, "card" = 1200×630 for link previews.
 * `ref` = the sharer's referral code, printed on the picture so sign-ups are credited to them.
 */
export async function tipsImage(kind: "status" | "card", ref?: string | null): Promise<ImageResponse> {
  const day = tipsDay();
  const [tips, record] = await Promise.all([tipsFor(day), allTipsRecord(30)]);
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
  const [all, record] = await Promise.all([tipsFor(day, true), allTipsRecord(30)]);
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

type CardAcca = { legs: Tip[]; chance: number; odds: number | null } | null;
type Record30 = { won: number; lost: number; rate: number | null };
const PRO_GOLD = "#f5b50a";
const GREEN = "#22c55e";
const RED = "#ef4444";
const longDate = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
const kickoff = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
const logoData = async () => `data:image/png;base64,${(await readFile(join(process.cwd(), "public/images/icon-192.png"))).toString("base64")}`;
const proBg = "linear-gradient(170deg,#07080c 0%,#14100a 55%,#3d2a04 100%)";

function CardHeader({ logo, badge, color }: { logo: string; badge: string; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={72} height={72} style={{ borderRadius: 16 }} alt="" />
        <div style={{ display: "flex", fontSize: 36, fontWeight: 800, letterSpacing: 3 }}>
          WEALTHORA <span style={{ color, marginLeft: 10 }}>BET</span>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: "#000", background: color, borderRadius: 999, padding: "8px 22px", letterSpacing: 3 }}>{badge}</div>
    </div>
  );
}

/**
 * The private AI Tips Pro card for the Pro Telegram channel: every tip of the day (Pro ones in gold), kick-off, pick, chance and
 * odds, then the Pro accumulator. Rendered on the server and uploaded as bytes, so the picks never sit at a public address.
 */
export async function proTipsCard(day: string, tips: Tip[], acca: CardAcca, record: Record30, sponsor?: string | null): Promise<Uint8Array<ArrayBuffer>> {
  const logo = await logoData();
  const shown = tips.slice(0, 20);
  const height = 420 + shown.length * 112 + (acca ? 150 + acca.legs.length * 40 : 0) + 60 + (sponsor ? 40 : 0);
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: proBg, color: "#fff", fontFamily: "sans-serif", padding: 56, gap: 22 }}>
        <CardHeader logo={logo} badge="💎 PRO" color={PRO_GOLD} />
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 800, color: PRO_GOLD, letterSpacing: 4 }}>AI TIPS PRO</div>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.05 }}>{longDate(day)}</div>
          <div style={{ display: "flex", fontSize: 26, color: "#d1d5db" }}>
            {`${shown.length} tips · ${shown.filter((t) => t.pro).length} Pro-only${record.rate !== null ? ` · last 30 days ${record.rate}% (${record.won} won, ${record.lost} lost)` : ""}`}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {shown.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 18, height: 100, background: t.pro ? "rgba(245,181,10,0.10)" : "rgba(255,255,255,0.05)", border: `2px solid ${t.pro ? "rgba(245,181,10,0.55)" : "rgba(255,255,255,0.10)"}`, borderRadius: 22, padding: "0 24px" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 96 }}>
                <div style={{ display: "flex", fontSize: 26, fontWeight: 800 }}>{kickoff(t.startsAt)}</div>
                {t.pro && <div style={{ display: "flex", fontSize: 18, fontWeight: 800, color: PRO_GOLD }}>💎 PRO</div>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>{cut(`${t.match} · ${t.league}`, 52)}</div>
                <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: t.pro ? PRO_GOLD : "#fff" }}>{cut(t.label, 30)}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                <div style={{ display: "flex", fontSize: 32, fontWeight: 800, color: "#000", background: t.pro ? PRO_GOLD : "#e5e7eb", borderRadius: 999, padding: "4px 18px" }}>{`${Math.round(t.chance / 10)}%`}</div>
                {t.odds ? <div style={{ display: "flex", fontSize: 22, color: "#d1d5db" }}>{`odds ${(t.odds / 100).toFixed(2)}`}</div> : null}
              </div>
            </div>
          ))}
        </div>
        {acca && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, background: `linear-gradient(90deg,#facc15,${PRO_GOLD})`, color: "#000", borderRadius: 26, padding: "24px 30px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, fontWeight: 800 }}>
              <span>🎯 Pro accumulator</span>
              <span>{acca.odds ? `odds ${(acca.odds / 100).toFixed(2)}` : `${Math.round(acca.chance * 100)}%`}</span>
            </div>
            {acca.legs.map((t) => (
              <div key={t.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 26 }}>
                <span>{cut(t.match, 38)}</span>
                <span style={{ fontWeight: 800 }}>{cut(t.label, 22)}</span>
              </div>
            ))}
            <div style={{ display: "flex", fontSize: 22 }}>{`All four win together about ${Math.round(acca.chance * 100)}% of the time`}</div>
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: "auto" }}>
          {sponsor && <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: PRO_GOLD }}>{`Sponsored by ${cut(sponsor, 40)}`}</div>}
          <div style={{ display: "flex", fontSize: 24, color: "#d1d5db" }}>Private to Pro members · please don&apos;t share</div>
          <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>18+ · Predictions, not guarantees · Bet responsibly</div>
        </div>
      </div>
    ),
    { width: 1080, height },
  );
  return new Uint8Array(await img.arrayBuffer());
}

/**
 * A day's results as a card: winners first (green, with the odds they won at), then losses (red), the score of each match, the
 * day's tally and, for the Pro channel, how the Pro accumulator did. `pro` = the gold Pro look; the free channel gets orange.
 */
export async function resultsCard(day: string, tips: Tip[], opts: { pro: boolean; acca?: Tip[] | null; record: Record30; sponsor?: string | null; cta?: string | null }): Promise<Uint8Array<ArrayBuffer>> {
  const logo = await logoData();
  const accent = opts.pro ? PRO_GOLD : ORANGE;
  const graded = tips
    .filter((t) => t.result === "won" || t.result === "lost")
    .sort((a, b) => (a.result === b.result ? b.chance - a.chance : a.result === "won" ? -1 : 1))
    .slice(0, 20);
  const won = graded.filter((t) => t.result === "won").length;
  const acca = opts.acca?.length ? opts.acca : null;
  const accaWon = acca ? acca.every((t) => t.result === "won") : false;
  const accaLost = acca ? acca.some((t) => t.result === "lost") : false;
  const accaOdds = acca && acca.every((t) => t.odds) ? acca.reduce((p, t) => p * (t.odds! / 100), 1) : null;
  const height = 460 + graded.length * 96 + (acca ? 110 + acca.length * 40 : 0) + 50 + (opts.sponsor ? 40 : 0) + (opts.cta ? 90 : 0);
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: opts.pro ? proBg : "linear-gradient(170deg,#0b0f19 0%,#111827 55%,#3b1d02 100%)", color: "#fff", fontFamily: "sans-serif", padding: 56, gap: 22 }}>
        <CardHeader logo={logo} badge={opts.pro ? "💎 PRO RESULTS" : "RESULTS"} color={accent} />
        <div style={{ display: "flex", alignItems: "center", gap: 30, marginTop: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 210, height: 210, borderRadius: 999, border: `10px solid ${GREEN}`, background: "rgba(34,197,94,0.12)" }}>
            <div style={{ display: "flex", fontSize: 72, fontWeight: 800, lineHeight: 1 }}>{`${won}/${graded.length}`}</div>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: GREEN }}>WON</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: accent, letterSpacing: 3 }}>{opts.pro ? "AI TIPS PRO RESULTS" : "AI TIPS RESULTS"}</div>
            <div style={{ display: "flex", fontSize: 50, fontWeight: 800, lineHeight: 1.05 }}>{longDate(day)}</div>
            {opts.record.rate !== null && <div style={{ display: "flex", fontSize: 26, color: "#d1d5db" }}>{`Last 30 days: ${opts.record.won} won · ${opts.record.lost} lost · ${opts.record.rate}%`}</div>}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {graded.map((t) => {
            const ok = t.result === "won";
            return (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 18, height: 86, background: ok ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.08)", border: `2px solid ${ok ? "rgba(34,197,94,0.6)" : "rgba(239,68,68,0.35)"}`, borderRadius: 20, padding: "0 22px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 999, background: ok ? "rgba(34,197,94,0.25)" : "rgba(239,68,68,0.2)", color: "#000", fontSize: 30, fontWeight: 800 }}>{ok ? "✅" : "❌"}</div>
                <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                  <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>{`${cut(t.match, 44)}${opts.pro && t.pro ? "  💎" : ""}`}</div>
                  <div style={{ display: "flex", fontSize: 30, fontWeight: 800, color: ok ? "#fff" : "#9ca3af" }}>{`${cut(t.label, 30)}${t.odds && ok ? ` @ ${(t.odds / 100).toFixed(2)}` : ""}`}</div>
                </div>
                <div style={{ display: "flex", fontSize: 30, fontWeight: 800, color: ok ? GREEN : RED }}>{t.score ?? (ok ? "WON" : "LOST")}</div>
              </div>
            );
          })}
        </div>
        {acca && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, background: accaWon ? GREEN : "rgba(255,255,255,0.06)", color: accaWon ? "#000" : "#fff", border: accaWon ? "2px solid #16a34a" : "2px solid rgba(255,255,255,0.15)", borderRadius: 24, padding: "22px 28px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 32, fontWeight: 800 }}>
              <span>{`🎯 Pro accumulator ${accaWon ? "WON!" : accaLost ? "lost" : "still playing"}`}</span>
              {accaOdds ? <span>{`odds ${accaOdds.toFixed(2)}`}</span> : null}
            </div>
            {acca.map((t) => (
              <div key={t.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 24 }}>
                <span>{`${t.result === "won" ? "✅" : t.result === "lost" ? "❌" : "⏳"} ${cut(t.match, 36)}`}</span>
                <span style={{ fontWeight: 800 }}>{cut(t.label, 22)}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: "auto" }}>
          {opts.cta && <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: "#000", background: `linear-gradient(90deg,#facc15,${accent})`, borderRadius: 999, padding: "14px 34px", marginBottom: 8 }}>{opts.cta}</div>}
          {opts.sponsor && <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: accent }}>{`Sponsored by ${cut(opts.sponsor, 40)}`}</div>}
          <div style={{ display: "flex", fontSize: 22, color: "#9ca3af" }}>18+ · Predictions, not guarantees · Bet responsibly</div>
        </div>
      </div>
    ),
    { width: 1080, height },
  );
  return new Uint8Array(await img.arrayBuffer());
}
