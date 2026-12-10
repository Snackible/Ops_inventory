import { Suspense } from "react";
import { Cube } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import PillTabs from "@/components/PillTabs";
import ManualEntryForm from "@/components/ManualEntryForm";
import ManualEntryLog from "@/components/ManualEntryLog";
import { ListSkeleton, FormSkeleton } from "@/components/Skeletons";
import { getCurrentUser } from "@/lib/session";
import { getLiveInventory, type LiveInventoryItemRow, type PackedStockRow } from "@/lib/admin";
import { listManualInventoryEntries, type ManualInventoryEntry } from "@/lib/manualInventory";
import { getCatalog, type CatalogItem } from "@/lib/ratecard";
import { listFlavourCodes, type FlavourCode } from "@/lib/flavourCodes";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function InventoryPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <PageHeader
        title="Inventory"
        description="What's on hand right now, plus manual stock corrections — every one dated and reasoned."
        tone="accent"
        Icon={Cube}
      />

      <div className="mt-5">
        <PillTabs
          tabs={[
            {
              key: "view",
              label: "On hand",
              content: (
                <Suspense fallback={<ListSkeleton rows={4} />}>
                  <InventoryView />
                </Suspense>
              ),
            },
            {
              key: "manual",
              label: "Manual entry",
              content: (
                <div className="space-y-6">
                  <Suspense fallback={<FormSkeleton />}>
                    <ManualEntryFormWithData />
                  </Suspense>
                  <section>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Recent manual entries
                    </h2>
                    <div className="mt-2">
                      <Suspense fallback={<ListSkeleton rows={4} />}>
                        <ManualEntryHistory />
                      </Suspense>
                    </div>
                  </section>
                </div>
              ),
            },
          ]}
        />
      </div>
    </AppShell>
  );
}

async function InventoryView() {
  let byItem: LiveInventoryItemRow[] = [];
  let bySku: PackedStockRow[] = [];
  try {
    ({ byItem, bySku } = await getLiveInventory());
  } catch {
    return (
      <div className="rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4 text-sm text-[var(--text-secondary)]">
        Database not connected.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Raw + in-progress, by item
        </h2>
        {byItem.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">No raw stock on hand.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {byItem.map((r) => (
              <li key={r.flavourCode} className="card flex items-center justify-between px-3 py-2 text-sm">
                <span>
                  <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  {r.rawKg} kg raw{r.wipKg > 0 ? ` · ${r.wipKg} kg in packing` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Packed bags, by SKU</h2>
        {bySku.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">No packed stock.</p>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {bySku.map((r) => (
              <div key={r.sku} className="card px-3 py-2 text-sm">
                <div className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.sku}</div>
                <div className="text-[var(--text-secondary)]">{r.remaining} bags</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

async function ManualEntryFormWithData() {
  const [catalog, flavours] = await Promise.all([
    safe(() => getCatalog(), [] as CatalogItem[]),
    safe(() => listFlavourCodes("confirmed"), [] as FlavourCode[]),
  ]);
  return <ManualEntryForm catalog={catalog} flavours={flavours} />;
}

async function ManualEntryHistory() {
  const entries = await safe(() => listManualInventoryEntries(30), [] as ManualInventoryEntry[]);
  return <ManualEntryLog entries={entries} />;
}
