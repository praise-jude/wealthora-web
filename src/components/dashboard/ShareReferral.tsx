"use client";

import { useState } from "react";
import { FaWhatsapp } from "react-icons/fa6";

/** Copy / share the member's personal sign-up link. */
export function ShareReferral({ code, link, reward, note }: { code: string; link: string; reward: string; /** Replaces the default sentence about the referral reward. */ note?: string }) {
  const [copied, setCopied] = useState<"" | "link" | "code">("");
  const message = `Join me on Wealthora Bet and bet on the matches you follow. 18+ only. Sign up with my link: ${link}`;

  async function copy(what: "link" | "code") {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : code);
      setCopied(what);
      setTimeout(() => setCopied(""), 1600);
    } catch {
      // Clipboard can be blocked; the link stays visible to copy by hand.
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg bg-blue p-[22px] text-white">
      <h2 className="m-0 text-base font-bold">Your invite</h2>
      <p className="m-0 text-sm leading-relaxed text-gray-200">
        {note ?? `Earn ${reward} in your Reward wallet when a friend signs up with your link, gets verified and makes a deposit.`}
      </p>
      <div className="flex flex-col gap-2">
        <span className="text-xs text-gray-200">Your code</span>
        <div className="flex items-center gap-2 rounded-xl bg-white/10 py-1.5 pr-1.5 pl-4">
          <span className="flex-1 truncate font-bold tracking-[.08em]">{code}</span>
          <button type="button" onClick={() => copy("code")} className="h-9 min-w-[76px] rounded-full bg-orange px-4 text-[13px] font-bold text-white hover:bg-white hover:text-blue">
            {copied === "code" ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-xs text-gray-200">Your link</span>
        <div className="flex items-center gap-2 rounded-xl bg-white/10 py-1.5 pr-1.5 pl-4">
          <span className="min-w-0 flex-1 truncate text-sm">{link}</span>
          <button type="button" onClick={() => copy("link")} className="h-9 min-w-[76px] rounded-full bg-orange px-4 text-[13px] font-bold text-white hover:bg-white hover:text-blue">
            {copied === "link" ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-11 w-fit items-center gap-2.5 rounded-full bg-white px-6 text-sm font-bold text-blue hover:bg-orange hover:text-white"
      >
        <FaWhatsapp aria-hidden /> Share on WhatsApp
      </a>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </div>
  );
}
