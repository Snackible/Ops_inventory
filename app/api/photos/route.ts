import { uploadPhoto, isPhotosConfigured } from "@/lib/photos";
import { getCurrentUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

export const runtime = "nodejs";

// POST /api/photos  (multipart/form-data, field "file")
// Uploads one file to the Shared Drive and returns { id, url }. M3 stores the url
// against a batch (vendor label photo, vendor invoice) and M5 (QC) against a review.
const MAX_BYTES = 8 * 1024 * 1024; // phone-shrunk images are well under this; invoices too

export async function POST(req: Request) {
  return route(async () => {
    await getCurrentUser();
    if (!isPhotosConfigured) return fail("Photo storage is not configured", 400);

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return fail("Attach a file as 'file'");
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
      return fail("Only images or PDFs are allowed");
    }
    if (file.size > MAX_BYTES) return fail("File is too large (max 8 MB)");

    const bytes = Buffer.from(await file.arrayBuffer());
    const safeName = (file.name || "photo").replace(/[^\w.\-]+/g, "_").slice(0, 80);
    const filename = `${Date.now()}-${safeName}`;
    const uploaded = await uploadPhoto(bytes, filename, file.type);
    return ok({ photo: uploaded }, 201);
  });
}
