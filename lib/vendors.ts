import { isSheetsConfigured, readTab } from "./googleSheets";
import { optionalEnv } from "./env";

// Vendors read live from the "Snackible Master Vendor 2025" tab of the shared sheet
// (one source of truth; never copied into our DB). The sheet has one row per
// vendor x product; M2 collapses them to distinct vendors keyed by SUP code, which
// is the stable vendor id inward (M3) uses. Cached in memory for 5 minutes.

const TAB_TITLE = optionalEnv("VENDOR_SHEET_TAB") ?? "Snackible Master Vendor 2025";
const TTL_MS = 5 * 60 * 1000;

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

let cache: { data: Vendor[]; at: number } | null = null;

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

export async function getVendors(force = false): Promise<Vendor[]> {
  if (!isVendorsConfigured) return [];
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.data;
  const rows = await readTab(TAB_TITLE);
  const data = parseVendors(rows);
  cache = { data, at: Date.now() };
  return data;
}

export async function getVendorByCode(code: string): Promise<Vendor | null> {
  const vendors = await getVendors();
  return vendors.find((v) => v.code === code) ?? null;
}
