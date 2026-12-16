// Client-side photo upload: shrinks the picture on the phone first (a raw phone
// photo is 4-12 MB, over Vercel's ~4.5 MB request limit, so the upload used to
// fail with an unreadable 413), then posts it to /api/photos.

/** Phone photos are huge; text on a document stays legible at 1800px. */
export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Shrinks and uploads one photo/PDF; resolves to its link, or throws a message fit to show. */
export async function uploadPhotoFile(file: File): Promise<string> {
  const small = await shrinkImage(file);
  if (small.size > 4 * 1024 * 1024) throw new Error("That file is too large (max 4 MB) — use a smaller photo or PDF.");
  const form = new FormData();
  form.append("file", small);
  let res: Response;
  try {
    res = await fetch("/api/photos", { method: "POST", body: form });
  } catch {
    throw new Error("Couldn't reach the server — check your connection and try again.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    if (res.status === 413) throw new Error("That file is too large — use a smaller photo.");
    throw new Error(json.error ?? `Upload failed (${res.status})`);
  }
  return json.data.photo.url as string;
}
