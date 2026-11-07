"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { composeSocialAction, saveSocialCfgAction, socialPostAction, type SocialAdminState } from "@/app/actions/social-admin";
import { useFormAction } from "@/lib/useFormAction";
import { cn } from "@/components/ui/cn";

const input = "w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

export type PostView = {
  id: string; title: string; kind: string; status: string; caption: string; postAt: string; postedAt: string | null; attempts: number;
  results: { platform: string; ok: boolean; error?: string }[];
};

function Note({ state }: { state: SocialAdminState }) {
  if (state?.error) return <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>;
  if (state?.success) return <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>;
  return null;
}

function useRefreshOn(state: SocialAdminState) {
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
}

export function SocialSettings({ on, auto, max, bet, betMeta }: { on: boolean; auto: boolean; max: number; bet: string; betMeta: boolean }) {
  const [state, onSubmit, pending] = useFormAction<SocialAdminState>(saveSocialCfgAction);
  useRefreshOn(state);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Note state={state} />
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input type="checkbox" name="on" defaultChecked={on} className="mt-1 size-4 accent-orange" />
        <span>Make score pictures automatically<span className="block text-xs font-normal text-muted">Big matches of today (morning), goals, half-time and full-time from the Champions League and the top five leagues. At most 3 per match.</span></span>
      </label>
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input type="checkbox" name="auto" defaultChecked={auto} className="mt-1 size-4 accent-orange" />
        <span>Post them without asking me<span className="block text-xs font-normal text-muted">Off: each one waits in the list below until you press Post now.</span></span>
      </label>
      <label className={cn(label, "max-w-55")}>
        Automatic posts a day
        <input name="max" type="number" min={1} max={30} required defaultValue={max} className={`${input} h-10`} />
      </label>
      <label className={label}>
        Betting line (added under every caption; empty = none)
        <textarea name="bet" maxLength={300} rows={2} defaultValue={bet} className={`${input} py-2`} />
      </label>
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input type="checkbox" name="betMeta" defaultChecked={betMeta} className="mt-1 size-4 accent-orange" />
        <span>Also on Facebook and Instagram<span className="block text-xs font-normal text-muted">Telegram always gets it. Meta needs its written permission to promote betting in Nigeria: set your Page&apos;s age limit to 18+, and switch this off if Meta warns you.</span></span>
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function SocialCompose() {
  const [state, onSubmit, pending] = useFormAction<SocialAdminState>(composeSocialAction);
  useRefreshOn(state);
  return (
    <form key={state?.success ?? "compose"} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Note state={state} />
      <label className={label}>
        Title on the picture
        <input name="title" required minLength={3} maxLength={70} placeholder="Weekend fixtures are live" className={`${input} h-10`} autoComplete="off" />
      </label>
      <label className={label}>
        Text on the picture
        <textarea name="body" required minLength={3} maxLength={220} rows={2} className={`${input} py-2`} />
      </label>
      <label className={label}>
        Caption (optional: the title, text and site link are used when empty)
        <textarea name="caption" maxLength={2000} rows={3} className={`${input} py-2`} />
      </label>
      <label className={cn(label, "max-w-70")}>
        Post at (Lagos time; empty = now)
        <input name="when" type="datetime-local" className={`${input} h-10`} />
      </label>
      <p className="m-0 text-xs text-muted">Score posts say nothing about betting; keep announcements the same way (Facebook and Instagram need Meta&apos;s written permission for gambling promotion in Nigeria).</p>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">{pending ? "Posting…" : "Post"}</button>
    </form>
  );
}

const STATUS: Record<string, string> = { review: "Waiting for you", queued: "Queued", posted: "Posted", failed: "Failed" };
const TONE: Record<string, string> = { review: "bg-orange-tint text-orange", queued: "bg-field text-body", posted: "bg-success-tint text-success", failed: "bg-danger-tint text-danger" };
const lagos = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 16).replace("T", " ");

export function SocialPosts({ posts }: { posts: PostView[] }) {
  const router = useRouter();
  const [pending, run] = useTransition();
  const [note, setNote] = useState<{ id: string; state: SocialAdminState } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const act = (id: string, what: "post" | "retry" | "delete" | "caption", caption?: string) =>
    run(async () => {
      if (what === "delete" && !confirm("Delete this post from the list?")) return;
      const r = await socialPostAction(id, what, caption);
      setNote({ id, state: r });
      if (r?.success) setEditing(null);
      router.refresh();
    });
  if (!posts.length) return <p className="m-0 text-sm text-muted">No posts yet. Automatic ones appear here as matches are played.</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {posts.map((p) => (
        <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-line bg-field/40 p-3 sm:flex-row">
          <a href={`/social/card/${p.id}`} target="_blank" rel="noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/social/card/${p.id}`} alt={p.title} width={140} height={140} loading="lazy" className="size-35 rounded-lg border border-line object-cover" />
          </a>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">{p.title}</strong>
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", TONE[p.status])}>{STATUS[p.status] ?? p.status}</span>
            </div>
            <span className="text-xs text-muted">{p.status === "posted" && p.postedAt ? `Posted ${lagos(p.postedAt)}` : `Posts ${lagos(p.postAt)}`} (Lagos){p.attempts > 1 ? ` · ${p.attempts} tries` : ""}</span>
            {p.results.length > 0 && (
              <span className="flex flex-wrap gap-1.5 text-[11px]">
                {p.results.map((r) => (
                  <span key={r.platform} title={r.error} className={cn("rounded px-1.5 py-0.5 font-semibold capitalize", r.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger")}>
                    {r.platform} {r.ok ? "✓" : `✗ ${r.error ?? ""}`.slice(0, 90)}
                  </span>
                ))}
              </span>
            )}
            {editing === p.id ? (
              <div className="flex flex-col gap-2">
                <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} maxLength={2000} className={`${input} py-2`} />
                <div className="flex gap-2">
                  <button type="button" disabled={pending} onClick={() => act(p.id, "caption", draft)} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white">Save caption</button>
                  <button type="button" onClick={() => setEditing(null)} className="h-8 rounded-md border border-line px-3 text-xs font-bold">Cancel</button>
                </div>
              </div>
            ) : (
              <p className="m-0 line-clamp-3 whitespace-pre-line text-xs text-body">{p.caption}</p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {(p.status === "review" || p.status === "queued") && <button type="button" disabled={pending} onClick={() => act(p.id, "post")} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white disabled:opacity-60">Post now</button>}
              {p.status === "failed" && <button type="button" disabled={pending} onClick={() => act(p.id, "retry")} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white disabled:opacity-60">Retry</button>}
              {p.status !== "posted" && editing !== p.id && <button type="button" onClick={() => { setEditing(p.id); setDraft(p.caption); }} className="h-8 rounded-md border border-line px-3 text-xs font-bold">Edit caption</button>}
              <a href={`/social/card/${p.id}`} download={`wealthorabet-${p.id}.png`} className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs font-bold no-underline">Download for WhatsApp</a>
              <button type="button" disabled={pending} onClick={() => act(p.id, "delete")} className="h-8 rounded-md border border-line px-3 text-xs font-bold text-danger disabled:opacity-60">Delete</button>
            </div>
            {note?.id === p.id && <Note state={note.state} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
