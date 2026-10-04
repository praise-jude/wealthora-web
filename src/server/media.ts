import "server-only";
import { create, get, list, newId, nowIso, Q, remove } from "./appwrite";

/**
 * Admin-uploaded photos are stored in the database (they are small and few) and served through /media/<id>,
 * so there is no separate storage service to set up, pay for or run out of.
 */
const MAX_BYTES = 4 * 1024 * 1024;

function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { ext: "webp", mime: "image/webp" };
  return null;
}

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

/** Validates the real file type from its bytes (not its name or declared type) and stores it. */
export async function storeImage(file: File): Promise<UploadResult> {
  if (file.size === 0) return { ok: false, error: "That file is empty." };
  if (file.size > MAX_BYTES) return { ok: false, error: "That photo is over 4 MB. Choose a smaller one." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return { ok: false, error: "Only JPG, PNG or WebP photos can be uploaded." };
  const id = newId();
  await create("media", id, { name: `${id}.${kind.ext}`, mime: kind.mime, size: bytes.length, data: Buffer.from(bytes), created_at: nowIso() });
  return { ok: true, url: `/media/${id}` };
}

/** A stored photo, or null when it doesn't exist. */
export async function fetchImage(id: string): Promise<{ data: Buffer; mime: string } | null> {
  if (!/^[a-f0-9]{20}$/.test(id)) return null;
  const row = await get<{ data: Buffer; mime: string }>("media", id);
  return row ? { data: row.data, mime: row.mime } : null;
}

export type MediaItem = { id: string; url: string; name: string; size: number; created: string };

export async function listMedia(): Promise<MediaItem[]> {
  const { rows } = await list<{ name: string; size: number; created_at: string }>("media", [Q.select(["name", "size", "created_at"]), Q.desc("created_at"), Q.limit(100)]);
  return rows.map((r) => ({ id: r.$id, url: `/media/${r.$id}`, name: r.name, size: r.size, created: r.created_at }));
}

export async function deleteMedia(id: string): Promise<void> {
  if (!/^[a-f0-9]{20}$/.test(id)) return;
  await remove("media", id);
}
