import { after } from "next/server";
import { isSheetsConfigured, readTab } from "./googleSheets";
import { optionalEnv } from "./env";
import { getDb } from "./db";
import { getSyncState, isStale, recordSyncOk, recordSyncError } from "./syncState";
import { logEvent } from "./events";

// Vendors originate in the "Snackible Master Vendor 2025" tab of the shared sheet
// (one source of truth; one row per vendor x product). We no longer read that sheet
// on every request — a Google OAuth + Sheets API round trip per page wastes requests
// and, on a slow network to Google, stalls the whole render. Instead we mirror the
// sheet into our own `vendors` table (migration 0007) and read from there in one fast
// query. The mirror is refreshed in the background when it goes stale and on an admin's
// manual resync (POST /api/sync { source: "vendors" }), so a slow or down sheet never slows the app.

const TAB_TITLE = optionalEnv("VENDOR_SHEET_TAB") ?? "Snackible Master Vendor 2025";
const SYNC_SOURCE = "vendors";
// How long a mirror is trusted before a background refresh is kicked off on read.
const TTL_MS = 10 * 60 * 1000;

export interface Vendor {
  /** SUP-xx — the stable id used across the ops flow. */
  code: string;
  name: string;
  category?: string;
  poc?: string;
  contact?: string;
  email?: string;
  gstNo?: string;
  /** Distinct "Product name" cells from the vendor's rows — what the sheet says
   *  they supply. Free text (sizes, packaging materials and all); not every
   *  vendor sells finished flavours, so this is used to rank/suggest, never to
   *  hard-filter the vendor list. */
  products: string[];
}

export const isVendorsConfigured = isSheetsConfigured;

const clean = (v: unknown) => String(v ?? "").replace(/\r/g, "").trim();
const oneLine = (v: unknown) => clean(v).replace(/\s+/g, " ");
const key = (v: unknown) => oneLine(v).toLowerCase();

/** Turn the sheet rows into distinct vendors, keyed by SUP code. */
export function parseVendors(rows: string[][]): Vendor[] {
  const headerIdx = rows.findIndex((r) => r.some((c) => /vendor\s*name/i.test(String(c))));
  if (headerIdx < 0) return [];
  const header = rows[headerIdx].map((h) => key(h));
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const C = {
    category: col(/^category/),
    code: col(/vendor\s*code/),
    name: col(/vendor\s*name/),
    poc: col(/^poc/),
    contact: col(/contact\s*number/),
    email: col(/email/),
    gstNo: col(/gst\s*number/),
    product: col(/product\s*name/),
  };
  const at = (r: string[], i: number) => (i >= 0 ? oneLine(r[i]) : "");

  const byCode = new Map<string, Vendor>();
  const products = new Map<string, Set<string>>();
  for (const r of rows.slice(headerIdx + 1)) {
    const code = at(r, C.code);
    const name = at(r, C.name);
    if (!code || !name) continue; // only rows with a SUP code become vendors
    if (!byCode.has(code)) {
      // first row wins for the vendor's own details
      byCode.set(code, {
        code,
        name,
        category: at(r, C.category) || undefined,
        poc: at(r, C.poc) || undefined,
        contact: at(r, C.contact) || undefined,
        email: at(r, C.email) || undefined,
        gstNo: at(r, C.gstNo) || undefined,
        products: [],
      });
    }
    // every row is a product line, though — collect across all of this vendor's rows
    const product = at(r, C.product);
    if (product) (products.get(code) ?? products.set(code, new Set()).get(code)!).add(product);
  }
  for (const [code, v] of byCode) v.products = [...(products.get(code) ?? [])];
  // Sort by the numeric part of SUP-xx so the dropdown is in code order.
  return [...byCode.values()].sort((a, b) => {
    const na = Number(a.code.replace(/\D/g, "")) || 0;
    const nb = Number(b.code.replace(/\D/g, "")) || 0;
    return na - nb;
  });
}

interface VendorRow {
  code: string;
  name: string;
  category: string | null;
  poc: string | null;
  contact: string | null;
  email: string | null;
  gst_no: string | null;
  products: string[] | null;
}

function toVendor(r: VendorRow): Vendor {
  return {
    code: r.code,
    name: r.name,
    category: r.category ?? undefined,
    poc: r.poc ?? undefined,
    contact: r.contact ?? undefined,
    email: r.email ?? undefined,
    gstNo: r.gst_no ?? undefined,
    products: Array.isArray(r.products) ? r.products : [],
  };
}

/** Read the mirror. One fast local query — never touches the sheet. */
async function readVendorsFromDb(): Promise<Vendor[]> {
  const sql = getDb();
  const rows = (await sql`
    select code, name, category, poc, contact, email, gst_no, products
    from vendors
    order by nullif(regexp_replace(code, '\\D', '', 'g'), '')::int nulls last, code
  `) as VendorRow[];
  return rows.map(toVendor);
}

// Fallback: a direct (in-memory cached) sheet read for when the mirror table isn't
// there yet — i.e. before migration 0007 has been applied. Keeps the app working
// (just not fast) during that gap instead of showing an empty vendor list.
let memFallback: { data: Vendor[]; at: number } | null = null;
async function liveSheetVendors(): Promise<Vendor[]> {
  if (memFallback && Date.now() - memFallback.at < TTL_MS) return memFallback.data;
  const data = parseVendors(await readTab(TAB_TITLE));
  memFallback = { data, at: Date.now() };
  return data;
}

// Guards against a dogpile: within one server instance, only one sync runs at a time.
let inFlight: Promise<Vendor[]> | null = null;

/**
 * Pull the sheet and overwrite the mirror. The only place that touches Google.
 * Runs in the background (stale read) or on demand (admin refresh / cold start) —
 * never on the hot path of a normal page render.
 */
export async function syncVendors(reason = "manual"): Promise<Vendor[]> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const vendors = parseVendors(await readTab(TAB_TITLE));
      const sql = getDb();
      if (vendors.length > 0) {
        await sql.query(
          `insert into vendors (code, name, category, poc, contact, email, gst_no, products)
           select * from unnest(
             $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::jsonb[]
           )
           on conflict (code) do update set
             name = excluded.name, category = excluded.category, poc = excluded.poc,
             contact = excluded.contact, email = excluded.email, gst_no = excluded.gst_no,
             products = excluded.products, synced_at = now()`,
          [
            vendors.map((v) => v.code),
            vendors.map((v) => v.name),
            vendors.map((v) => v.category ?? null),
            vendors.map((v) => v.poc ?? null),
            vendors.map((v) => v.contact ?? null),
            vendors.map((v) => v.email ?? null),
            vendors.map((v) => v.gstNo ?? null),
            vendors.map((v) => JSON.stringify(v.products)),
          ],
        );
        // Drop vendors that have left the sheet, so the mirror can't go stale with ghosts.
        await sql.query(`delete from vendors where code <> all($1::text[])`, [
          vendors.map((v) => v.code),
        ]);
      }
      await recordSyncOk(SYNC_SOURCE, vendors.length);
      await logEvent({
        type: "vendors.synced",
        module: "m2",
        actor: null,
        entityType: "vendors",
        entityId: SYNC_SOURCE,
        payload: { count: vendors.length, reason },
      }).catch(() => {});
      return vendors;
    } catch (err) {
      await recordSyncError(SYNC_SOURCE, String(err instanceof Error ? err.message : err)).catch(
        () => {},
      );
      throw err;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * The vendor list for a page. Reads the local mirror (fast, offline-tolerant) and,
 * when that mirror is stale, schedules a background refresh that runs AFTER the
 * response is sent — so a slow sheet never slows the page down. Only the very first
 * load, before anything is mirrored, waits on the sheet (and even that falls back to
 * an empty list rather than hanging, via readTab's timeout).
 */
export async function getVendors(): Promise<Vendor[]> {
  if (!isVendorsConfigured) return readVendorsFromDb().catch(() => []);

  let rows: Vendor[];
  try {
    rows = await readVendorsFromDb();
  } catch {
    // Mirror table missing (migration 0007 not applied yet) — fall back to the sheet
    // so vendors still load, until the migration runs and the fast path takes over.
    return liveSheetVendors().catch(() => []);
  }

  // Cold mirror: nothing to show yet, so this one render waits for the first sync.
  if (rows.length === 0) {
    try {
      return await syncVendors("cold-start");
    } catch {
      return liveSheetVendors().catch(() => []);
    }
  }

  // Warm but stale: serve what we have, refresh out of band.
  const state = await getSyncState(SYNC_SOURCE).catch(() => null);
  if (isStale(state, TTL_MS)) {
    try {
      after(() => void syncVendors("stale").catch(() => {}));
    } catch {
      // Not in a request context (e.g. a script) — skip the background refresh.
    }
  }
  return rows;
}

export async function getVendorByCode(code: string): Promise<Vendor | null> {
  const sql = getDb();
  const rows = (await sql`
    select code, name, category, poc, contact, email, gst_no, products
    from vendors where code = ${code}
  `) as VendorRow[];
  return rows[0] ? toVendor(rows[0]) : null;
}

export { getSyncState as getVendorSyncState } from "./syncState";
