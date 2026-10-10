"use client";

import { FaAndroid } from "react-icons/fa6";

export const APK_URL = "/downloads/wealthora-bet.apk";

/** The Android APK download button. Counts the download (for Admin → Overview) before the file starts. */
export function ApkDownload({ className, label = "Download for Android" }: { className?: string; label?: string }) {
  return (
    <a
      href={APK_URL}
      download="wealthora-bet.apk"
      onClick={() => {
        try {
          const visitor = localStorage.getItem("wl-dev");
          navigator.sendBeacon?.("/api/visit", new Blob([JSON.stringify({ download: "apk", visitor })], { type: "application/json" }));
        } catch {
          // counting is best-effort; the download goes ahead anyway
        }
      }}
      className={className ?? "inline-flex h-12 items-center gap-2 rounded-xl bg-[#3ddc84] px-5 text-base font-extrabold text-black no-underline hover:brightness-95"}
    >
      <FaAndroid aria-hidden className="text-xl" /> {label}
    </a>
  );
}
