"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { anyMatch } from "@/lib/textMatch";
import { poCardsForVendor, type POCard, type POCardOption } from "@/lib/poCardMatch";

// Register a bulk lot. Flavours and vendors are passed in from the server (M2
// master data). On submit the server generates the batch code; we just show it.
//
// Not every vendor sells every flavour, and a PO already names what was ordered:
// - Picking a flavour restricts the vendor list to vendors the sheet says supply
//   it, and vice versa. The match is a heuristic (different systems, different
//   wording), so it's never a dead end — "Show all" is one click away, and so is
//   adding a flavour/vendor that isn't in the list yet.
// - The PO reference is picked from the vendor's saved POs (matched by line
//   item) instead of typed from memory.
// Everything here degrades to the plain full list / a free text field when
// there's nothing to restrict by, or no PO Card Generator configured.

export interface FlavourOption {
  code: string;
  name: string;
  category: string | null;
}
export interface VendorOption {
  code: string;
  name: string;
  products: string[];
}

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const today = () => new Date().toISOString().slice(0, 10);

const OTHER_PO = "__other__";
const SHOW_ALL = "__show_all__";
const ADD_NEW = "__add_new__";

export default function InwardForm({
  flavours,
  vendors,
  poCards,
  poCardsConfigured,
}: {
  flavours: FlavourOption[];
  vendors: VendorOption[];
  poCards: POCard[];
  poCardsConfigured: boolean;
}) {
  const router = useRouter();

  // Local copies so "+ Add new" can append one without a round trip to the server.
  const [flavourList, setFlavourList] = useState(flavours);
  const [vendorList, setVendorList] = useState(vendors);

  const [flavourCode, setFlavourCode] = useState("");
  const [vendorCode, setVendorCode] = useState("");
  const [flavourExpanded, setFlavourExpanded] = useState(false);
  const [vendorExpanded, setVendorExpanded] = useState(false);

  const [addingFlavour, setAddingFlavour] = useState(false);
  const [newFlavourName, setNewFlavourName] = useState("");
  const [newFlavourCategory, setNewFlavourCategory] = useState("");
  const [addingVendor, setAddingVendor] = useState(false);
  const [newVendorName, setNewVendorName] = useState("");
  const [addBusy, setAddBusy] = useState(false);

  const [quantityKg, setQuantityKg] = useState("");
  const [mfgDate, setMfgDate] = useState("");
  const [arrivalDate, setArrivalDate] = useState(today());
  const [bestBefore, setBestBefore] = useState("");
  const [poSelection, setPoSelection] = useState(""); // a PO id, OTHER_PO, or "" (none picked)
  const [poRef, setPoRef] = useState(""); // the free-typed fallback
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const noMasters = flavourList.length === 0 || vendorList.length === 0;
  const flavour = flavourList.find((f) => f.code === flavourCode);
  const vendor = vendorList.find((v) => v.code === vendorCode);

  // Vendors restricted to ones the sheet says supply the chosen flavour — unless
  // expanded, or nothing's chosen yet to restrict by. The currently selected
  // vendor always stays visible even if it falls outside the match, so picking
  // "Show all" or a flavour never yanks away what's already chosen.
  const vendorOptions = useMemo(() => {
    if (!flavour || vendorExpanded) return vendorList;
    const matched = vendorList.filter((v) => anyMatch(flavour.name, v.products));
    // The heuristic matching nothing (no vendor's recorded products resemble
    // this flavour) is "nothing to restrict by", not "zero valid vendors" —
    // show everyone rather than an always-empty list.
    if (matched.length === 0) return vendorList;
    if (vendor && !matched.some((v) => v.code === vendor.code)) matched.push(vendor);
    return matched;
  }, [vendorList, flavour, vendorExpanded, vendor]);
  const vendorHiddenCount = flavour && !vendorExpanded ? vendorList.length - vendorOptions.length : 0;

  const flavourOptions = useMemo(() => {
    if (!vendor || flavourExpanded) return flavourList;
    const matched = flavourList.filter((f) => anyMatch(f.name, vendor.products));
    // Same as above: a vendor whose recorded products never resemble a flavour
    // (no products recorded at all, or a packaging/printing vendor whose
    // products are never food) has nothing useful to restrict by.
    if (matched.length === 0) return flavourList;
    if (flavour && !matched.some((f) => f.code === flavour.code)) matched.push(flavour);
    return matched;
  }, [flavourList, vendor, flavourExpanded, flavour]);
  const flavourHiddenCount = vendor && !flavourExpanded ? flavourList.length - flavourOptions.length : 0;

  // This vendor's saved POs, newest first, flavour-matching ones first.
  const poOptions: POCardOption[] = useMemo(() => {
    if (!vendorCode) return [];
    return poCardsForVendor(poCards, vendorCode, flavour?.name);
  }, [poCards, vendorCode, flavour]);

  function onFlavourSelect(value: string) {
    if (value === SHOW_ALL) {
      setFlavourExpanded(true);
      return;
    }
    if (value === ADD_NEW) {
      setAddingFlavour(true);
      setNewFlavourName("");
      setNewFlavourCategory("");
      return;
    }
    setFlavourCode(value);
    setVendorExpanded(false); // a new flavour re-restricts the vendor list
  }

  function onVendorSelect(value: string) {
    if (value === SHOW_ALL) {
      setVendorExpanded(true);
      return;
    }
    if (value === ADD_NEW) {
      setAddingVendor(true);
      setNewVendorName("");
      return;
    }
    setVendorCode(value);
    setFlavourExpanded(false); // a new vendor re-restricts the flavour list
    setPoSelection(""); // the old PO belonged to the old vendor
    setPoRef("");
  }

  async function addFlavour() {
    if (!newFlavourName.trim()) return;
    setAddBusy(true);
    setError(null);
    try {
      const data = await post("/api/master/flavour-codes", {
        name: newFlavourName.trim(),
        category: newFlavourCategory.trim(),
      });
      const f: FlavourOption = { code: data.code.code, name: data.code.name, category: data.code.category };
      setFlavourList((cur) => [...cur, f]);
      setFlavourCode(f.code);
      setVendorExpanded(false);
      setAddingFlavour(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't suggest a code");
    } finally {
      setAddBusy(false);
    }
  }

  async function addVendor() {
    if (!newVendorName.trim()) return;
    setAddBusy(true);
    setError(null);
    try {
      const data = await post("/api/vendors", { name: newVendorName.trim() });
      const v: VendorOption = { code: data.vendor.code, name: data.vendor.name, products: [] };
      setVendorList((cur) => [...cur, v]);
      setVendorCode(v.code);
      setFlavourExpanded(false);
      setPoSelection("");
      setPoRef("");
      setAddingVendor(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add the vendor");
    } finally {
      setAddBusy(false);
    }
  }

  const poRefToSend = poSelection === OTHER_PO ? poRef.trim() || null : poSelection
    ? poOptions.find((p) => p.id === poSelection)?.poNumber ?? null
    : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const data = await post("/api/inward/batches", {
        flavourCode,
        vendorCode,
        productName: flavour?.name ?? flavourCode,
        quantityKg: Number(quantityKg),
        arrivalDate,
        mfgDate: mfgDate || null,
        bestBefore: bestBefore || null,
        poRef: poRefToSend,
      });
      setCreated(data.batch.batch_code);
      setQuantityKg("");
      setMfgDate("");
      setBestBefore("");
      setPoSelection("");
      setPoRef("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const field = "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";
  const label = "text-xs font-medium text-[var(--text-muted)]";

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      {noMasters && (
        <div className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          {flavourList.length === 0
            ? "No flavour codes yet — run the migration to load them."
            : "No vendors — set the vendor sheet env vars to pick a supplier."}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {created && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Registered <span className="font-mono font-semibold">{created}</span> — now
          pending the admin arrival check.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={label}>Flavour</span>
          <select className={field} value={flavourCode} onChange={(e) => onFlavourSelect(e.target.value)} required>
            <option value="">Select flavour…</option>
            {flavourOptions.map((f) => (
              <option key={f.code} value={f.code}>
                {f.code} · {f.name}
              </option>
            ))}
            {flavourHiddenCount > 0 && (
              <option value={SHOW_ALL}>Show all flavours ({flavourHiddenCount} more)…</option>
            )}
            <option value={ADD_NEW}>+ Add a new flavour…</option>
          </select>
          {addingFlavour && (
            <div className="mt-1 flex flex-col gap-1.5 rounded-lg border border-[var(--panel-border)] bg-[var(--app-bg-tint)] p-2.5">
              <input
                className={field}
                placeholder="Flavour name (e.g. Smoky BBQ Ragi Chips)"
                value={newFlavourName}
                onChange={(e) => setNewFlavourName(e.target.value)}
                autoFocus
              />
              <input
                className={field}
                placeholder="Category / line (e.g. Ragi Chips)"
                value={newFlavourCategory}
                onChange={(e) => setNewFlavourCategory(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={addBusy || !newFlavourName.trim()}
                  onClick={addFlavour}
                  className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {addBusy ? "Suggesting…" : "Suggest code"}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingFlavour(false)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Vendor</span>
          <select className={field} value={vendorCode} onChange={(e) => onVendorSelect(e.target.value)} required>
            <option value="">Select vendor…</option>
            {vendorOptions.map((v) => (
              <option key={v.code} value={v.code}>
                {v.code} · {v.name}
              </option>
            ))}
            {vendorHiddenCount > 0 && (
              <option value={SHOW_ALL}>Show all vendors ({vendorHiddenCount} more)…</option>
            )}
            {poCardsConfigured && <option value={ADD_NEW}>+ Add a new vendor…</option>}
          </select>
          {addingVendor && (
            <div className="mt-1 flex flex-col gap-1.5 rounded-lg border border-[var(--panel-border)] bg-[var(--app-bg-tint)] p-2.5">
              <input
                className={field}
                placeholder="Vendor name"
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                autoFocus
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                Gets the next SUP code in the shared vendor sheet. Address, GST and
                contact can be filled in later, in the PO tool or the sheet.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={addBusy || !newVendorName.trim()}
                  onClick={addVendor}
                  className="flex-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {addBusy ? "Adding…" : "Add vendor"}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingVendor(false)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Quantity (kg)</span>
          <input
            className={field}
            type="number"
            min="0"
            step="0.01"
            value={quantityKg}
            onChange={(e) => setQuantityKg(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>PO reference (optional)</span>
          {poCardsConfigured ? (
            <>
              <select
                className={field}
                value={poSelection}
                onChange={(e) => setPoSelection(e.target.value)}
                disabled={!vendorCode}
              >
                <option value="">
                  {vendorCode
                    ? poOptions.length
                      ? "Select PO…"
                      : "No saved POs for this vendor"
                    : "Select a vendor first"}
                </option>
                {poOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.poNumber} · {new Date(p.poDate).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                    {p.matches ? " — matches this flavour" : ""}
                  </option>
                ))}
                <option value={OTHER_PO}>Other / type manually…</option>
              </select>
              {poSelection === OTHER_PO && (
                <input
                  className={`${field} mt-1.5`}
                  placeholder="PO/07/Nov/26-27"
                  value={poRef}
                  onChange={(e) => setPoRef(e.target.value)}
                  autoFocus
                />
              )}
            </>
          ) : (
            <input
              className={field}
              placeholder="PO/07/Nov/26-27"
              value={poRef}
              onChange={(e) => setPoRef(e.target.value)}
            />
          )}
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Manufacture date</span>
          <input className={field} type="date" value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Arrival date</span>
          <input
            className={field}
            type="date"
            value={arrivalDate}
            onChange={(e) => setArrivalDate(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Vendor best-before</span>
          <input
            className={field}
            type="date"
            value={bestBefore}
            onChange={(e) => setBestBefore(e.target.value)}
          />
        </label>
      </div>

      <p className="text-xs text-[var(--text-muted)]">
        Label photo upload comes with M7 (Notifications &amp; photos).
      </p>

      <button
        type="submit"
        disabled={busy || noMasters}
        className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
      >
        {busy ? "Registering…" : "Register bulk lot"}
      </button>
    </form>
  );
}
