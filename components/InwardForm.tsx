"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, Plus, UploadSimple, X } from "@phosphor-icons/react";
import { bestFlavour, normName, parseInvoiceText, type ScannedInvoice, type ScannedLine } from "@/lib/invoiceParse";
import { shrinkImage, uploadPhotoFile } from "@/lib/uploadPhoto";
import { readDocumentRows } from "@/lib/ocr/readDocument";
import { anyMatch } from "@/lib/textMatch";
import { poCardOptions, vendorDigits, type POCard } from "@/lib/poCardMatch";
import SearchableSelect, { type SearchableOption } from "./SearchableSelect";
import KgInput from "./KgInput";
import { postJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

// Register a bulk lot. Flavours and vendors are passed in from the server (M2
// master data). On submit the server generates the batch code; we just show it.
//
// Not every vendor sells every flavour, and a PO already names what was ordered:
// - Picking a flavour restricts the vendor list to vendors the sheet says supply
//   it, and vice versa — and picking one that conflicts with what's already
//   chosen on the other side clears the stale choice instead of leaving it
//   stuck, so the now-restricted list is immediately ready to pick from. The
//   match is a heuristic (different systems, different wording), so it's never
//   a dead end: a match of nothing is treated as nothing to restrict by (full
//   list), and "Show all" / "+ Add new" are one click away regardless.
// - The PO reference is searchable across every saved PO (not just the chosen
//   vendor's) and picking one autofills the vendor and flavour, instead of
//   needing them picked first.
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

// A packet count with a known pack weight ("11,400 Pkt" of "Jawar Cheese Chips 55g")
// is also a weight: count x pack weight. Returns null when either is missing.
function packOf(line: ScannedLine): { pcs: number; packG: number } | null {
  return line.unit === "pcs" && line.quantity && line.packG ? { pcs: line.quantity, packG: line.packG } : null;
}
const kgOf = (p: { pcs: number; packG: number }) => Math.round(((p.pcs * p.packG) / 1000) * 1000) / 1000;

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
  // "pcs" for pre-packed stock that's counted rather than weighed; the number in
  // quantityKg is then the piece count.
  const [isPcs, setIsPcs] = useState(false);
  const [mfgDate, setMfgDate] = useState("");
  const [arrivalDate, setArrivalDate] = useState(today());
  const [bestBefore, setBestBefore] = useState("");
  const [poSelection, setPoSelection] = useState(""); // a PO id, OTHER_PO, or "" (none picked)
  const [poRef, setPoRef] = useState(""); // the free-typed fallback
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [invoiceName, setInvoiceName] = useState<string | null>(null);
  const [invoiceUploading, setInvoiceUploading] = useState(false);
  const [labelPhotoUrl, setLabelPhotoUrl] = useState<string | null>(null);
  const [labelPhotoName, setLabelPhotoName] = useState<string | null>(null);
  const [labelPhotoUploading, setLabelPhotoUploading] = useState(false);
  // Invoice / DC scan: the photo is read once, the fields it fills are ordinary
  // form fields the team can still edit, and its goods lines are applied one at
  // a time (each lot is registered separately).
  const [scan, setScan] = useState<ScannedInvoice | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanStatus, setScanStatus] = useState("Reading…");
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanVendorMissing, setScanVendorMissing] = useState(false);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [doneLines, setDoneLines] = useState<number[]>([]);
  const [skippedLines, setSkippedLines] = useState<number[]>([]);
  // The guided walk-through after a scan: dates apply to every item on the inward
  // unless one has its own, and the PO / dates steps can be skipped.
  const [sharedMfg, setSharedMfg] = useState("");
  const [sharedBest, setSharedBest] = useState("");
  const [poSkipped, setPoSkipped] = useState(false);
  const [datesSkipped, setDatesSkipped] = useState(false);
  const [photosDone, setPhotosDone] = useState(false);
  const [readChecked, setReadChecked] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [qtyKey, setQtyKey] = useState(0); // remounts KgInput to apply a scanned unit
  const [qtyUnit, setQtyUnit] = useState<"kg" | "pcs">("kg");
  const [activePack, setActivePack] = useState<{ pcs: number; packG: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string[]>([]);
  // One inward can bring several items (flavours). Each becomes its own lot with
  // its own batch number, sharing the vendor, PO, arrival date and invoice — and
  // the arrival check accepts or rejects each lot separately.
  // "Add another item" stages the item being filled in and clears it for the next.
  interface StagedItem {
    flavourCode: string;
    productName: string;
    quantity: number;
    uom: "kg" | "pcs";
    mfgDate: string | null;
    bestBefore: string | null;
    labelPhotoUrl: string | null;
    scanLine: number | null;
    // Set when the invoice counted packets and the pack weight is known, so the
    // item can be flipped between kg (count x pack weight) and the packet count.
    pack: { pcs: number; packG: number } | null;
  }
  const [staged, setStaged] = useState<StagedItem[]>([]);
  const [queued, setQueued] = useState(false);

  const noMasters = flavourList.length === 0 || vendorList.length === 0;
  const flavour = flavourList.find((f) => f.code === flavourCode);
  const vendor = vendorList.find((v) => v.code === vendorCode);

  // Vendors restricted to ones the sheet says supply the chosen flavour — unless
  // expanded, or nothing's chosen yet to restrict by. The currently selected
  // vendor always stays visible even if it falls outside the match, so picking
  // "Show all" never yanks away what's already chosen (picking a new flavour
  // instead clears it outright — see onFlavourSelect).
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

  // Every saved PO, searchable from scratch — not gated on a vendor being
  // picked first — but ranked so the vendor's own POs, then flavour-matching
  // ones, come first once those are known.
  const poOptions = useMemo(
    () => poCardOptions(poCards, vendorCode || undefined, flavour?.name),
    [poCards, vendorCode, flavour],
  );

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
    const newFlavour = flavourList.find((f) => f.code === value);
    if (newFlavour) {
      const matched = vendorList.filter((v) => anyMatch(newFlavour.name, v.products));
      if (matched.length === 1 && matched[0].code !== vendorCode) {
        // Only one vendor supplies this flavour, so there's nothing to choose —
        // select it (replacing a stale pick, if any).
        setVendorCode(matched[0].code);
        setPoSelection("");
        setPoRef("");
      } else if (vendor && matched.length > 0 && !matched.some((v) => v.code === vendor.code)) {
        // The vendor already picked doesn't supply this flavour — clear it
        // instead of leaving it stuck outside the now-restricted list.
        setVendorCode("");
        setPoSelection("");
        setPoRef("");
      }
    }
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
    const newVendor = vendorList.find((v) => v.code === value);
    if (flavour && newVendor) {
      const matched = flavourList.filter((f) => anyMatch(f.name, newVendor.products));
      if (matched.length > 0 && !matched.some((f) => f.code === flavour.code)) {
        // The flavour already picked isn't something this vendor supplies —
        // clear it instead of leaving it stuck outside the restricted list.
        setFlavourCode("");
      }
    }
  }

  function onPoSelect(value: string) {
    if (value === OTHER_PO) {
      setPoSelection(OTHER_PO);
      return;
    }
    setPoSelection(value);
    const po = poCards.find((c) => c.id === value);
    if (!po) return;
    // Autofill: this PO already names its vendor and line items, so use it to
    // fill in whatever isn't picked yet (or correct what's picked but wrong),
    // rather than making the operator pick vendor/flavour first.
    const v = vendorList.find((v) => v.code === po.vendorNo || vendorDigits(v.code) === vendorDigits(po.vendorNo));
    if (v && v.code !== vendorCode) {
      setVendorCode(v.code);
      setFlavourExpanded(false);
    }
    const f = flavourList.find((f) => anyMatch(f.name, po.products));
    if (f && f.code !== flavourCode) {
      setFlavourCode(f.code);
      setVendorExpanded(false);
    }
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

  async function onInvoiceChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await uploadInvoice(file);
  }

  async function uploadInvoice(file: File) {
    setInvoiceName(file.name);
    setInvoiceUrl(null);
    setInvoiceUploading(true);
    setError(null);
    try {
      setInvoiceUrl(await uploadPhotoFile(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the invoice");
      setInvoiceName(null);
    } finally {
      setInvoiceUploading(false);
    }
  }

  function clearInvoice() {
    setInvoiceUrl(null);
    setInvoiceName(null);
  }

  function applyLine(sc: ScannedInvoice, i: number, vendorOverride?: VendorOption) {
    const line = sc.lines[i];
    if (!line) return;
    setActiveLine(i);
    const f = bestFlavour(line.description, flavourList);
    if (f) {
      // Set directly rather than via onFlavourSelect: that would auto-pick/clear
      // the vendor and wipe the PO the scan just filled in.
      setFlavourCode(f.code);
      setVendorExpanded(false);
    }
    const v = vendorOverride ?? vendorList.find((v) => v.code === vendorCode);
    if (v) setVendorCode(v.code);
    const pack = packOf(line);
    setActivePack(pack);
    // Packets with a known weight go in as kg (so they land in the kg stock);
    // the team can flip back to counting packets.
    const unit = line.unit === "pcs" && !pack ? "pcs" : "kg";
    setQtyUnit(unit);
    setIsPcs(unit === "pcs");
    setQtyKey((k) => k + 1);
    setQuantityKg(
      line.quantity === null
        ? ""
        : String(pack ? kgOf(pack) : line.unit === "g" ? line.quantity / 1000 : line.quantity),
    );
  }

  /** Switch the item being filled in between kg and the invoice's packet count. */
  function togglePackUnit() {
    if (!activePack) return;
    const toPcs = !isPcs;
    setQtyUnit(toPcs ? "pcs" : "kg");
    setIsPcs(toPcs);
    setQtyKey((k) => k + 1);
    setQuantityKg(String(toPcs ? activePack.pcs : kgOf(activePack)));
  }

  async function onScanChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setScanBusy(true);
    setScanError(null);
    setScan(null);
    setDoneLines([]);
    setSkippedLines([]);
    setPoSkipped(false);
    setDatesSkipped(false);
    setPhotosDone(false);
    setReadChecked(false);
    setScanPct(0);
    setActiveLine(null);
    try {
      const file = await shrinkImage(picked);
      const rows = await readDocumentRows(file, (p) => {
        setScanPct(Math.round(p.pct));
        setScanStatus(p.stage === "loading" ? "Loading reader…" : "Reading…");
      });
      if (rows.length === 0) throw new Error("Couldn't read any text from that photo — try a clearer, well-lit one.");
      const sc = parseInvoiceText(rows, vendorList, flavourList);
      setScan(sc);
      // Keep the photo as the lot's invoice attachment too.
      void uploadInvoice(file);

      let vendorMatch: VendorOption | undefined;
      if (sc.vendorName) {
        const n = normName(sc.vendorName);
        vendorMatch = vendorList.find((v) => {
          const vn = normName(v.name);
          return vn && n && (vn.includes(n) || n.includes(vn));
        });
      }
      setScanVendorMissing(Boolean(sc.vendorName) && !vendorMatch);
      if (vendorMatch) {
        setVendorCode(vendorMatch.code);
        setPoSelection("");
        setPoRef("");
      }
      if (sc.poRef) {
        const target = normName(sc.poRef);
        const card = poCards.find((c) => normName(c.poNumber) === target);
        if (card && poCardsConfigured) {
          setPoSelection(card.id);
        } else if (poCardsConfigured) {
          setPoSelection(OTHER_PO);
          setPoRef(sc.poRef);
        } else {
          setPoRef(sc.poRef);
        }
      }
      // Add every line that's clear straight away; only the ones that aren't
      // (no matching flavour or quantity) are left to fill in by hand.
      const auto = resolveScanLines(sc, []);
      if (auto.length > 0) {
        setStaged(auto);
        setDoneLines(auto.map((it) => it.scanLine as number));
        setFlavourCode("");
        clearItemFields();
        setQtyKey((k) => k + 1);
      }
      const firstOpen = sc.lines.findIndex((_, i) => !auto.some((it) => it.scanLine === i));
      if (firstOpen !== -1) applyLine(sc, firstOpen, vendorMatch);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Couldn't scan that photo");
    } finally {
      setScanBusy(false);
    }
  }

  function clearScan() {
    setScan(null);
    setActiveLine(null);
    setDoneLines([]);
    setSkippedLines([]);
    setScanVendorMissing(false);
  }

  async function onLabelPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLabelPhotoName(file.name);
    setLabelPhotoUrl(null);
    setLabelPhotoUploading(true);
    setError(null);
    try {
      setLabelPhotoUrl(await uploadPhotoFile(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the label photo");
      setLabelPhotoName(null);
    } finally {
      setLabelPhotoUploading(false);
    }
  }

  function clearLabelPhoto() {
    setLabelPhotoUrl(null);
    setLabelPhotoName(null);
  }

  // Without PO Cards configured the field is plain text and poSelection is never set.
  const poRefToSend = !poCardsConfigured || poSelection === OTHER_PO ? poRef.trim() || null : poSelection
    ? poOptions.find((p) => p.id === poSelection)?.poNumber ?? null
    : null;

  /** The item currently being filled in, if it's complete enough to register. */
  function currentItem(): StagedItem | null {
    if (!flavourCode || !(Number(quantityKg) > 0)) return null;
    return {
      flavourCode,
      productName: flavour?.name ?? flavourCode,
      quantity: Number(quantityKg),
      uom: isPcs ? "pcs" : "kg",
      mfgDate: mfgDate || null,
      bestBefore: bestBefore || null,
      labelPhotoUrl,
      scanLine: activeLine,
      pack: activePack,
    };
  }

  function clearItemFields() {
    setActivePack(null);
    setQuantityKg("");
    setMfgDate("");
    setBestBefore("");
    clearLabelPhoto();
  }

  /** The scanned lines that already say which flavour and how much — ready to
   *  register as they are. Lines it can't resolve are left for the team. */
  function resolveScanLines(sc: ScannedInvoice, skip: number[]) {
    const items: StagedItem[] = [];
    sc.lines.forEach((line, i) => {
      if (skip.includes(i)) return;
      const f = bestFlavour(line.description, flavourList);
      if (!f || !line.quantity) return;
      const pack = packOf(line);
      items.push({
        flavourCode: f.code,
        productName: f.name,
        quantity: pack ? kgOf(pack) : line.unit === "g" ? line.quantity / 1000 : line.quantity,
        uom: pack || line.unit !== "pcs" ? "kg" : "pcs",
        mfgDate: null,
        bestBefore: null,
        labelPhotoUrl: null,
        scanLine: i,
        pack,
      });
    });
    return items;
  }

  /** Re-stage any scanned lines still sitting in the list (e.g. after removing one). */
  function addAllScanLines() {
    if (!scan) return;
    const items = resolveScanLines(scan, doneLines).map((it) => ({
      ...it,
      mfgDate: mfgDate || null,
      bestBefore: bestBefore || null,
    }));
    if (items.length === 0) {
      setError("None of the remaining lines matched a flavour with a quantity — pick them one at a time.");
      return;
    }
    setError(null);
    setStaged((cur) => [...cur, ...items]);
    setDoneLines((cur) => [...cur, ...items.map((it) => it.scanLine as number)]);
    setFlavourCode("");
    clearItemFields();
    setQtyKey((k) => k + 1);
    setActiveLine(null);
  }

  /** Leave this scanned line out and move on to the next one that needs attention. */
  function skipLine() {
    if (!scan || activeLine === null) return;
    const done = [...doneLines, activeLine];
    setDoneLines(done);
    setSkippedLines((cur) => [...cur, activeLine]);
    setFlavourCode("");
    clearItemFields();
    setQtyKey((k) => k + 1);
    const next = scan.lines.findIndex((_, i) => !done.includes(i));
    if (next !== -1) applyLine(scan, next);
    else setActiveLine(null);
  }

  function addAnotherItem() {
    const item = currentItem();
    if (!item) {
      setError("Pick a flavour and enter a quantity before adding another item.");
      return;
    }
    setError(null);
    setStaged((cur) => [...cur, item]);
    if (item.scanLine !== null) setSkippedLines((cur) => cur.filter((n) => n !== item.scanLine));
    setFlavourCode("");
    clearItemFields();
    setQtyKey((k) => k + 1);
    if (scan && item.scanLine !== null) {
      const done = [...doneLines, item.scanLine];
      setDoneLines(done);
      const next = scan.lines.findIndex((_, i) => !done.includes(i));
      if (next !== -1) applyLine(scan, next);
      else setActiveLine(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const last = currentItem();
    const items = last ? [...staged, last] : staged;
    if (items.length === 0) {
      setError("Pick a flavour and enter a quantity.");
      return;
    }
    setBusy(true);
    setError(null);
    setCreated([]);
    setQueued(false);
    const codes: string[] = [];
    let queuedAny = false;
    let doneCount = 0;
    try {
      for (const item of items) {
        try {
          const data = await postJson<{ batch: { batch_code: string } }>("/api/inward/batches", {
            flavourCode: item.flavourCode,
            vendorCode,
            productName: item.productName,
            quantityKg: item.quantity,
            uom: item.uom,
            arrivalDate,
            mfgDate: item.mfgDate ?? (sharedMfg || null),
            bestBefore: item.bestBefore ?? (sharedBest || null),
            poRef: poRefToSend,
            labelPhotoUrl: item.labelPhotoUrl,
            invoiceUrl,
          });
          codes.push(data.batch.batch_code);
        } catch (err) {
          if (!(err instanceof QueuedError)) throw err;
          queuedAny = true; // saved on the device — it registers when back online
        }
        doneCount++;
      }
      setCreated(codes);
      setQueued(queuedAny);
      setStaged([]);
      clearItemFields();
      // More lines left on a scanned invoice? Move straight to the next one,
      // keeping the PO and invoice attachment they share.
      const done = [...doneLines, ...items.map((it) => it.scanLine).filter((n): n is number => n !== null)];
      const next = scan ? scan.lines.findIndex((_, i) => !done.includes(i)) : -1;
      if (scan) setDoneLines(done);
      if (scan && next !== -1) {
        applyLine(scan, next);
      } else {
        setActiveLine(null);
        setPoSelection("");
        setPoRef("");
        clearInvoice();
        // Delivery finished: reset the scan and the guided steps for the next one.
        clearScan();
        setSharedMfg("");
        setSharedBest("");
        setPoSkipped(false);
        setDatesSkipped(false);
        setPhotosDone(false);
        setReadChecked(false);
      }
      router.refresh();
    } catch (err) {
      // Some items may already be registered — keep only the ones that weren't.
      const failedFrom = items.slice(doneCount);
      setStaged(failedFrom.filter((it) => it !== last));
      if (codes.length > 0) setCreated(codes);
      setError(
        (err instanceof Error ? err.message : "Something went wrong") +
          (codes.length > 0 ? ` — ${codes.join(", ")} registered; the rest are still listed.` : ""),
      );
    } finally {
      setBusy(false);
    }
  }

  const field = "field";
  const label = "field-label";

  const flavourSearchOptions: SearchableOption[] = flavourOptions.map((f) => ({
    value: f.code,
    label: `${f.code} · ${f.name}`,
  }));
  const flavourExtra: SearchableOption[] = [
    ...(flavourHiddenCount > 0
      ? [{ value: SHOW_ALL, label: `Show all flavours (${flavourHiddenCount} more)…` }]
      : []),
    { value: ADD_NEW, label: "+ Add a new flavour…" },
  ];

  const vendorSearchOptions: SearchableOption[] = vendorOptions.map((v) => ({
    value: v.code,
    label: `${v.code} · ${v.name}`,
  }));
  const vendorExtra: SearchableOption[] = [
    ...(vendorHiddenCount > 0 ? [{ value: SHOW_ALL, label: `Show all vendors (${vendorHiddenCount} more)…` }] : []),
    ...(poCardsConfigured ? [{ value: ADD_NEW, label: "+ Add a new vendor…" }] : []),
  ];

  const poSearchOptions: SearchableOption[] = poOptions.map((p) => ({
    value: p.id,
    label: `${p.poNumber} · ${p.vendorName}${p.matches ? " — matches this flavour" : ""}`,
    searchText: [p.poNumber, p.vendorName, p.vendorNo].join(" "),
  }));
  const poExtra: SearchableOption[] = [{ value: OTHER_PO, label: "Other / type manually…" }];
  const poSelected = poOptions.find((p) => p.id === poSelection);
  const poDisplayLabel =
    poSelection === OTHER_PO
      ? "Other / type manually…"
      : poSelected
        ? `${poSelected.poNumber} · ${poSelected.vendorName}${poSelected.matches ? " — matches this flavour" : ""}`
        : "";

  // ---- Guided walk-through after a scan: what's still missing, one step at a time.
  const readyCount = staged.length + (currentItem() ? 1 : 0);
  const openLine = scan ? scan.lines.findIndex((_, i) => !doneLines.includes(i)) : -1;
  const needsManualItem = Boolean(scan) && scan!.lines.length === 0 && readyCount === 0;
  const hasPo = Boolean(poRefToSend);
  type GuideStep = "check" | "vendor" | "items" | "po" | "dates" | "photos" | "done";
  const guideStep: GuideStep = !scan
    ? "done"
    : !readChecked
      ? "check"
      : !vendorCode
      ? "vendor"
      : openLine !== -1 || needsManualItem
        ? "items"
        : !hasPo && !poSkipped
          ? "po"
          : readyCount > 0 && !(sharedMfg && sharedBest) && !datesSkipped
            ? "dates"
            : readyCount > 0 && !photosDone
              ? "photos"
              : "done";
  const guideOrder: GuideStep[] = ["check", "vendor", "items", "po", "dates", "photos", "done"];
  const guideDone = (step: GuideStep) => guideOrder.indexOf(guideStep) > guideOrder.indexOf(step);
  const openLineData = scan && openLine !== -1 ? scan.lines[openLine] : null;
  const allFlavourOptions: SearchableOption[] = flavourList.map((f) => ({
    value: f.code,
    label: `${f.code} · ${f.name}`,
  }));
  const allVendorOptions: SearchableOption[] = vendorList.map((v) => ({
    value: v.code,
    label: `${v.code} · ${v.name}`,
  }));
  const linesLeft = scan ? scan.lines.filter((_, i) => !doneLines.includes(i)).length : 0;

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      <QueuedNote show={queued}>
        Lot saved on this device — it will be registered (and get its batch number) when you&apos;re back online.
      </QueuedNote>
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
      {created.length > 0 && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Registered{" "}
          {created.map((c, i) => (
            <span key={c}>
              {i > 0 && ", "}
              <span className="font-mono font-semibold">{c}</span>
            </span>
          ))}{" "}
          — each now pending its own admin arrival check.
        </div>
      )}

      <div className="rounded-lg border border-dashed border-[var(--panel-border-strong)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="invoice-scan"
            className={`btn btn-primary shrink-0 gap-1.5 px-3 py-1.5 text-xs ${scanBusy ? "pointer-events-none opacity-60" : ""}`}
          >
            <Camera size={14} />
            {scanBusy ? scanStatus : scan ? "Scan another" : "Scan invoice / DC"}
          </label>
          <input
            id="invoice-scan"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onScanChange}
            disabled={scanBusy}
            className="sr-only"
          />
          <span className="text-[11px] text-[var(--text-muted)]">
            Take a photo — vendor, PO and items fill in below for you to check.
          </span>
        </div>
        {scanBusy && (
          <div className="mt-2.5" role="status" aria-live="polite">
            <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
              <span>{scanStatus}</span>
              <span>{scanPct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--panel-border)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                style={{ width: `${scanPct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Reading on this phone — a sideways photo takes a little longer.
            </p>
          </div>
        )}
        {scanError && <p className="mt-2 text-xs text-[var(--danger)]">{scanError}</p>}
        {scan && (
          <div className="mt-3 space-y-2 text-xs">
            <p className="text-[var(--text-secondary)]">
              <span className="font-semibold">Read from the document — check before registering.</span>{" "}
              {scan.vendorName ?? "Vendor not found"}
              {scan.invoiceNo ? ` · Inv ${scan.invoiceNo}` : ""}
              {scan.poRef ? ` · ${scan.poRef}` : ""}
            </p>
            {scanVendorMissing && (
              <p className="text-[var(--warn)]">
                &ldquo;{scan.vendorName}&rdquo; isn&apos;t in the vendor list — pick the vendor yourself.
              </p>
            )}
            {!scanBusy && (
              <div
                role="group"
                aria-label="What's left to fill in"
                className="space-y-2.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft-bg)] p-3"
              >
                <ol className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ["check", "Read"],
                      ["vendor", "Vendor"],
                      ["items", "Items"],
                      ["po", "PO"],
                      ["dates", "Dates"],
                      ["photos", "Photos"],
                    ] as [GuideStep, string][]
                  ).map(([key, name]) => (
                    <li
                      key={key}
                      aria-current={guideStep === key ? "step" : undefined}
                      className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${
                        guideStep === key
                          ? "bg-[var(--accent)] font-semibold text-white"
                          : guideDone(key)
                            ? "text-[var(--ok)]"
                            : "text-[var(--text-muted)]"
                      }`}
                    >
                      {guideDone(key) && <Check size={11} weight="bold" />}
                      {name}
                    </li>
                  ))}
                </ol>

                {guideStep === "check" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">Here&apos;s what was read</p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[var(--text-secondary)]">
                      <dt className="text-[var(--text-muted)]">Vendor</dt>
                      <dd>{scan.vendorName ?? (scan.vendorGuess ? `${scan.vendorGuess} (not in your list)` : "not found")}</dd>
                      <dt className="text-[var(--text-muted)]">Invoice no.</dt>
                      <dd>{scan.invoiceNo ?? "not found"}</dd>
                      <dt className="text-[var(--text-muted)]">Date</dt>
                      <dd>{scan.invoiceDate ?? "not found"}</dd>
                      <dt className="text-[var(--text-muted)]">Items</dt>
                      <dd>
                        {scan.lines.length === 0
                          ? "none found"
                          : `${scan.lines.length} line${scan.lines.length === 1 ? "" : "s"}, ${
                              staged.length + (currentItem() ? 1 : 0)
                            } matched to a flavour`}
                      </dd>
                    </dl>
                    <p className="text-[var(--text-muted)]">
                      Anything wrong or missing is fixed in the next steps.
                    </p>
                    <button
                      type="button"
                      onClick={() => setReadChecked(true)}
                      className="btn btn-primary px-4 py-1.5 text-xs"
                    >
                      Looks right — next
                    </button>
                  </div>
                )}

                {guideStep === "vendor" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">Who is this delivery from?</p>
                    <p className="text-[var(--text-muted)]">
                      {scan.vendorName
                        ? `Couldn't match "${scan.vendorName}" to a vendor.`
                        : scan.vendorGuess
                          ? `"${scan.vendorGuess}" isn't in your vendor list.`
                          : "No vendor name could be read from the photo."}{" "}
                      Pick one, or add it as a new vendor.
                    </p>
                    <SearchableSelect
                      value={vendorCode}
                      options={allVendorOptions}
                      extra={poCardsConfigured ? [{ value: ADD_NEW, label: "+ Add as a new vendor…" }] : []}
                      placeholder="Search vendor…"
                      onSelect={(v) => {
                        onVendorSelect(v);
                        if (v === ADD_NEW) setNewVendorName(scan.vendorName ?? scan.vendorGuess ?? "");
                      }}
                    />
                    {addingVendor && (
                      <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--panel-border)] bg-[var(--app-bg-tint)] p-2.5">
                        <input
                          className={field}
                          placeholder="Vendor name"
                          value={newVendorName}
                          onChange={(e) => setNewVendorName(e.target.value)}
                          autoFocus
                        />
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Gets the next SUP code in the shared vendor sheet. Address, GST and contact can be filled
                          in later.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={addBusy || !newVendorName.trim()}
                            onClick={addVendor}
                            className="btn btn-primary flex-1 px-3 py-1.5 text-xs"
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
                  </div>
                )}

                {guideStep === "items" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {openLineData
                        ? `Item ${openLine + 1} of ${scan.lines.length}: ${openLineData.description}`
                        : "Add the items on this delivery"}
                    </p>
                    <p className="text-[var(--text-muted)]">
                      {openLineData && !bestFlavour(openLineData.description, flavourList)
                        ? "This one isn't in your flavour list yet — pick the closest flavour, or add a new one in the form below."
                        : "Check the flavour and quantity, then add it."}
                    </p>
                    <SearchableSelect
                      value={flavourCode}
                      options={allFlavourOptions}
                      placeholder="Search flavour…"
                      onSelect={(v) => setFlavourCode(v)}
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        aria-label={`Quantity in ${isPcs ? "pcs" : "kg"}`}
                        placeholder="Quantity"
                        value={quantityKg}
                        onChange={(e) => setQuantityKg(e.target.value)}
                        className="field w-32"
                      />
                      <span className="text-[var(--text-muted)]">{isPcs ? "pcs" : "kg"}</span>
                    </div>
                    {activePack && (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Invoice says {activePack.pcs.toLocaleString("en-IN")} packets × {activePack.packG} g.{" "}
                        <button type="button" onClick={togglePackUnit} className="font-medium text-[var(--accent-soft-fg)] underline">
                          {isPcs ? `Use ${kgOf(activePack).toLocaleString("en-IN")} kg instead` : "Count in packets instead"}
                        </button>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={addAnotherItem}
                        disabled={!flavourCode || !(Number(quantityKg) > 0)}
                        className="btn btn-primary gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Plus size={13} />
                        Add this item
                        {linesLeft > 1 ? ` · ${linesLeft - 1} more after` : ""}
                      </button>
                      {openLineData && (
                        <button type="button" onClick={skipLine} className="btn btn-ghost px-3 py-1.5 text-xs">
                          Skip this line
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {guideStep === "po" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">Which PO is this against?</p>
                    <p className="text-[var(--text-muted)]">No PO number was found on the document.</p>
                    {poCardsConfigured ? (
                      <SearchableSelect
                        value={poSelection}
                        options={poSearchOptions}
                        extra={poExtra}
                        placeholder="Search PO number, vendor or item…"
                        onSelect={onPoSelect}
                      />
                    ) : (
                      <input
                        className={field}
                        placeholder="PO/07/Nov/26-27"
                        value={poRef}
                        onChange={(e) => setPoRef(e.target.value)}
                      />
                    )}
                    {poCardsConfigured && poSelection === OTHER_PO && (
                      <input
                        className={field}
                        placeholder="PO/07/Nov/26-27"
                        value={poRef}
                        onChange={(e) => setPoRef(e.target.value)}
                      />
                    )}
                    <button type="button" onClick={() => setPoSkipped(true)} className="btn btn-ghost px-3 py-1.5 text-xs">
                      {hasPo ? "Continue" : "No PO for this one"}
                    </button>
                  </div>
                )}

                {guideStep === "dates" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">When was it made?</p>
                    <p className="text-[var(--text-muted)]">
                      Dates aren&apos;t on the invoice. Fill them in once — they apply to all {readyCount} item
                      {readyCount === 1 ? "" : "s"}.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className={label}>Manufacture date</span>
                        <input
                          className={field}
                          type="date"
                          value={sharedMfg}
                          onChange={(e) => setSharedMfg(e.target.value)}
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className={label}>Vendor best-before</span>
                        <input
                          className={field}
                          type="date"
                          value={sharedBest}
                          onChange={(e) => setSharedBest(e.target.value)}
                        />
                      </label>
                    </div>
                    <button type="button" onClick={() => setDatesSkipped(true)} className="btn btn-ghost px-3 py-1.5 text-xs">
                      {sharedMfg || sharedBest ? "Continue" : "Skip dates for now"}
                    </button>
                  </div>
                )}

                {guideStep === "photos" && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text-primary)]">Invoice photo</p>
                    <p className="text-[var(--text-muted)]">
                      {invoiceUploading
                        ? "Uploading the invoice photo — wait for it to finish, then continue."
                        : invoiceUrl
                          ? "The invoice photo is attached to every lot on this delivery."
                          : "The invoice photo isn't attached. Try again, or continue without it."}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {!invoiceUploading && !invoiceUrl && (
                        <label htmlFor="invoice-upload" className="btn btn-ghost gap-1.5 px-3 py-1.5 text-xs">
                          <UploadSimple size={13} />
                          Upload invoice photo
                        </label>
                      )}
                      {invoiceUploading && (
                        <span className="flex items-center gap-1.5 text-[var(--text-secondary)]" role="status">
                          <span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
                          Uploading…
                        </span>
                      )}
                      {invoiceUrl && !invoiceUploading && (
                        <span className="flex items-center gap-1 text-[var(--ok)]">
                          <Check size={13} weight="bold" />
                          {invoiceName ?? "Uploaded"}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPhotosDone(true)}
                        disabled={invoiceUploading}
                        className="btn btn-primary ml-auto px-4 py-1.5 text-xs"
                      >
                        {invoiceUploading ? "Uploading…" : invoiceUrl ? "Next" : "Continue without it"}
                      </button>
                    </div>
                  </div>
                )}

                {guideStep === "done" && (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 font-semibold text-[var(--ok)]">
                      <Check size={13} weight="bold" />
                      {readyCount > 0
                        ? `${readyCount} item${readyCount === 1 ? "" : "s"} ready`
                        : "Nothing left to fill in"}
                    </p>
                    <p className="text-[var(--text-muted)]">
                      Look over the list below, then register. Each item
                      gets its own batch for the arrival check.
                    </p>
                  </div>
                )}
              </div>
            )}
            {scan.lines.length === 0 ? (
              <p className="text-[var(--text-muted)]">No item lines were found — fill the lot in by hand.</p>
            ) : (
              <ul className="space-y-1">
                {scan.lines.map((l, i) => {
                  const isDone = doneLines.includes(i);
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => applyLine(scan, i)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left ${
                          activeLine === i
                            ? "border-[var(--accent)] bg-[var(--accent-soft-bg)]"
                            : "border-[var(--panel-border)]"
                        } ${isDone ? "opacity-50" : ""}`}
                      >
                        <span className="min-w-0 truncate">{l.description}</span>
                        <span className="shrink-0 text-[var(--text-muted)]">
                          {skippedLines.includes(i) ? "skipped" : isDone ? "added" : l.quantity !== null ? `${l.quantity} ${l.unit ?? ""}${packOf(l) ? ` ≈ ${kgOf(packOf(l)!)} kg` : ""}` : "qty ?"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {scan.lines.filter((_, i) => !doneLines.includes(i)).length > 1 && (
              <button
                type="button"
                onClick={addAllScanLines}
                className="btn btn-primary w-full gap-1.5 px-3 py-1.5 text-xs"
              >
                <Plus size={13} />
                Add the remaining {scan.lines.filter((_, i) => !doneLines.includes(i)).length} lines
              </button>
            )}
            <button type="button" onClick={clearScan} className="text-[var(--text-muted)] underline">
              Clear scan
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={label}>Flavour</span>
          <SearchableSelect
            value={flavourCode}
            options={flavourSearchOptions}
            extra={flavourExtra}
            placeholder="Search flavour…"
            onSelect={onFlavourSelect}
          />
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
                  className="btn btn-primary flex-1 px-3 py-1.5 text-xs"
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
          <SearchableSelect
            value={vendorCode}
            options={vendorSearchOptions}
            extra={vendorExtra}
            placeholder="Search vendor…"
            onSelect={onVendorSelect}
          />
          {addingVendor && guideStep !== "vendor" && (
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
                  className="btn btn-primary flex-1 px-3 py-1.5 text-xs"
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
          <span className={label}>Quantity ({isPcs ? "pcs" : "kg"})</span>
          <KgInput key={qtyKey} className={field} value={quantityKg} onChange={setQuantityKg} required={staged.length === 0} allowPcs onPcsChange={setIsPcs} initialUnit={qtyUnit} />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>PO reference (optional)</span>
          {poCardsConfigured ? (
            <>
              <SearchableSelect
                value={poSelection}
                options={poSearchOptions}
                extra={poExtra}
                placeholder="Search PO number, vendor or item…"
                onSelect={onPoSelect}
              />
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

      <label className="flex flex-col gap-1">
        <span className={label}>Vendor invoice (optional)</span>
        <div className="flex items-center gap-2">
          <label
            htmlFor="invoice-upload"
            className={`btn btn-ghost shrink-0 gap-1.5 px-3 py-1.5 text-xs ${
              invoiceUploading ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <UploadSimple size={14} />
            {invoiceUrl ? "Replace file" : "Choose file"}
          </label>
          <input
            id="invoice-upload"
            type="file"
            accept="image/*,application/pdf"
            onChange={onInvoiceChange}
            disabled={invoiceUploading}
            className="sr-only"
          />
          {invoiceUploading && <span className="text-xs text-[var(--text-muted)]">Uploading…</span>}
          {invoiceUrl && !invoiceUploading && (
            <>
              <span className="min-w-0 truncate text-xs text-[var(--ok)]">
                {invoiceName ?? "Uploaded"}
              </span>
              <button
                type="button"
                onClick={clearInvoice}
                aria-label="Remove the vendor invoice"
                className="btn btn-ghost shrink-0 px-1.5 py-1.5"
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          Attach the vendor invoice now — the admin or QC check needs it before deciding.
        </span>
      </label>

      <label className="flex flex-col gap-1">
        <span className={label}>Vendor label photo (optional)</span>
        <div className="flex items-center gap-2">
          <label
            htmlFor="label-photo-upload"
            className={`btn btn-ghost shrink-0 gap-1.5 px-3 py-1.5 text-xs ${
              labelPhotoUploading ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <UploadSimple size={14} />
            {labelPhotoUrl ? "Replace file" : "Choose file"}
          </label>
          <input
            id="label-photo-upload"
            type="file"
            accept="image/*"
            onChange={onLabelPhotoChange}
            disabled={labelPhotoUploading}
            className="sr-only"
          />
          {labelPhotoUploading && <span className="text-xs text-[var(--text-muted)]">Uploading…</span>}
          {labelPhotoUrl && !labelPhotoUploading && (
            <>
              <span className="min-w-0 truncate text-xs text-[var(--ok)]">
                {labelPhotoName ?? "Uploaded"}
              </span>
              <button
                type="button"
                onClick={clearLabelPhoto}
                aria-label="Remove the vendor label photo"
                className="btn btn-ghost shrink-0 px-1.5 py-1.5"
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          A photo of the vendor&apos;s own label on the sack, for the admin/QC check.
        </span>
      </label>

      {staged.length > 0 && (
        <div className="rounded-lg border border-[var(--panel-border)] p-2.5">
          <p className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            Items on this inward ({staged.length})
          </p>
          <ul className="space-y-1">
            {staged.map((it, i) => (
              <li key={i} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  {it.flavourCode} · {it.productName}
                  {it.pack && (
                    <span className="ml-1.5 text-[var(--text-faint)]">
                      {it.pack.pcs.toLocaleString("en-IN")} pkts × {it.pack.packG} g
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[var(--text-muted)]">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    aria-label={`Quantity of ${it.productName}`}
                    value={it.quantity}
                    onChange={(e) =>
                      setStaged((cur) =>
                        cur.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)),
                      )
                    }
                    className="field w-20 px-2 py-1 text-xs"
                  />
                  {it.uom}
                  {it.pack && (
                    <button
                      type="button"
                      onClick={() =>
                        setStaged((cur) =>
                          cur.map((x, j) =>
                            j === i && x.pack
                              ? x.uom === "kg"
                                ? { ...x, uom: "pcs", quantity: x.pack.pcs }
                                : { ...x, uom: "kg", quantity: kgOf(x.pack) }
                              : x,
                          ),
                        )
                      }
                      className="text-[11px] font-medium text-[var(--accent-soft-fg)] underline"
                    >
                      {it.uom === "kg" ? "use pcs" : "use kg"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStaged((cur) => cur.filter((_, j) => j !== i))}
                    aria-label={`Remove ${it.productName}`}
                    className="btn btn-ghost px-1 py-1"
                  >
                    <X size={12} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!vendorCode ? (
        <p className="text-xs text-[var(--text-muted)]">Pick a vendor to register this inward.</p>
      ) : null}

      <button
        type="button"
        onClick={addAnotherItem}
        disabled={busy || !vendorCode || !flavourCode || !(Number(quantityKg) > 0)}
        className="btn btn-ghost w-full gap-1.5 px-4 py-2 text-sm"
      >
        <Plus size={14} />
        Add another item from this inward
      </button>

      <button
        type="submit"
        disabled={
          busy ||
          noMasters ||
          !vendorCode ||
          (staged.length === 0 && !currentItem()) ||
          invoiceUploading ||
          labelPhotoUploading
        }
        className="btn btn-primary w-full px-4 py-2.5"
      >
        {busy
          ? "Registering…"
          : staged.length + (currentItem() ? 1 : 0) > 1
            ? `Register ${staged.length + (currentItem() ? 1 : 0)} lots`
            : "Register bulk lot"}
      </button>
    </form>
  );
}
