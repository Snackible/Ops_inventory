import { anyMatch } from "./textMatch";

// Turns the text read off an invoice / delivery-challan photo into the fields
// Inward needs. Pure (no I/O): the OCR runs in the browser (lib/ocr), this just
// interprets its lines. Printed layouts vary a lot, so every field is a
// best guess the team checks — anything not found is left null, never invented.

export interface ScannedLine {
  description: string;
  quantity: number | null;
  unit: "kg" | "g" | "pcs" | null;
}

export interface ScannedInvoice {
  vendorName: string | null;
  invoiceNo: string | null;
  poRef: string | null;
  /** YYYY-MM-DD */
  invoiceDate: string | null;
  lines: ScannedLine[];
}

interface Vendor {
  name: string;
  products: string[];
}
interface Flavour {
  name: string;
}

export const normName = (n: string) =>
  n
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseDate(text: string): string | null {
  const num = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
  if (num) {
    const [, d, m, yRaw] = num;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
  }
  const named = text.match(/\b(\d{1,2})[\s\-]+([A-Za-z]{3})[a-z]*[\s\-,.]+(\d{2,4})\b/);
  if (named) {
    const mi = MONTHS.indexOf(named[2].toLowerCase());
    if (mi >= 0) {
      const y = named[3].length === 2 ? `20${named[3]}` : named[3];
      return `${y}-${String(mi + 1).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
    }
  }
  return null;
}

// Counts may be grouped ("2,600" or Indian "2,23,114") and carry unit words
// like Pkt/Nos; weights are kg/g. A "55g" inside the description is a pack
// size, not the quantity — see pickQty.
const QTY = /(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(kgs?|kilograms?|gms?|grms?|grams?|g|pcs?|pkts?|packets?|nos|units?|pieces?|boxes|box|bags?)\b/i;

const toNumber = (raw: string) =>
  /^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(raw) ? Number(raw.replace(/,/g, "")) : Number(raw.replace(",", "."));

function pickQty(row: string, next?: string): { quantity: number; unit: "kg" | "g" | "pcs" } | null {
  const all = [...row.matchAll(new RegExp(QTY.source, "gi"))];
  if (all.length === 0 && next) {
    const m = next.match(QTY);
    return m ? { quantity: toNumber(m[1]), unit: unitOf(m[2]) } : null;
  }
  // Counted units win (the quantity column), then kg; a bare "g" is usually
  // the pack size in the product name so it is the last resort.
  const rank = (m: RegExpMatchArray) => {
    const u = unitOf(m[2]);
    return u === "pcs" ? 0 : u === "kg" ? 1 : 2;
  };
  const best = [...all].sort((a, b) => rank(a) - rank(b) || (a.index ?? 0) - (b.index ?? 0))[0];
  if (!best) return null;
  // A lone weight in grams ("Ragi Peri Peri Chips 57g") is the pack size printed
  // in the product name, not how many arrived — leave the quantity for the team.
  if (unitOf(best[2]) === "g") return null;
  return { quantity: toNumber(best[1]), unit: unitOf(best[2]) };
}

function unitOf(u: string): "kg" | "g" | "pcs" {
  const x = u.toLowerCase();
  if (x.startsWith("k")) return "kg";
  if (x === "g" || x.startsWith("gm") || x.startsWith("gram")) return "g";
  return "pcs";
}

const wordSet = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .replace(/\d+(\.\d+)?\s*(kgs?|gms?|grms?|grams?|g|ml)\b/g, " ")
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );

/** The flavour a goods line most likely means: of those that plausibly match,
 *  the one sharing the most of its own words with the line (so "Ragi Peri Peri
 *  Chips" picks Peri Peri Ragi Chips, not the first ragi chips in the list). */
export function bestFlavour<T extends { name: string }>(description: string, flavours: T[]): T | undefined {
  const d = wordSet(description);
  let best: T | undefined;
  let bestScore = 0;
  for (const f of flavours) {
    if (!anyMatch(f.name, [description])) continue;
    const fw = wordSet(f.name);
    if (fw.size === 0) continue;
    let shared = 0;
    fw.forEach((w) => {
      if (d.has(w)) shared++;
    });
    const score = shared / fw.size + shared / 100;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

export function parseInvoiceText(rows: string[], vendors: Vendor[], flavours: Flavour[]): ScannedInvoice {
  const text = rows.join("\n");
  const flat = normName(text);

  // Vendor: the longest known vendor name that appears in the text.
  let vendor: Vendor | null = null;
  let best = 0;
  for (const v of vendors) {
    const n = normName(v.name);
    if (n.length >= 4 && flat.includes(n) && n.length > best) {
      vendor = v;
      best = n.length;
    }
  }

  // The number must contain a digit (so "Tax Invoice" isn't mistaken for it) and
  // stay on the same row as its label.
  // A printed invoice number has a digit; the label ("Invoice No.") often sits on
  // one row with the number on the next, so look on both.
  const NUM = /\b[A-Z0-9]*\d[A-Z0-9]*(?:[/\-][A-Z0-9]+)+\b|\b[A-Z]{0,4}\d{3,}[A-Z0-9]*\b/i;
  let invoiceNo: string | null = null;
  const labelAt = rows.findIndex((r) => /\b(?:invoice|challan|bill)\s*(?:no|number|#)/i.test(r) || /\binv(?:oice)?\s*[:#]/i.test(r));
  if (labelAt >= 0) {
    const after = rows[labelAt].replace(/^.*?(?:invoice|challan|bill)\s*(?:no|number|#)?\.?\s*[:#]?/i, "");
    invoiceNo = after.match(NUM)?.[0] ?? rows[labelAt + 1]?.match(NUM)?.[0] ?? null;
  }
  const poRef =
    text.match(/\bPO[/\-][A-Z0-9][A-Z0-9/\-]*/i)?.[0] ??
    text.match(/\b(?:p\.?\s?o\.?|purchase\s*order)\s*(?:no|number|ref)?\s*\.?\s*[:\-#]?\s*([A-Z0-9][A-Z0-9/\-]{3,})/i)?.[1] ??
    null;
  // Prefer a date on a row that mentions "date"; otherwise the first date anywhere.
  const invoiceDate =
    parseDate(rows.find((r) => /date/i.test(r) && parseDate(r)) ?? "") ?? parseDate(text);

  // Goods lines: rows that name something we know (a flavour, or one of the
  // vendor's listed products) — much safer than guessing at table columns.
  const known = [...flavours.map((f) => f.name), ...(vendor?.products ?? [])];
  const lines: ScannedLine[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    if (!anyMatch(row, known) && !flavours.some((f) => anyMatch(f.name, [row]))) return;
    // The quantity usually sits on the same row; if not, check the row below.
    const q = pickQty(row, rows[i + 1]);
    const key = normName(row);
    if (seen.has(key)) return;
    seen.add(key);
    lines.push({
      description: row.replace(/\s+/g, " ").trim(),
      quantity: q ? q.quantity : null,
      unit: q ? q.unit : null,
    });
  });

  return {
    vendorName: vendor?.name ?? null,
    invoiceNo,
    poRef,
    invoiceDate,
    lines,
  };
}
