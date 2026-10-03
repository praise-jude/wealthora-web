"use client";

import { useRef, useState } from "react";
import { BUNDLED_PHOTOS } from "@/lib/properties";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Shrinks a big phone photo in the browser before upload (max 1800px, JPEG), so it is fast and under the size limit. */
async function shrink(file: File): Promise<File> {
  if (file.type === "image/png" && file.size < 1_500_000) return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
}

/** Choose a bundled photo or upload your own. Submits the result as the form field `imageUrl`. */
export function PhotoPicker({ defaultValue = "" }: { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const known = BUNDLED_PHOTOS.some(([v]) => v === value) || value === "";

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const small = await shrink(file);
      const body = new FormData();
      body.set("file", small);
      const res = await fetch("/api/admin/upload", { method: "POST", body });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !j.url) setError(j.error ?? "Upload failed. Try again.");
      else setValue(j.url);
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="imageUrl" value={value} />
      <select value={known ? value : "__current"} onChange={(e) => e.target.value !== "__current" && setValue(e.target.value)} className={input} aria-label="Choose a photo">
        <option value="">No photo (soft placeholder)</option>
        {!known && <option value="__current">Your uploaded photo</option>}
        {BUNDLED_PHOTOS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange">
          {busy ? "Uploading…" : "Upload a photo"}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <span className="text-xs text-muted">JPG, PNG or WebP. Big photos are resized automatically.</span>
      </div>
      {error && (
        <p role="alert" className="m-0 text-xs text-danger">
          {error}
        </p>
      )}
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Selected photo preview" className="h-28 w-44 rounded-lg border border-line object-cover" />
      )}
    </div>
  );
}
