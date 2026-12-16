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

const QTY = /(\d+(?:[.,]\d+)?)\s*(kgs?|kilograms?|gms?|grams?|g|pcs?|nos|units?|pieces?|boxes|box)\b/i;

function unitOf(u: string): "kg" | "g" | "pcs" {
  const x = u.toLowerCase();
  if (x.startsWith("k")) return "kg";
  if (x === "g" || x.startsWith("gm") || x.startsWith("gram")) return "g";
  return "pcs";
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
  const invoiceNo =
    text.match(/\b(?:invoice|inv|challan|dc|bill)[^\S\n]*(?:no|number|num|#)?[^\S\n]*\.?[^\S\n]*[:\-#]?[^\S\n]*([A-Z0-9/\-]*\d[A-Z0-9/\-]*)/i)?.[1] ??
    null;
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
    // On a row the quantity column is last ("Ragi Chips 500 gm   12.5 kg": the
    // 500 gm is the pack size), so take the last unit-tagged number.
    const all = [...row.matchAll(new RegExp(QTY.source, "gi"))];
    const q = all[all.length - 1] ?? rows[i + 1]?.match(QTY) ?? null;
    const key = normName(row);
    if (seen.has(key)) return;
    seen.add(key);
    lines.push({
      description: row.replace(/\s+/g, " ").trim(),
      quantity: q ? Number(q[1].replace(",", ".")) : null,
      unit: q ? unitOf(q[2]) : null,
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
