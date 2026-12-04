// Pack-size presets for the Packing return step, sourced from the QC Tool's
// "Launched products" sheet (spreadsheet 1gM7buxr4kMcllQYTe3dZEixCFf4IMIBuzIr46yXG4vY,
// columns "Small packet" / "Large packet") — the same sheet the label QC tool
// reads for net-weight claims, so a pack size here matches what's printed on
// the label. A manual snapshot, not a live fetch: refresh it if the sheet's
// launched-products weights change.
//
// Matching is NOT lib/textMatch.ts's isMatch: this sheet has many near-twin
// names ("Ragi chips Desi Masala" / "Peri Peri Ragi Chips" / "Ragi chips
// Chatpata crunch" all share "ragi chips"), and isMatch takes the first
// word-overlap hit in list order — fine for a soft existence check, wrong
// here since the preset value itself would be wrong. So: try an exact
// (case/punctuation-insensitive) name match first; only fall back to the
// best-scoring fuzzy match, and only when it's not ambiguous with the
// runner-up — otherwise show no preset rather than a guessed one.

export interface PackSizeProduct {
  name: string;
  presetsG: number[];
}

export const PACK_SIZE_PRESETS: PackSizeProduct[] = [
  { name: "Chatpata Millet Fingers", presetsG: [40, 120] },
  { name: "Garlic Bread Chickpea Popped Chips", presetsG: [32, 63] },
  { name: "Thai Chilli Quinoa Popped Chips", presetsG: [32, 105] },
  { name: "Dahi papdi quinoa puffs", presetsG: [38, 105] },
  { name: "Sriracha quinoa puffs", presetsG: [38, 105] },
  { name: "Tangy Tomato chickpea puff", presetsG: [38, 105] },
  { name: "Peri Peri Ragi Chips", presetsG: [57, 180] },
  { name: "Ragi chips Desi Masala", presetsG: [57, 180] },
  { name: "Nacho Cheese Jowar Puffs", presetsG: [35, 105] },
  { name: "Banana Chips", presetsG: [72] },
  { name: "Flaming Hot Cheese Quinoa Puff", presetsG: [38, 105] },
  { name: "Ragi chips Chatpata crunch", presetsG: [57, 180] },
  { name: "Multigrain chips Cheese and Herb", presetsG: [43, 125] },
  { name: "Multigrain chips Sour Cream and Onion", presetsG: [43, 125] },
  { name: "Cheesy Jalapeno Quinoa Puffs", presetsG: [35, 100] },
  { name: "Truffle chickpea popped chips", presetsG: [32, 63] },
  { name: "Lime & Sriracha Chickpea Puffs", presetsG: [38, 105] },
  { name: "Herb & Cheese Chickpea Puffs", presetsG: [35, 100] },
  { name: "Roasted moong Jor", presetsG: [85, 250] },
  { name: "Cheese Dosa Khakhra", presetsG: [50, 100] },
  { name: "Butterscotch Dip with biscuit sticks", presetsG: [34] },
  { name: "Spicy Mayo Dip & Jalapeno Ragi Chips", presetsG: [60] },
  { name: "Cheesy Jalapeno Dip & Peri peri chips", presetsG: [60] },
  { name: "Chocolatey Dip with Sticks", presetsG: [34] },
  { name: "Pista Dip with Sticks", presetsG: [44] },
  { name: "Cheddar Cheese Makhana", presetsG: [30, 70] },
  { name: "Pudina Makhana", presetsG: [30, 70] },
  { name: "Bombay Chaat Makhana", presetsG: [30, 70] },
  { name: "Truffle Peanuts", presetsG: [60, 135] },
  { name: "Korean bbq Peanuts", presetsG: [60, 135] },
  { name: "Himalayan Pink Salt Peanuts", presetsG: [60, 135] },
  { name: "Mini Baked Samosa", presetsG: [55, 155] },
  { name: "Ragi sticks Spicy garlic", presetsG: [43, 115] },
  { name: "Ragi sticks Achari Masala", presetsG: [43, 115] },
  { name: "Tomato Dosa Khakra", presetsG: [50, 100] },
  { name: "Korean BBQ Chickpea Popped chips", presetsG: [32, 63] },
  { name: "Hot Chocolate Mix", presetsG: [120] },
  { name: "Coin Khakra Thai Chilli without protein", presetsG: [50] },
  { name: "Korean BBQ Jowar Puff", presetsG: [35, 105] },
  { name: "Almond Cookies", presetsG: [70, 200] },
  { name: "Coffee Cookies", presetsG: [70, 200] },
  { name: "Dark Chocolate & Beetroot Cookies", presetsG: [70, 200] },
  { name: "Ginger Snap Cookies", presetsG: [70, 200] },
  { name: "Roasted Makki Chips", presetsG: [75, 225] },
  { name: "Classic Dark", presetsG: [60] },
  { name: "Roasted Almond Chocolate", presetsG: [60] },
  { name: "Caramel Chocolate", presetsG: [60] },
  { name: "Rice Crispies Chocolate", presetsG: [60] },
  { name: "Centre Filled Cookies", presetsG: [80] },
  { name: "Salted Almonds", presetsG: [50, 145] },
  { name: "Biscuit sticks with hazelnut dip", presetsG: [44] },
  { name: "Salted Caramel Dip with sticks", presetsG: [34] },
  { name: "Baked Pizza Sticks with Cheesy Jalapeno Dip", presetsG: [50, 150] },
  { name: "Himalayan Pink Salt and Pepper Popped Chips", presetsG: [30, 105] },
  { name: "Vanilla Creme Dip with Sticks", presetsG: [34] },
  { name: "Jalapeno Ragi Chips", presetsG: [57, 180] },
  { name: "Chatpata Crispy Sweet Corn", presetsG: [58, 165] },
  { name: "Vanilla & Seeds Chikki", presetsG: [75, 100, 200] },
  { name: "Peanut Chikki", presetsG: [75, 200] },
  { name: "Coconut Chikki", presetsG: [75, 200] },
  { name: "Baked Mathri", presetsG: [68, 195] },
];

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function wordSet(s: string): Set<string> {
  return new Set(normalize(s).split(" ").filter((w) => w.length >= 3));
}

const MIN_SCORE = 0.6;

/** Preset pack sizes (g) for a flavour name. An exact (case/punctuation-
 *  insensitive) match wins outright; otherwise the best word-overlap match,
 *  but only if it's clearly better than the runner-up — a near-tie between
 *  two different flavours means guessing wrong, so return nothing instead. */
export function presetsFor(flavourName: string): number[] {
  const name = flavourName?.trim();
  if (!name) return [];

  const normName = normalize(name);
  const exact = PACK_SIZE_PRESETS.find((p) => normalize(p.name) === normName);
  if (exact) return exact.presetsG;

  const need = wordSet(name);
  if (need.size === 0) return [];
  let best: { product: PackSizeProduct; score: number } | null = null;
  let runnerUpScore = 0;
  for (const p of PACK_SIZE_PRESETS) {
    const have = wordSet(p.name);
    if (have.size === 0) continue;
    let hit = 0;
    for (const w of need) if (have.has(w)) hit++;
    if (hit === 0) continue;
    const score = hit / Math.max(need.size, have.size);
    if (!best || score > best.score) {
      runnerUpScore = best?.score ?? 0;
      best = { product: p, score };
    } else if (score > runnerUpScore) {
      runnerUpScore = score;
    }
  }
  if (!best || best.score < MIN_SCORE || runnerUpScore >= best.score) return [];
  return best.product.presetsG;
}
