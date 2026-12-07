import { optionalEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { logEventSafe, EVENT_TYPES } from "@/lib/events";
import { syncVendors } from "@/lib/vendors";

// POST a vendor typed in on Inward ("+ Add new vendor") straight into the shared
// Google Sheet, via the PO Card Generator's own vendor endpoint (it holds the
// write credentials; we don't duplicate them). Name only — a sparse row with a
// fresh SUP code, same as the PO tool's own "New vendor" entry point. Whoever
// needs the full address/GST/contact fills it in later, in the PO tool or the
// sheet directly.
const BASE = optionalEnv("POCARD_BASE_URL")?.replace(/\/+$/, "");

export async function POST(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!BASE) return fail("PO Card Generator is not configured (POCARD_BASE_URL)", 503);

    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return fail("name is required");

    const res = await fetch(`${BASE}/api/vendors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, companyName: name }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return fail(
        typeof json.error === "string" ? json.error : `PO Card Generator rejected the vendor (${res.status})`,
        502,
      );
    }
    const code = typeof json.vendorNo === "string" ? json.vendorNo : null;
    if (!code) return fail("Vendor was created but no SUP code came back", 502);
    await logEventSafe({
      type: EVENT_TYPES.VENDOR_CREATED,
      module: "m2",
      actor: user.username,
      entityType: "vendor",
      entityId: code,
      payload: { name },
    });
    // The vendor now exists in the sheet — pull it into our mirror right away so it
    // shows up in the Inward dropdown immediately, not after the stale window.
    await syncVendors("new-vendor").catch(() => {});
    return ok({ vendor: { code, name: (json.companyName || json.name || name) as string } }, 201);
  });
}
