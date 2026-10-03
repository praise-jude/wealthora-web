"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createProperty, updateProperty, type PropertyState } from "@/app/actions/properties";
import { BUNDLED_PHOTOS, PROPERTY_CURRENCIES, PROPERTY_STATUSES, PROPERTY_TYPES, type PropertyAdminRow } from "@/lib/properties";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

/** Create a new listing (no `property`) or edit an existing one. The server validates everything again. */
export function PropertyForm({ property }: { property?: PropertyAdminRow }) {
  const editing = Boolean(property);
  const action = editing ? updateProperty.bind(null, property!.id) : createProperty;
  const [state, onSubmit, pending] = useFormAction<PropertyState>(action);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const p = property;
  const photos = p?.imageUrl && !BUNDLED_PHOTOS.some(([v]) => v === p.imageUrl) ? [...BUNDLED_PHOTOS, [p.imageUrl, "Current photo (custom link)"] as [string, string]] : BUNDLED_PHOTOS;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-4">
        <label className={label}>
          Name
          <input name="name" required minLength={3} maxLength={120} defaultValue={p?.name} className={input} placeholder="e.g. Marylebone Residences" autoComplete="off" />
        </label>
        <label className={label}>
          Location
          <input name="location" required minLength={2} maxLength={100} defaultValue={p?.location} className={input} placeholder="District, City, Country" autoComplete="off" />
        </label>
        <label className={label}>
          Type
          <select name="type" defaultValue={p?.type ?? "Residential"} className={input}>
            {PROPERTY_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Status
          <select name="status" defaultValue={p?.status ?? "draft"} className={input}>
            {PROPERTY_STATUSES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {!editing && (
          <label className={label}>
            Web address (optional)
            <input name="slug" maxLength={70} className={`${input} font-mono`} placeholder="made from the name if empty" autoComplete="off" />
          </label>
        )}
      </div>

      <fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-4 rounded-lg border border-line p-4">
        <legend className="px-2 text-sm font-bold">Funding</legend>
        <label className={label}>
          Currency
          <select name="currency" defaultValue={p?.currency ?? "NGN"} className={input}>
            {PROPERTY_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Total units
          <input name="totalUnits" inputMode="numeric" required defaultValue={p?.totalUnits} className={input} placeholder="2000" />
        </label>
        <label className={label}>
          Price per unit
          <input name="unitPrice" inputMode="decimal" required defaultValue={p?.unitPrice} className={input} placeholder="10000" />
        </label>
        <label className={label}>
          Minimum investment
          <input name="minimum" inputMode="decimal" required defaultValue={p?.minimum} className={input} placeholder="100000" />
        </label>
        <label className={label}>
          Period (months)
          <input name="periodMonths" inputMode="numeric" required defaultValue={p?.periodMonths ?? 24} className={input} />
        </label>
        <label className={label}>
          Target return (% a year)
          <input name="targetPct" inputMode="decimal" required defaultValue={p?.targetPct ?? 10} className={input} />
        </label>
        <p className="col-span-full m-0 text-xs leading-relaxed text-muted">
          The target is a projection shown to members, never a promise. {editing && `${p!.unitsSold.toLocaleString("en-US")} units are already sold, so total units can't go below that.`}
        </p>
      </fieldset>

      <fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4 rounded-lg border border-line p-4">
        <legend className="px-2 text-sm font-bold">Photo and visibility</legend>
        <label className={label}>
          Photo
          <select name="imageUrl" defaultValue={p?.imageUrl ?? ""} className={input}>
            <option value="">No photo (soft placeholder)</option>
            {photos.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-start gap-3 self-end pb-2 text-sm">
          <input type="checkbox" name="featured" defaultChecked={p?.featured} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Feature on the landing page</strong>
            <span className="block text-xs text-muted">The first three featured, published listings are shown.</span>
          </span>
        </label>
      </fieldset>

      {editing && (
        <label className={label}>
          Reason for this change (kept in the audit log)
          <input name="reason" required minLength={5} maxLength={300} className={input} placeholder="e.g. Opened funding after the due-diligence sign-off" autoComplete="off" />
        </label>
      )}

      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : editing ? "Save changes" : "Create listing"}
      </button>
    </form>
  );
}
