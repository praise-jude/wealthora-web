import type { CSSProperties, ReactNode } from "react";

/**
 * Our own cover art for every game tile: a colour theme, a background pattern and a glow, drawn with CSS only (no image
 * files to download, so the Games page stays fast). The game's icon is the big picture on top.
 */
type Motif = "rays" | "dots" | "grid" | "stripes" | "rings";
const THEMES: Record<string, [from: string, to: string, accent: string, motif: Motif]> = {
  rocket: ["#1a0b3d", "#6a1b9a", "#ff6d00", "rays"],
  danfo: ["#f9a825", "#e65100", "#fff59d", "stripes"],
  jet: ["#0d47a1", "#00b0ff", "#e1f5fe", "rays"],
  mines: ["#0b3d1f", "#00695c", "#69f0ae", "grid"],
  livewheel: ["#880e4f", "#4a148c", "#ff80ab", "rings"],
  keno80: ["#01579b", "#0288d1", "#80d8ff", "dots"],
  lotto90: ["#b71c1c", "#e65100", "#ffd54f", "dots"],
  lucky6: ["#33691e", "#9e9d24", "#f4ff81", "dots"],
  penalty: ["#1b5e20", "#43a047", "#ffffff", "stripes"],
  scratch: ["#e65100", "#ffa000", "#fff8e1", "stripes"],
  whot: ["#3e2723", "#bf360c", "#ffab91", "stripes"],
  poker: ["#0d3b26", "#1b5e20", "#ffd700", "dots"],
  dragon: ["#5d0000", "#d50000", "#ffd600", "rays"],
  baccarat: ["#1a237e", "#4527a0", "#ffd54f", "rings"],
  blackjack: ["#003d33", "#00796b", "#ffd54f", "dots"],
  roulette: ["#3b0000", "#b71c1c", "#ffd700", "rings"],
  hilo: ["#1c262b", "#455a64", "#4fc3f7", "grid"],
  race: ["#3e2723", "#795548", "#ffcc80", "stripes"],
  slots: ["#4a148c", "#aa00ff", "#ffea00", "rays"],
  keno: ["#004d52", "#00838f", "#84ffff", "dots"],
  plinko: ["#311b92", "#c51162", "#ea80fc", "dots"],
  dice: ["#7f0000", "#ad1457", "#ffffff", "grid"],
  wheel: ["#bf360c", "#ff6d00", "#ffe0b2", "rays"],
  coin: ["#c17900", "#ffb300", "#fffde7", "rings"],
  cup: ["#1b5e20", "#c79100", "#ffeb3b", "rays"],
  ludo: ["#b71c1c", "#1565c0", "#ffeb3b", "grid"],
  dogs: ["#263238", "#546e7a", "#ffab40", "stripes"],
  horses: ["#3e2723", "#2e7d32", "#ffe082", "stripes"],
  tennis: ["#1b5e20", "#558b2f", "#eeff41", "grid"],
  ayo: ["#4e342e", "#8d6e63", "#c5e1a5", "dots"],
  boxing: ["#212121", "#b71c1c", "#ff5252", "rays"],
  basketball: ["#bf360c", "#e65100", "#ffcc80", "rings"],
  instant: ["#0d1b4d", "#1a237e", "#ff9100", "rays"],
  virtual: ["#0b3d1f", "#0d47a1", "#b9f6ca", "stripes"],
};
const FALLBACK: [string, string, string, Motif] = ["#0f2847", "#21477a", "#ff9300", "rays"];

const PATTERN: Record<Motif, string> = {
  rays: "repeating-conic-gradient(from 0deg at 72% 45%, rgb(255 255 255 / 0.09) 0deg 9deg, transparent 9deg 18deg)",
  dots: "radial-gradient(rgb(255 255 255 / 0.16) 1.5px, transparent 1.7px) 0 0 / 16px 16px",
  grid: "linear-gradient(rgb(255 255 255 / 0.08) 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, rgb(255 255 255 / 0.08) 1px, transparent 1px) 0 0 / 22px 22px",
  stripes: "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.07) 0 12px, transparent 12px 24px)",
  rings: "repeating-radial-gradient(circle at 72% 45%, rgb(255 255 255 / 0.1) 0 2px, transparent 2px 18px)",
};

export function GameArt({ game, icon, name, tag }: { game: string; icon: ReactNode; name: string; tag: string }) {
  const [from, to, accent, motif] = THEMES[game] ?? FALLBACK;
  const bg: CSSProperties = {
    background: `radial-gradient(circle at 72% 45%, ${accent}55 0%, transparent 48%), ${PATTERN[motif]}, linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
  };
  return (
    <div className="relative aspect-[16/10] overflow-hidden" style={bg}>
      {/* Two faint copies of the picture give the scene some depth. */}
      <span aria-hidden className="absolute -left-3 top-2 rotate-[-18deg] text-[3.2rem] opacity-15" style={{ color: accent }}>
        {icon}
      </span>
      <span aria-hidden className="absolute bottom-6 left-[42%] rotate-[14deg] text-[2rem] opacity-20" style={{ color: accent }}>
        {icon}
      </span>
      <span
        aria-hidden
        className="absolute right-[8%] top-1/2 -translate-y-1/2 rotate-[-8deg] text-[4.6rem] transition-transform duration-300 group-hover:rotate-0 group-hover:scale-110 sm:text-[5.4rem]"
        style={{ color: accent, filter: `drop-shadow(0 6px 14px rgb(0 0 0 / 0.45)) drop-shadow(0 0 18px ${accent}88)` }}
      >
        {icon}
      </span>
      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm sm:text-[11px]">{tag}</span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pt-8 pb-2 text-base font-extrabold leading-tight text-white [text-shadow:0_2px_6px_rgb(0_0_0/0.6)] sm:text-lg">
        {name}
      </span>
    </div>
  );
}
