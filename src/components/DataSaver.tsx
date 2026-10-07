"use client";

import { useRouter } from "next/navigation";

export const LITE_COOKIE = "lite";

/** Data saver: hides photos, stops animations and checks for updates less often. Remembered on this device for a year. */
export function DataSaverToggle({ on, compact }: { on: boolean; compact?: boolean }) {
  const router = useRouter();
  return (
    <label className={`flex items-start gap-3 ${compact ? "text-xs" : "text-sm"}`}>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          document.cookie = `${LITE_COOKIE}=${e.target.checked ? "1" : ""}; path=/; max-age=${e.target.checked ? 31536000 : 0}; samesite=lax`;
          router.refresh();
        }}
        className="mt-0.5 size-4 accent-orange"
      />
      <span>
        <strong>Data saver</strong>
        {!compact && <span className="block text-xs text-muted">Hides photos, turns off animations and checks for updates less often. Good for slow networks and small data plans.</span>}
      </span>
    </label>
  );
}
