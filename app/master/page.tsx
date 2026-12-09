import { Suspense } from "react";
import Link from "next/link";
import {
  Database,
  ClipboardText,
  BookOpen,
  Gift,
  FileText,
  Buildings,
  Truck,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import SourceSync from "@/components/SourceSync";
import { ListSkeleton } from "@/components/Skeletons";
import { toneSoftBg, type Tone } from "@/lib/tone";
import { getCurrentUser, can, type CurrentUser } from "@/lib/session";
import { listFlavourCodes } from "@/lib/flavourCodes";
import { getVendors, getVendorSyncState, isVendorsConfigured } from "@/lib/vendors";
import { getCatalog, getHamperConfig, getRatecardSyncState, isRatecardConfigured } from "@/lib/ratecard";
import { getPOCards, getPOCardSyncState, isPOCardConfigured } from "@/lib/poCards";
import {
  getDeliveryOrders,
  getDeliveryOrdersSyncState,
  isDeliveryOrdersConfigured,
} from "@/lib/deliveryOrders";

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
  return (
    <AppShell user={user}>
      <PageHeader
        title="Master data"
        description="One source of truth upstream; a fast local mirror here. Flavour codes originate in this app; vendors, the Ratecard, purchase orders and B2B orders are mirrored into the database and refreshed in the background."
        tone="teal"
        Icon={Database}
      />

      <Suspense fallback={<div className="mt-5"><ListSkeleton rows={5} /></div>}>
        <MasterBody user={user} />
      </Suspense>
    </AppShell>
  );
}

async function MasterBody({ user }: { user: CurrentUser }) {
  const [
    codes,
    vendors,
    catalog,
    hamper,
    vendorSync,
    ratecardSync,
    poCards,
    poSync,
    deliveryOrders,
    deliveryOrdersSync,
  ] = await Promise.all([
    safe(() => listFlavourCodes(), []),
    safe(() => getVendors(), []),
    safe(() => getCatalog(), []),
    safe(() => getHamperConfig(), { boxes: [], addOns: [] }),
    safe(() => getVendorSyncState("vendors"), null),
    safe(() => getRatecardSyncState("ratecard"), null),
    safe(() => getPOCards(), []),
    safe(() => getPOCardSyncState("pocards"), null),
    safe(() => getDeliveryOrders(), []),
    safe(() => getDeliveryOrdersSyncState("deliveryOrders"), null),
  ]);
  const confirmed = codes.filter((c) => c.status === "confirmed").length;
  const suggested = codes.filter((c) => c.status === "suggested").length;

  const sources: { title: string; href?: string; value: string; note: string; live: boolean; Icon: Icon; tone: Tone }[] = [
    {
      title: "Flavour codes",
      href: "/master/codes",
      value: `${confirmed} confirmed${suggested ? ` · ${suggested} pending` : ""}`,
      note: "Stored here (Appendix A). Suggest + confirm new ones.",
      live: true,
      Icon: ClipboardText,
      tone: "accent",
    },
    {
      title: "Catalog",
      value: isRatecardConfigured ? `${catalog.length} items` : "not connected",
      note: "Mirrored from the B2B Ratecard app into the DB.",
      live: isRatecardConfigured,
      Icon: BookOpen,
      tone: "blue",
    },
    {
      title: "Box presets & add-ons",
      value: isRatecardConfigured
        ? `${hamper.boxes.length} boxes · ${hamper.addOns.length} add-ons`
        : "not connected",
      note: "Mirrored from the B2B Ratecard app into the DB.",
      live: isRatecardConfigured,
      Icon: Gift,
      tone: "rose",
    },
    {
      title: "Purchase orders",
      value: isPOCardConfigured ? `${poCards.length} POs` : "not connected",
      note: "Mirrored from the PO Card Generator into the DB.",
      live: isPOCardConfigured,
      Icon: FileText,
      tone: "violet",
    },
    {
      title: "Vendors",
      value: isVendorsConfigured ? `${vendors.length} vendors` : "not connected",
      note: "Mirrored from the Snackible vendor sheet into the DB (SUP codes).",
      live: isVendorsConfigured,
      Icon: Buildings,
      tone: "teal",
    },
    {
      title: "B2B orders",
      value: isDeliveryOrdersConfigured ? `${deliveryOrders.length} orders` : "not connected",
      note: "Mirrored from the Delivery Tracker's order sheet, for Dispatch's order picker.",
      live: isDeliveryOrdersConfigured,
      Icon: Truck,
      tone: "indigo",
    },
  ];

  return (
    <>
      <div className="mt-5 space-y-2">
        {sources.map((s) => {
          const inner = (
            <div className="card flex items-center gap-3 justify-between p-4">
              <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${toneSoftBg[s.tone]}`}>
                  <s.Icon size={17} weight="duotone" />
                </span>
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

      {can(user, "admin") &&
        (isVendorsConfigured || isRatecardConfigured || isPOCardConfigured || isDeliveryOrdersConfigured) && (
          <div className="mt-3 space-y-2">
            {isVendorsConfigured && (
              <SourceSync source="vendors" label="Vendors" unit="vendors" initial={vendorSync} />
            )}
            {isRatecardConfigured && (
              <SourceSync source="ratecard" label="Ratecard" unit="catalog items" initial={ratecardSync} />
            )}
            {isPOCardConfigured && (
              <SourceSync source="pocards" label="Purchase orders" unit="purchase orders" initial={poSync} />
            )}
            {isDeliveryOrdersConfigured && (
              <SourceSync
                source="deliveryOrders"
                label="B2B orders"
                unit="orders"
                initial={deliveryOrdersSync}
              />
            )}
          </div>
        )}

      {(!isRatecardConfigured || !isVendorsConfigured || !isDeliveryOrdersConfigured) && (
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          &ldquo;setup&rdquo; sources need env vars (see <code>.env.example</code>):{" "}
          <code>RATECARD_BASE_URL</code> for the catalog and presets,{" "}
          <code>VENDOR_SHEET_ID</code> + the Google service account for vendors,{" "}
          <code>DELIVERY_TRACKER_BASE_URL</code> + <code>DELIVERY_TRACKER_SERVICE_KEY</code> for
          B2B orders.
        </p>
      )}
    </>
  );
}
