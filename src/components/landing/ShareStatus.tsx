"use client";

import { useState } from "react";
import { FaDownload, FaImage } from "react-icons/fa6";

/** Share today's tips picture straight to WhatsApp Status (phones that can share files), or download it. */
export function ShareStatus({ refCode, text }: { refCode: string | null; text: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const url = `/tips/image${refCode ? `?ref=${encodeURIComponent(refCode)}` : ""}`;

  async function share() {
    setBusy(true);
    setNote(null);
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], "wealthora-tips.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "wealthora-tips.png";
        a.click();
        setNote("Picture saved. Post it to your WhatsApp Status from your gallery.");
      }
    } catch {
      // Cancelled by the user, or sharing isn't available: nothing to do.
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={share} className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          <FaImage aria-hidden /> {busy ? "Making picture…" : "Share to Status"}
        </button>
        <a href={url} download="wealthora-tips.png" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
          <FaDownload aria-hidden /> Download picture
        </a>
      </div>
      {note && <span className="text-xs text-muted">{note}</span>}
      {refCode && <span className="text-xs text-muted">Your referral code {refCode} is printed on the picture, so friends who join are linked to you.</span>}
    </div>
  );
}
