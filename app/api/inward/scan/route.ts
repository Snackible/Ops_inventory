import { scanInvoice, isScanConfigured } from "@/lib/invoiceScan";
import { getCurrentUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/inward/scan  (multipart, field "file": a photo or PDF of an invoice/DC)
// -> { scan: { vendorName, invoiceNo, poRef, invoiceDate, lines[] } }
// Read-only: nothing is saved. The Inward form shows it for the team to verify.
const MAX_BYTES = 4 * 1024 * 1024; // the form shrinks phone photos well below this

export async function POST(req: Request) {
  return route(async () => {
    await getCurrentUser();
    if (!isScanConfigured()) return fail("Invoice scanning isn't set up yet", 503);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return fail("Attach a file as 'file'");
    const okType = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type);
    if (!okType) return fail("Use a JPG, PNG or PDF");
    if (file.size > MAX_BYTES) return fail("File is too large (max 4 MB)");
    const scan = await scanInvoice(Buffer.from(await file.arrayBuffer()), file.type);
    return ok({ scan });
  });
}
