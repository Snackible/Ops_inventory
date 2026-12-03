// Fuzzy word-overlap matching between a flavour name (our catalog, e.g. "Jalapeno
// Ragi Chips", sometimes with a parenthetical note like "Biscuit Sticks (for all
// Sweet Dipsters)") and free-text product descriptions from elsewhere (the vendor
// sheet's "Product name" column, or a PO line item, e.g. "Ragi Jalapeno Chips
// 500 Grm" or just "Biscuit Sticks"). Those come from different systems with
// different conventions (pack sizes, abbreviations, how verbose the name is), so
// exact matching would miss most real matches. Pure, no I/O — used to rank/
// suggest, never to hard-filter, since a false negative here would silently
// block a real vendor or PO.

const STOPWORDS = new Set([
  "and", "with", "for", "the", "of", "a", "an", "in", "on", "all", "pack",
  "packs", "box", "jar", "pouch", "bag", "bags", "nos", "no", "pc", "pcs",
  "piece", "pieces", "unit", "units", "kg", "kgs", "gm", "gms", "g", "grm",
  "grms", "gram", "grams", "ml", "ltr", "ltrs", "l", "set",
]);

/** Lowercase words, dropping units/sizes ("500gm", "(75gm)") and stopwords. */
function words(text: string): Set<string> {
  const out = new Set<string>();
  const cleaned = text
    .toLowerCase()
    .replace(/[()[\]]/g, " ")
    .replace(/\d+(\.\d+)?\s*(kgs?|gms?|grms?|grams?|ml|ltrs?|l)\b/g, " ")
    .replace(/[^a-z\s]/g, " ");
  for (const w of cleaned.split(/\s+/)) {
    if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

// A flavour name is often more descriptive than a vendor/PO line (or the other
// way around), so neither pure recall (against the flavour name) nor pure
// precision (against the candidate) alone is reliable — one side being wordier
// shouldn't by itself sink a real match. A match needs a real, specific overlap
// (not just one generic shared word) AND a good fraction of one side's words.
const RECALL_THRESHOLD = 0.6; // most of the flavour name shows up in the candidate
const PRECISION_THRESHOLD = 0.8; // most of the candidate shows up in the flavour name
const MIN_SHARED_WORDS = 2;

/** Does `candidate` (a vendor product line or PO line) look like `flavourName`? */
export function isMatch(flavourName: string, candidate: string): boolean {
  const need = words(flavourName);
  const have = words(candidate);
  if (need.size === 0 || have.size === 0) return false;
  let hit = 0;
  for (const w of need) if (have.has(w)) hit++;
  if (hit === 0) return false;
  if (hit < MIN_SHARED_WORDS && (need.size > 1 || have.size > 1)) return false;
  return hit / need.size >= RECALL_THRESHOLD || hit / have.size >= PRECISION_THRESHOLD;
}

/** True if any candidate (vendor's product lines, a PO's line items) matches. */
export function anyMatch(flavourName: string, candidates: string[]): boolean {
  return candidates.some((c) => isMatch(flavourName, c));
}
