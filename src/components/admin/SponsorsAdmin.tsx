"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { addSponsorAction, sponsorAction, type SponsorState } from "@/app/actions/sponsors";
import { useFormAction } from "@/lib/useFormAction";
import type { Sponsor } from "@/server/sponsors";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const small = "h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange";

/** Add sponsors (logo, name, link, size) and show, hide or remove them. */
export function SponsorsAdmin({ sponsors }: { sponsors: Sponsor[] }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<SponsorState>(addSponsorAction);
  const [msg, setMsg] = useState<SponsorState>(undefined);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Sponsor name
          <input name="name" required maxLength={100} placeholder="e.g. Glo" className={input} />
        </label>
        <label className={label}>
          Website (optional)
          <input name="url" placeholder="https://…" className={input} />
        </label>
        <label className={label}>
          Size on the page
          <select name="tier" className={input} defaultValue="partner">
            <option value="headline">Headline sponsor (big logo)</option>
            <option value="partner">Partner (normal logo)</option>
          </select>
        </label>
        <label className={label}>
          Logo (JPG, PNG or WebP, up to 4 MB; a wide logo on a clear background looks best)
          <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" required className="text-sm" />
        </label>
        <div className="flex flex-col gap-2 sm:col-span-2">
          {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
          {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
          <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Uploading…" : "Add sponsor"}
          </button>
        </div>
      </form>
      {msg?.error && <p className="m-0 text-sm text-danger">{msg.error}</p>}
      {sponsors.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sponsors.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.logo} alt="" className="h-10 w-24 rounded bg-white object-contain p-1" />
              <span className="flex min-w-0 flex-1 flex-col text-sm">
                <strong>{s.name}</strong>
                <span className="text-xs text-muted">
                  {s.tier === "headline" ? "Headline sponsor" : "Partner"} · {s.active ? "showing" : "hidden"}
                  {s.url ? ` · ${s.url}` : ""}
                </span>
              </span>
              <button
                type="button"
                className={small}
                onClick={async () => {
                  setMsg(await sponsorAction(s.id, s.active ? "hide" : "show"));
                  router.refresh();
                }}
              >
                {s.active ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                className={`${small} text-danger`}
                onClick={async () => {
                  if (!window.confirm(`Remove ${s.name}?`)) return;
                  setMsg(await sponsorAction(s.id, "delete"));
                  router.refresh();
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
