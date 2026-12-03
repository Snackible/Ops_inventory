import { anyMatch } from "./textMatch";

// Pure types + matching for PO Card data — split out from lib/poCards.ts (which
// reads POCARD_BASE_URL and fetches) so the client-side Inward form can import
// just this, not a server module.

export interface POCard {
  id: string;
  poNumber: string;
  poDate: string;
  vendorNo: string;
  vendorName: string;
  /** Line-item descriptions on the PO, for matching against a flavour name. */
  products: string[];
}

export interface POCardOption {
  id: string;
  poNumber: string;
  poDate: string;
  /** True when a line item on this PO looks like the flavour being registered. */
  matches: boolean;
}

/** The digits of a vendor code with leading zeros stripped ("SUP-05" / "5" -> "5"),
 *  so a PO saved with just the bare number still matches its SUP-xx vendor. */
function vendorDigits(code: string): string {
  return code.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

/**
 * POs from this vendor, newest first, with the ones whose line items match the
 * flavour name flagged — never filtered out, since the match is a heuristic and
 * a PO can also cover a product the sheet names differently.
 */
export function poCardsForVendor(cards: POCard[], vendorCode: string, flavourName?: string): POCardOption[] {
  const digits = vendorDigits(vendorCode);
  return cards
    .filter((c) => c.vendorNo === vendorCode || (digits && vendorDigits(c.vendorNo) === digits))
    .map((c) => ({
      id: c.id,
      poNumber: c.poNumber,
      poDate: c.poDate,
      matches: flavourName ? anyMatch(flavourName, c.products) : false,
    }))
    .sort((a, b) => {
      if (a.matches !== b.matches) return a.matches ? -1 : 1;
      return b.poDate.localeCompare(a.poDate);
    });
}
