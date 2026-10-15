"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { botBrandingAction, botConnectCodeAction, botRemoveAction } from "@/app/actions/developer";

type Ch = { id: string; title: string; brand: string | null; footer: string | null; lastTipsDay: string | null };
const input = "h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Tipster Telegram Bot: connect your channels and set the name and sign-off the bot posts under. */
export function TgBotPanel({ active, channels, botName }: { active: boolean; channels: Ch[]; botName: string }) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, { brand: string; footer: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const go = (p: Promise<{ ok: boolean; message?: string; error?: string; key?: string }>) =>
    run(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: r.message! } : { ok: false, text: r.error! });
      if (r.key) setCode(r.key);
      router.refresh();
    });
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
      <h2 className="m-0 text-lg font-extrabold">Your Telegram channels (Tipster Bot)</h2>
      {!active ? (
        <p className="m-0 text-sm text-muted">Buy a Tipster Telegram Bot plan above, then connect your channel here.</p>
      ) : (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-body">
            <li>
              In Telegram, add <strong>@{botName}</strong> to your channel as an <strong>admin</strong> with &quot;Post messages&quot; on.
            </li>
            <li>Press the button below and post the line it gives you in the channel. The bot connects it and deletes your post.</li>
          </ol>
          {code && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-orange bg-orange-tint p-3">
              <code className="text-lg font-extrabold tracking-wider">/connect {code}</code>
              <button type="button" onClick={() => navigator.clipboard?.writeText(`/connect ${code}`).then(() => setMsg({ ok: true, text: "Copied. Paste it in your channel and send." }))} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white">
                Copy
              </button>
            </div>
          )}
          <button type="button" disabled={pending} onClick={() => go(botConnectCodeAction())} className="h-10 w-fit rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60">
            Get a connect code
          </button>
        </>
      )}
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
      {channels.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {channels.map((c) => {
            const e = edit[c.id] ?? { brand: c.brand ?? "", footer: c.footer ?? "" };
            return (
              <li key={c.id} className="flex flex-col gap-2 rounded-lg bg-field p-3 text-sm">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{c.title}</strong>
                  <span className="text-xs text-muted">{c.lastTipsDay ? `last posted ${c.lastTipsDay}` : "first post next morning"}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  <input value={e.brand} onChange={(x) => setEdit((s) => ({ ...s, [c.id]: { ...e, brand: x.target.value } }))} maxLength={40} placeholder="Name on posts, e.g. Odds King Tips" className={input} />
                  <input value={e.footer} onChange={(x) => setEdit((s) => ({ ...s, [c.id]: { ...e, footer: x.target.value } }))} maxLength={200} placeholder="Sign-off, e.g. VIP: t.me/oddsking_vip" className={input} />
                </div>
                <span className="flex gap-2">
                  <button type="button" disabled={pending} onClick={() => go(botBrandingAction(c.id, e.brand, e.footer))} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white">
                    Save
                  </button>
                  <button type="button" disabled={pending} onClick={() => confirm(`Stop posting to ${c.title}?`) && go(botRemoveAction(c.id))} className="h-8 rounded-md border border-danger px-3 text-xs font-bold text-danger">
                    Remove
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
