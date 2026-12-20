"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaCopy, FaDownload, FaTelegram, FaWhatsapp } from "react-icons/fa6";
import { joinAmbassadorAction } from "@/app/actions/ambassador";

/** Join/leave, the member's link, and ready-to-share captions and pictures. */
export function AmbassadorKit({ joined, link, code, site }: { joined: boolean; link: string; code: string; site: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const captions = [
    `⚽ Free AI football tips every morning, with the real chance of each pick and honest results. Join Wealthora free with my code ${code}: ${link}`,
    `🏆 Think you know football? Beat the AI in the free weekly Tipster Battle and win airtime. Join with my link: ${link}`,
    `📲 Pay your airtime, data, light and DStv, and get free daily football tips, all in one app. Sign up with my code ${code}: ${link}`,
  ];
  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => setMsg("Copied. Paste it in WhatsApp, Telegram or Facebook."));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await joinAmbassadorAction(!joined);
              setMsg(r.ok ? (r.message ?? null) : (r.error ?? null));
              router.refresh();
            })
          }
          className={joined ? "h-11 rounded-lg border border-line px-4 text-sm font-bold" : "h-11 rounded-lg bg-orange px-5 text-sm font-extrabold text-white hover:bg-blue"}
        >
          {joined ? "Leave the ambassador table" : "Join as an Ambassador"}
        </button>
        {msg && <span className="text-sm text-success">{msg}</span>}
      </div>

      <div className="flex flex-col gap-2 rounded-lg bg-field p-4">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">Your link</span>
        <code className="break-all text-sm">{link}</code>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => copy(link)} className="inline-flex h-9 items-center gap-2 rounded-md bg-orange px-3 text-xs font-bold text-white">
            <FaCopy aria-hidden /> Copy link
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(captions[0]!)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-md bg-success px-3 text-xs font-bold text-white no-underline">
            <FaWhatsapp aria-hidden /> Share on WhatsApp
          </a>
          <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(captions[0]!)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-md bg-[#229ED9] px-3 text-xs font-bold text-white no-underline">
            <FaTelegram aria-hidden /> Telegram
          </a>
        </div>
        <span className="text-xs text-muted">Your code: <strong>{code}</strong></span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold">Ready-made captions</span>
        {captions.map((c) => (
          <div key={c} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3 text-sm">
            <span className="text-body">{c}</span>
            <button type="button" onClick={() => copy(c)} aria-label="Copy caption" className="shrink-0 rounded-md border border-line p-2 hover:border-orange">
              <FaCopy aria-hidden />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold">Pictures to post</span>
        <div className="flex flex-wrap gap-2">
          <a href={`/tips/image?ref=${encodeURIComponent(code)}`} download="wealthora-tips.png" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
            <FaDownload aria-hidden /> Today&apos;s tips with your code (Status size)
          </a>
          <a href="/images/logo-full.png?v=3" download="wealthora-logo.png" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
            <FaDownload aria-hidden /> Wealthora logo
          </a>
          <a href="/images/icon-512.png?v=3" download="wealthora-icon.png" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-bold text-ink no-underline hover:border-orange">
            <FaDownload aria-hidden /> App icon
          </a>
        </div>
        <span className="text-xs text-muted">
          The tips picture changes every day, so post a fresh one each morning. App download link to share: {site}/app
        </span>
      </div>
      <p className="m-0 text-xs text-muted">
        Please share honestly: never promise sure wins, don&apos;t spam groups, and never invite anyone under 18. Accounts made only to collect points are removed.
      </p>
    </div>
  );
}
