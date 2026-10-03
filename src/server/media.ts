import "server-only";
import { AppwriteError, call, newId } from "./appwrite";

/**
 * Admin-uploaded photos live in an Appwrite Storage bucket and are served through /media/<id>, so the bucket itself
 * never has to be public and the API key never leaves the server.
 */
// One bucket for everything: the Appwrite plan allows a single bucket, so test runs share it and delete their own files.
const BUCKET = () => "media";
const MAX_BYTES = 4 * 1024 * 1024;

function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { ext: "webp", mime: "image/webp" };
  return null;
}

let ensured = false;
async function ensureBucket() {
  if (ensured) return;
  try {
    await call("GET", `/storage/buckets/${BUCKET()}`);
  } catch (e) {
    if (!(e instanceof AppwriteError) || e.code !== 404) throw e;
    try {
      await call("POST", "/storage/buckets", {
        bucketId: BUCKET(), name: "Wealthora media", permissions: [], fileSecurity: false, enabled: true,
        maximumFileSize: MAX_BYTES, allowedFileExtensions: ["jpg", "jpeg", "png", "webp"], compression: "none", encryption: true, antivirus: true,
      });
    } catch (e2) {
      if (!(e2 instanceof AppwriteError) || e2.code !== 409) throw e2;
    }
  }
  ensured = true;
}

function cfg() {
  const endpoint = process.env.APPWRITE_ENDPOINT!.replace(/\/$/, "");
  return { endpoint, headers: { "X-Appwrite-Project": process.env.APPWRITE_PROJECT_ID!, "X-Appwrite-Key": process.env.APPWRITE_API_KEY! } };
}

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

/** Validates the real file type from its bytes (not its name or declared type) and stores it. */
export async function storeImage(file: File): Promise<UploadResult> {
  if (file.size === 0) return { ok: false, error: "That file is empty." };
  if (file.size > MAX_BYTES) return { ok: false, error: "That photo is over 4 MB. Choose a smaller one." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return { ok: false, error: "Only JPG, PNG or WebP photos can be uploaded." };

  await ensureBucket();
  const id = newId();
  const form = new FormData();
  form.set("fileId", id);
  form.set("file", new File([bytes], `${id}.${kind.ext}`, { type: kind.mime }));
  const { endpoint, headers } = cfg();
  const res = await fetch(`${endpoint}/storage/buckets/${BUCKET()}/files`, { method: "POST", headers, body: form, cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string };
    return { ok: false, error: j.message ?? `Upload failed (${res.status}).` };
  }
  return { ok: true, url: `/media/${id}` };
}

/** Streams a stored photo back. Returns null when it doesn't exist. */
export async function fetchImage(id: string): Promise<Response | null> {
  if (!/^[a-f0-9]{20}$/.test(id)) return null;
  const { endpoint, headers } = cfg();
  const res = await fetch(`${endpoint}/storage/buckets/${BUCKET()}/files/${id}/view`, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  return res.ok ? res : null;
}

export type MediaItem = { id: string; url: string; name: string; size: number; created: string };

export async function listMedia(): Promise<MediaItem[]> {
  await ensureBucket();
  const r = await call<{ files: { $id: string; name: string; sizeOriginal: number; $createdAt: string }[] }>(
    "GET",
    `/storage/buckets/${BUCKET()}/files?queries[]=${encodeURIComponent(JSON.stringify({ method: "orderDesc", attribute: "$createdAt" }))}&queries[]=${encodeURIComponent(JSON.stringify({ method: "limit", values: [100] }))}`,
  );
  return r.files.map((f) => ({ id: f.$id, url: `/media/${f.$id}`, name: f.name, size: f.sizeOriginal, created: f.$createdAt }));
}

export async function deleteMedia(id: string): Promise<void> {
  if (!/^[a-f0-9]{20}$/.test(id)) return;
  await call("DELETE", `/storage/buckets/${BUCKET()}/files/${id}`);
}
