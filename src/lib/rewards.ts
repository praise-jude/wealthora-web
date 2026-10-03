/** Read & Earn helpers. The amounts (points, point value, daily limit) are admin-editable settings; see lib/settings.ts. */
export const formatPoints = (points: number) => `${points.toLocaleString("en-US")} point${points === 1 ? "" : "s"}`;

/** Reading time we require before a reward can be claimed: 60% of normal reading speed, between 15 and 120 seconds. */
export function minSecondsFor(words: number): number {
  return Math.min(120, Math.max(15, Math.round(((words / 230) * 60) * 0.6)));
}

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
