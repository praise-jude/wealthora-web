/**
 * Live Wheel: one shared 25-segment wheel spins every 2 minutes for everyone. Bet on a value; if the wheel stops on it you get
 * that many times your stake. Segment counts make every bet return 96%: 2x on 12 segments, 4x on 6, 6x on 4, 12x on 2, 24x on 1.
 */
export const LW_MS = 2 * 60_000;
export const LW_CLOSE_MS = 10_000;
/** The wheel spins for this long after the spin time. */
export const LW_SPIN_MS = 8_000;
export const LW_VALUES = [2, 4, 6, 12, 24] as const;
/** Segment order around the wheel (values spread out evenly). */
export const LW_SEGMENTS = [2, 4, 2, 6, 2, 4, 2, 12, 2, 6, 2, 4, 24, 4, 2, 6, 2, 4, 2, 12, 2, 6, 2, 4, 2];
export const LW_COLOURS: Record<number, string> = { 2: "#2563eb", 4: "#16a34a", 6: "#9333ea", 12: "#ea580c", 24: "#facc15" };
export const lwSpinAt = (n: number) => (n + 1) * LW_MS;
export const lwSpinFor = (t: number) => Math.floor(t / LW_MS);
