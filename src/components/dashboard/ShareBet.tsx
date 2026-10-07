"use client";

import { useState } from "react";
import { FaDownload, FaFacebookF, FaLink, FaShareNodes, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { shareBetAction } from "@/app/actions/bets";
import { cn } from "@/components/ui/cn";

const btn = "inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink no-underline hover:border-orange hover:text-orange disabled:opacity-60";

/**
 * Share a bet: a public link whose preview is a picture of the ticket, with a booking code while the picks can still be bet on
 * and the member's referral code on the "Join" button. Stake and winnings are left off unless the member ticks the box.
 */
export function ShareBet({ betId, won }: { betId: string; won: boolean }) {
  const [open, setOpen] = useState(false);
  const [amounts, setAmounts] = useState(false);
  const [link, setLink] = useState<{ url: string; code: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  async function make(withAmounts: boolean) {
    setBusy(true);
    setNote(null);
    const r = await shareBetAction(betId, withAmounts);
    setBusy(false);
    if (r?.id) setLink({ url: `${window.location.origin}/share/${r.id}`, code: r.code ?? null });
    else setNote({ text: r?.error ?? "Couldn't make a share link. Try again.", error: true });
  }

  const text = link ? (won ? "I won on Wealthora Bet!" : link.code ? `My picks on Wealthora Bet. Booking code ${link.code}` : "My ticket on Wealthora Bet") : "";
  const enc = encodeURIComponent;

  if (!open)
    return (
      <button
        type="button"
        className={cn(btn, "w-fit")}
        onClick={() => {
          setOpen(true);
          void make(false);
        }}
      >
        <FaShareNodes aria-hidden /> Share
      </button>
    );

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-field p-3">
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={amounts}
          disabled={busy}
          className="size-4 accent-orange"
          onChange={(e) => {
            setAmounts(e.target.checked);
            void make(e.target.checked);
          }}
        />
        Show my stake and {won ? "winnings" : "possible winnings"}
      </label>
      {note && <p className={cn("m-0 text-xs", note.error ? "text-danger" : "text-success")}>{note.text}</p>}
      {busy && !link && <p className="m-0 text-xs text-muted">Making your share link…</p>}
      {link && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${new URL(link.url).pathname}/ticket.png`} alt="Your ticket picture" className="h-auto w-full max-w-md rounded-lg" />
          {link.code && (
            <span className="text-xs text-body">
              Booking code <strong className="font-mono text-sm tracking-widest text-ink">{link.code}</strong>
              <button type="button" className="ml-2 font-semibold text-orange underline" onClick={() => navigator.clipboard?.writeText(link.code!).then(() => setNote({ text: "Code copied." }))}>
                Copy
              </button>
            </span>
          )}
          <div className="flex flex-wrap gap-1.5">
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button type="button" className={btn} onClick={() => navigator.share({ title: "Wealthora Bet", text, url: link.url }).catch(() => {})}>
                <FaShareNodes aria-hidden /> Share…
              </button>
            )}
            <a className={btn} href={`https://wa.me/?text=${enc(`${text} ${link.url}`)}`} target="_blank" rel="noopener noreferrer">
              <FaWhatsapp aria-hidden /> WhatsApp
            </a>
            <a className={btn} href={`https://x.com/intent/post?text=${enc(text)}&url=${enc(link.url)}`} target="_blank" rel="noopener noreferrer">
              <FaXTwitter aria-hidden /> X
            </a>
            <a className={btn} href={`https://www.facebook.com/sharer/sharer.php?u=${enc(link.url)}`} target="_blank" rel="noopener noreferrer">
              <FaFacebookF aria-hidden /> Facebook
            </a>
            <button type="button" className={btn} onClick={() => navigator.clipboard?.writeText(link.url).then(() => setNote({ text: "Link copied." }))}>
              <FaLink aria-hidden /> Copy link
            </button>
            <a className={btn} href={`${new URL(link.url).pathname}/ticket.png`} download="wealthora-ticket.png">
              <FaDownload aria-hidden /> Picture
            </a>
          </div>
          <span className="text-[11px] text-muted">Anyone with the link can see this ticket and your first name. {link.code ? "Friends can load the same picks with the booking code." : ""}</span>
        </>
      )}
    </div>
  );
}
