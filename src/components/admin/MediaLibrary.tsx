"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deletePhoto, setLandingPhoto } from "@/app/actions/media";
import type { MediaItem } from "@/server/media";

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

const pick = "h-8 rounded-md border border-line px-2 text-xs font-semibold hover:border-orange hover:text-orange disabled:opacity-60";

/** Upload photos, manage them, and choose which ones show on the landing page. Uploaded photos are public at /media/<id>. */
export function MediaLibrary({ items, hero, banners }: { items: MediaItem[]; hero: string; banners: string[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setMsg(null);
    let done = 0;
    for (const f of Array.from(files)) {
      const body = new FormData();
      body.set("file", await shrink(f));
      const res = await fetch("/api/admin/upload", { method: "POST", body });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg({ ok: false, text: j.error ?? "Upload failed." });
        break;
      }
      done++;
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (done) setMsg({ ok: true, text: `Uploaded ${done} photo${done > 1 ? "s" : ""}.` });
    router.refresh();
  }

  async function place(id: string, slot: "hero" | "banner" | "none") {
    setBusy(true);
    const r = await setLandingPhoto(id, slot);
    setBusy(false);
    setMsg({ ok: !r.error, text: r.error ?? r.success ?? "" });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex h-10 cursor-pointer items-center rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
          {busy ? "Uploading…" : "Upload photos"}
          <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files)} />
        </label>
        <span className="text-xs text-muted">JPG, PNG or WebP. Big photos are resized automatically.</span>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>
            {msg.text}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <p className="m-0 py-6 text-center text-sm text-muted">No uploaded photos yet.</p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4 p-0">
          {items.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 rounded-lg border border-line p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url} alt="" className="h-28 w-full rounded-md object-cover" loading="lazy" />
              <span className="truncate text-[11px] font-semibold text-orange">{hero === m.url ? "Main picture on the landing page" : banners.includes(m.url) ? `Banner slide ${banners.indexOf(m.url) + 1}` : " "}</span>
              <div className="flex flex-wrap gap-2">
                {hero === m.url || banners.includes(m.url) ? (
                  <button type="button" disabled={busy} className={`${pick} flex-1`} onClick={() => place(m.id, "none")}>
                    Take off landing page
                  </button>
                ) : (
                  <>
                    <button type="button" disabled={busy} className={`${pick} flex-1`} onClick={() => place(m.id, "hero")}>
                      Main picture
                    </button>
                    <button type="button" disabled={busy} className={`${pick} flex-1`} onClick={() => place(m.id, "banner")}>
                      Banner
                    </button>
                  </>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="h-8 flex-1 rounded-md border border-line text-xs font-semibold hover:border-orange hover:text-orange"
                  onClick={() => navigator.clipboard?.writeText(location.origin + m.url).then(() => setMsg({ ok: true, text: "Link copied." }))}
                >
                  Copy link
                </button>
                <button
                  type="button"
                  className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-danger hover:border-danger"
                  onClick={async () => {
                    if (!confirm("Delete this photo for good?")) return;
                    const r = await deletePhoto(m.id);
                    setMsg({ ok: !r.error, text: r.error ?? r.success ?? "" });
                    router.refresh();
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
