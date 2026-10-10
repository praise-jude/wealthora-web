"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookAdAction } from "@/app/actions/ads";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

type Slot = { key: string; name: string; weekPrice: number; free: number };

/** Shrink a photo to at most 1200px wide as a JPEG, so uploads stay small on mobile data. */
async function shrink(file: File): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 1200 / bmp.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  return blob ? new File([blob], "banner.jpg", { type: "image/jpeg" }) : file;
}

export function AdvertisePanel({ slots, balance, maxWeeks }: { slots: Slot[]; balance: number; maxWeeks: number }) {
  const router = useRouter();
  const sold = slots.filter((s) => s.weekPrice > 0);
  const [slot, setSlot] = useState(sold.find((s) => s.free > 0)?.key ?? sold[0]?.key ?? "");
  const [weeks, setWeeks] = useState(1);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const chosen = sold.find((s) => s.key === slot);
  const total = (chosen?.weekPrice ?? 0) * weeks;

  if (!sold.length) return <p className="m-0 text-sm text-muted">Advert spots aren&apos;t on sale right now. Check back soon.</p>;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(async () => {
          const img = form.get("image");
          if (img instanceof File && img.size > 0) form.set("image", await shrink(img));
          const r = await bookAdAction(null, form);
          setMsg(r.ok ? { success: r.message } : { error: r.error });
          if (r.ok) {
            (e.target as HTMLFormElement).reset();
            setPreview(null);
          }
          router.refresh();
        });
      }}
    >
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">Where should it show?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {sold.map((s) => (
            <label key={s.key} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm ${slot === s.key ? "border-orange bg-orange-tint" : "border-line bg-card"} ${s.free === 0 ? "opacity-60" : ""}`}>
              <input type="radio" name="slot" value={s.key} checked={slot === s.key} onChange={() => setSlot(s.key)} className="sr-only" disabled={s.free === 0} />
              <strong>{s.name}</strong>
              <span>{naira(s.weekPrice)} a week</span>
              <span className="text-xs text-muted">{s.free === 0 ? "Fully booked" : `${s.free} spot${s.free === 1 ? "" : "s"} free`}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Business name
        <input name="business" required maxLength={80} className={input} placeholder="e.g. Mama Nkechi Phones, Ikeja" autoComplete="organization" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Line under the banner (optional)
        <input name="headline" maxLength={120} className={input} placeholder="e.g. New iPhones at the best price in Lagos. Free delivery today!" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Where should a click go?
        <input name="link" type="url" required maxLength={300} className={input} placeholder="https://wa.me/2348031234567 or your website / Instagram" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Banner photo (wide works best, e.g. 1200 × 300)
        <input
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          className="text-sm font-normal"
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview(f ? URL.createObjectURL(f) : null);
          }}
        />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
      {preview && <img src={preview} alt="Banner preview" className="max-h-[180px] w-full rounded-xl border border-line object-cover" />}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        How many weeks?
        <select name="weeks" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className={input}>
          {Array.from({ length: maxWeeks }, (_, i) => i + 1).map((w) => (
            <option key={w} value={w}>
              {w} week{w === 1 ? "" : "s"}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-field p-3 text-sm">
        <span>
          Total: <strong className="text-lg">{naira(total)}</strong> <span className="text-muted">· wallet {naira(balance)}</span>
        </span>
        <button type="submit" disabled={pending || !chosen || chosen.free === 0} className="h-11 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Booking…" : "Book and pay"}
        </button>
      </div>
      <p className="m-0 text-xs text-muted">
        We check every advert before it shows (usually within a day). Not accepted: betting or gambling, loans, crypto or investment schemes, adult content, or anything
        misleading. If we can&apos;t accept yours, the full amount comes back to your wallet. Your weeks start when it&apos;s approved.
      </p>
    </form>
  );
}
