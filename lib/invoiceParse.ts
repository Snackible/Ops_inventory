import { anyMatch } from "./textMatch";

// Turns the text read off an invoice / delivery-challan photo into the fields
// Inward needs. Pure (no I/O): the OCR runs in the browser (lib/ocr), this just
// interprets its lines. Printed layouts vary a lot, so every field is a
// best guess the team checks — anything not found is left null, never invented.

export interface ScannedLine {
  description: string;
  quantity: number | null;
  unit: "kg" | "g" | "pcs" | null;
  /** Pack weight in grams read from the description ("Ragi Peri Peri Chips 57g" -> 57), so a packet count can be turned into kg. */
  packG?: number | null;
}

/** Weight of one pack in grams, from a description like "Jawar Cheese Chips 55g" or "Namkeen 1 Kg". */
export function packGrams(description: string): number | null {
  const m = description.match(/(?<![\d.])(\d+(?:\.\d+)?)\s*(kgs?|kilograms?|gms?|grms?|grams?|g)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  const g = /^k/i.test(m[2]) ? n * 1000 : n;
  return g > 0 && g <= 25000 ? g : null;
}

export interface ScannedInvoice {
  vendorName: string | null;
  /** When the vendor isn't in the list: the company name printed on the header, to offer as a new vendor. */
  vendorGuess: string | null;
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
const QTY = /(?<![\d.,(])(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(kgs?|kilograms?|gms?|grms?|grams?|g|pcs?|pkts?|packets?|nos|units?|pieces?|boxes|box|bags?)\b/i;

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

// Words that mean the same thing under different spellings (invoices are typed
// by hand, and OCR adds its own slips). Plurals are folded by dropping a final s.
const ALIASES: Record<string, string> = { jawar: "jowar", jwar: "jowar", juwar: "jowar", nachos: "nacho", peri: "piri" };
const STOP = new Set(["and", "with", "for", "the", "all", "pack", "packs", "box", "nos", "pcs", "pkt", "set"]);

const wordSet = (t: string) => {
  const out = new Set<string>();
  const cleaned = t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Jalapeño -> Jalapeno
    .toLowerCase()
    .replace(/\d+(\.\d+)?\s*(kgs?|gms?|grms?|grams?|g|ml)\b/g, " ")
    .replace(/[^a-z\s]/g, " ");
  for (let w of cleaned.split(/\s+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    w = ALIASES[w] ?? w;
    if (w.length > 3 && w.endsWith("s")) w = w.slice(0, -1);
    out.add(ALIASES[w] ?? w);
  }
  return out;
};

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Same word allowing a slip or a spelling variant (Bhakharwadi / Bhakarwadi). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5) return false;
  return editDistance(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1);
}

/** The flavour a goods line most likely means: needs at least two words in common,
 *  covering most of the flavour's name or most of the line; of those, the closest. */
export function bestFlavour<T extends { name: string }>(description: string, flavours: T[]): T | undefined {
  const d = wordSet(description);
  let best: T | undefined;
  let bestScore = 0;
  for (const f of flavours) {
    const fw = wordSet(f.name.replace(/\(.*?\)/g, " "));
    if (fw.size === 0 || d.size === 0) continue;
    let shared = 0;
    fw.forEach((w) => {
      for (const x of d) {
        if (sameWord(w, x)) {
          shared++;
          break;
        }
      }
    });
    if (shared < 2) continue;
    const recall = shared / fw.size;
    const precision = shared / d.size;
    if (recall < 0.6 && precision < 0.8) continue;
    const score = recall + precision;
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

  // Not in the list: the first company-looking name in the header that isn't us.
  let vendorGuess: string | null = null;
  if (!vendor) {
    const COMPANY =
      /^(?:[A-Za-z][\w&.'\u2019-]*\s+){0,5}?(?:traders|enterprises?|industries|foods?|snacks?|bakery|foods?\s+products|limited|ltd\.?|pvt\.?(?:\s+ltd\.?)?|private\s+limited|company|co\.?|agency|agencies|mills|stores?|distributors?|suppliers?)\b\.?/i;
    for (const row of rows.slice(0, 15)) {
      if (/lightsaber|light\s*saber|snackible|buyer|consignee|bill to|ship to|gstin|fssai|tax invoice|e-?mail|@/i.test(row)) continue;
      const m = row.trim().match(COMPANY);
      if (m && m[0].replace(/[^A-Za-z]/g, "").length >= 6) {
        vendorGuess = m[0].replace(/\s+/g, " ").trim();
        break;
      }
    }
  }

  // The number must contain a digit (so "Tax Invoice" isn't mistaken for it) and
  // stay on the same row as its label.
  // A printed invoice number has a digit; the label ("Invoice No.") often sits on
  // one row with the number on the next, so look on both.
  // Structured numbers ("SSPL/00718/26-27", "1283/26-27") beat bare digit runs
  // ("207" from an address), so look for them first across both candidate rows.
  const NUM_STRUCT = /\b(?:[A-Z]{1,6}[/\-])?[A-Z0-9]*\d[A-Z0-9]*(?:[/\-][A-Z0-9]+)+\b/i;
  const NUM_PLAIN = /\b[A-Z]{0,4}\d{3,}[A-Z0-9]*\b/i;
  const notDate = (m: RegExpMatchArray | null) => (m && !/^\d{1,2}[-/.](?:\d{1,2}|[A-Za-z]{3})[-/.]\d{2,4}$/.test(m[0]) ? m[0] : null);
  let invoiceNo: string | null = null;
  const labelAt = rows.findIndex((r) => /\b(?:invoice|challan|bill)\s*(?:no|number|#)/i.test(r) || /\binv(?:oice)?\s*[:#]/i.test(r));
  if (labelAt >= 0) {
    const after = rows[labelAt].replace(/^.*?(?:invoice|challan|bill)\s*(?:no|number|#)?\.?\s*[:#]?/i, "");
    const cands = [after, rows[labelAt + 1] ?? ""];
    invoiceNo =
      cands.map((c) => notDate(c.match(NUM_STRUCT))).find(Boolean) ??
      cands.map((c) => notDate(c.match(NUM_PLAIN))).find(Boolean) ??
      null;
  }
  const poRef =
    text.match(/\bPO[/\-][A-Z0-9][A-Z0-9/\-]*/i)?.[0] ??
    text.match(/\b(?:p\.?\s?o\b\.?|purchase\s*order)\s*(?:no|number|ref)?\s*\.?\s*[:\-#]?\s*([A-Z0-9][A-Z0-9/\-]{3,})/i)?.[1] ??
    null;
  // Prefer a date on a row that mentions "date"; otherwise the first date anywhere.
  const invoiceDate =
    parseDate(rows.find((r) => /date/i.test(r) && parseDate(r)) ?? "") ?? parseDate(text);

  // Goods lines. A photographed table is often tilted, so one visual row can mix
  // the description of one line with the quantity of the next. So: find the
  // description rows (they name a known product, or carry a pack size like "55g"),
  // find the counted quantities ("2,600 Pkt") in reading order, and when there
  // are as many of each, pair them by order instead of trusting same-row.
  const known = [...flavours.map((f) => f.name), ...(vendor?.products ?? [])];
  const PACK = /\b\d+(?:\.\d+)?\s*(?:kgs?|gms?|grms?|grams?|g|ml|ltrs?)\b/i;
  const NOISE = /gstin|fssai|survey|contact|e-?mail|district|state name|road|buyer|account|a\/c|ifsc|bank/i;
  const describe = (row: string) => {
    // The product name sits next to the HSN column — usually left of it, but some
    // layouts put the serial number and HSN first and the name after.
    const parts = row.split(/\b\d{8}\b/);
    const text = /[A-Za-z]{3}/.test(parts[0]) ? parts[0] : (parts[1] ?? parts[0]);
    return text
      .replace(/^[^A-Za-z]*(?:[A-Za-z]\s+)?(?=[A-Za-z]{3})/, "") // serial no. ("1 ", "T ")
      .replace(/\s+[\d,]+\.\d{2,}\b.*$/, "") // trailing figures ("2,23,114.00")
      .replace(/\b(\w+)(\s+\1\b)+/gi, "$1") // "Jawar Jawar" from a merged row
      .replace(/\s+/g, " ")
      .trim();
  };

  const cands: { row: number; description: string }[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const isKnown =
      anyMatch(row, known) || flavours.some((f) => anyMatch(f.name, [row])) || Boolean(bestFlavour(describe(row), flavours));
    const looksLikeGoods = PACK.test(row) && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(describe(row)) && !NOISE.test(row);
    if (/\btotal\b/i.test(row)) return;
    if (!isKnown && !looksLikeGoods) return;
    const description = describe(row);
    if (!description) return;
    const key = normName(description);
    if (seen.has(key)) return;
    seen.add(key);
    cands.push({ row: i, description });
  });

  // Quantities in reading order: the first counted or weighed figure on each row
  // that isn't a totals row. A count is a whole number ("2,600 Pkt"); a weight may
  // have decimals ("50.00 Kgs"). A bare grams figure is a pack size, so it is skipped.
  const qtys: { quantity: number; unit: "kg" | "pcs" }[] = [];
  rows.forEach((row) => {
    if (/\btotal\b/i.test(row)) return;
    for (const m of row.matchAll(new RegExp(QTY.source, "gi"))) {
      const unit = unitOf(m[2]);
      if (unit === "g") continue;
      if (unit === "pcs" && /[.]/.test(m[1])) continue; // a rate like "12.55 Pkt"
      qtys.push({ quantity: toNumber(m[1]), unit });
      break;
    }
  });
  const kgFigure = (row: string) =>
    /\bkgs?\b/i.test(row) ? row.match(/(?<![\d.,])(\d{1,6}\.\d{3})(?![\d.])/)?.[1] : undefined;
  const pairByOrder = cands.length > 0 && cands.length === qtys.length;

  const rawLines: ScannedLine[] = cands.map((c, idx) => {
    if (pairByOrder) return { description: c.description, ...qtys[idx] };
    const next = rows[c.row + 1];
    const q = pickQty(rows[c.row], next && !/\btotal\b/i.test(next) ? next : undefined);
    if (!q) {
      const kg = kgFigure(rows[c.row]);
      if (kg) return { description: c.description, quantity: Number(kg), unit: "kg" as const };
    }
    return { description: c.description, quantity: q ? q.quantity : null, unit: q ? q.unit : null };
  });

  const lines: ScannedLine[] = rawLines.map((l) => ({ ...l, packG: packGrams(l.description) }));

  return {
    vendorName: vendor?.name ?? null,
    vendorGuess,
    invoiceNo,
    poRef,
    invoiceDate,
    lines,
  };
}
