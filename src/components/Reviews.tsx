"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaStar } from "react-icons/fa6";
import { setReviewAction, submitReviewAction } from "@/app/actions/reviews";
import type { Review } from "@/server/proof";

export function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <FaStar key={i} aria-hidden style={{ width: size, height: size }} className={i <= n ? "text-yellow-400" : "text-white/20"} />
      ))}
    </span>
  );
}

/** A member's review form (dashboard). */
export function ReviewForm({ mine }: { mine: Review | null }) {
  const router = useRouter();
  const [rating, setRating] = useState(mine?.rating ?? 5);
  const [text, setText] = useState(mine?.text ?? "");
  const [city, setCity] = useState(mine?.city ?? "");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const [open, setOpen] = useState(!mine);

  if (!open)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          Your review: <Stars n={mine!.rating} /> · {mine!.status === "approved" ? "showing on the site" : mine!.status === "pending" ? "waiting for approval" : "not shown"}
        </span>
        <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold text-orange">
          Edit
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={rating === i} aria-label={`${i} stars`} onClick={() => setRating(i)} className="p-0.5">
            <FaStar aria-hidden className={`size-6 ${i <= rating ? "text-yellow-400" : "text-muted"}`} />
          </button>
        ))}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={400} rows={3} placeholder="What do you like about Wealthora? What should we improve?" className="rounded-lg border border-line bg-field p-3 text-sm text-ink focus:border-orange focus:outline-none" />
      <div className="flex flex-wrap gap-2">
        <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={40} placeholder="Your city (optional)" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await submitReviewAction(rating, text, city);
              setMsg(r.ok ? { success: r.message } : { error: r.error });
              if (r.ok) router.refresh();
            })
          }
          className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send review"}
        </button>
      </div>
      <span className="text-xs text-muted">Shown with your first name and initial only, after our team checks it.</span>
      {msg?.error && <span className="text-sm text-danger">{msg.error}</span>}
      {msg?.success && <span className="text-sm text-success">{msg.success}</span>}
    </div>
  );
}

/** Admin list: approve or hide (reviews can't be written or edited by staff). */
export function ReviewModeration({ reviews }: { reviews: Review[] }) {
  const router = useRouter();
  const [pending, run] = useTransition();
  if (!reviews.length) return <p className="m-0 text-sm text-muted">No reviews yet. Members leave them from their dashboard.</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {reviews.map((r) => (
        <li key={r.id} className="flex flex-col gap-1 rounded-lg border border-line p-3 text-sm">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{r.name}</strong>
              {r.city ? ` · ${r.city}` : ""} · <Stars n={r.rating} />
            </span>
            <span className="text-xs font-bold uppercase text-muted">{r.status}</span>
          </span>
          <span className="text-body">{r.text}</span>
          <span className="flex gap-2">
            {r.status !== "approved" && (
              <button type="button" disabled={pending} onClick={() => run(async () => (await setReviewAction(r.id, "approved"), router.refresh()))} className="h-8 rounded-md bg-success px-3 text-xs font-bold text-white">
                Approve
              </button>
            )}
            {r.status !== "hidden" && (
              <button type="button" disabled={pending} onClick={() => run(async () => (await setReviewAction(r.id, "hidden"), router.refresh()))} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
                Hide
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
