import Link from "next/link";
import AppShell from "@/components/AppShell";
import VendorSync from "@/components/VendorSync";
import { getCurrentUser, can } from "@/lib/session";
import { listFlavourCodes } from "@/lib/flavourCodes";
import { getVendors, getVendorSyncState, isVendorsConfigured } from "@/lib/vendors";
import { getCatalog, getHamperConfig, isRatecardConfigured } from "@/lib/ratecard";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function MasterPage() {
  const user = await getCurrentUser();
  const [codes, vendors, catalog, hamper, vendorSync] = await Promise.all([
    safe(() => listFlavourCodes(), []),
    safe(() => getVendors(), []),
    safe(() => getCatalog(), []),
    safe(() => getHamperConfig(), { boxes: [], addOns: [] }),
    safe(() => getVendorSyncState("vendors"), null),
  ]);
  const confirmed = codes.filter((c) => c.status === "confirmed").length;
  const suggested = codes.filter((c) => c.status === "suggested").length;

  const sources = [
    {
      title: "Flavour codes",
      href: "/master/codes",
      value: `${confirmed} confirmed${suggested ? ` · ${suggested} pending` : ""}`,
      note: "Stored here (Appendix A). Suggest + confirm new ones.",
      live: true,
    },
    {
      title: "Catalog",
      value: isRatecardConfigured ? `${catalog.length} items` : "not connected",
      note: "Live from the B2B Ratecard app.",
      live: isRatecardConfigured,
    },
    {
      title: "Box presets & add-ons",
      value: isRatecardConfigured
        ? `${hamper.boxes.length} boxes · ${hamper.addOns.length} add-ons`
        : "not connected",
      note: "Live from the B2B Ratecard app.",
      live: isRatecardConfigured,
    },
    {
      title: "Vendors",
      value: isVendorsConfigured ? `${vendors.length} vendors` : "not connected",
      note: "Mirrored from the Snackible vendor sheet into the DB (SUP codes).",
      live: isVendorsConfigured,
    },
  ];

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Master data</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        One source of truth: the Ratecard is read live; the vendor sheet is mirrored
        into the database for speed; only flavour codes originate here.
      </p>

      <div className="mt-5 space-y-2">
        {sources.map((s) => {
          const inner = (
            <div className="card flex items-center justify-between p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{s.title}</span>
                  {!s.live && (
                    <span className="rounded-full bg-[var(--warn-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn)]">
                      setup
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--text-muted)]">{s.note}</div>
              </div>
              <span className="text-sm font-medium text-[var(--text-secondary)]">{s.value}</span>
            </div>
          );
          return s.href ? (
            <Link key={s.title} href={s.href} className="block">
              {inner}
            </Link>
          ) : (
            <div key={s.title}>{inner}</div>
          );
        })}
      </div>

      {can(user, "admin") && isVendorsConfigured && <VendorSync initial={vendorSync} />}

      {(!isRatecardConfigured || !isVendorsConfigured) && (
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          &ldquo;setup&rdquo; sources need env vars (see <code>.env.example</code>):{" "}
          <code>RATECARD_BASE_URL</code> for the catalog and presets,{" "}
          <code>VENDOR_SHEET_ID</code> + the Google service account for vendors.
        </p>
      )}
    </AppShell>
  );
}
