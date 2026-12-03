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
  vendorNo: string;
  vendorName: string;
  /** True when this PO belongs to the vendor being registered (if one's picked). */
  vendorMatches: boolean;
  /** True when a line item on this PO looks like the flavour being registered. */
  matches: boolean;
}

/** The digits of a vendor code with leading zeros stripped ("SUP-05" / "5" -> "5"),
 *  so a PO saved with just the bare number still matches its SUP-xx vendor. */
export function vendorDigits(code: string): string {
  return code.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

function sameVendor(a: string, b: string): boolean {
  if (a === b) return true;
  const da = vendorDigits(a);
  const db = vendorDigits(b);
  return da !== "" && da === db;
}

/**
 * Every saved PO, searchable regardless of what's picked so far (picking a PO
 * is itself a way to fill in the vendor and flavour, not just a field that's
 * restricted by them) — but ranked so the one you're likely after comes first:
 * this vendor's POs before others, flavour-matching ones before that, then
 * newest first.
 */
export function poCardOptions(cards: POCard[], vendorCode?: string, flavourName?: string): POCardOption[] {
  return cards
    .map((c) => ({
      id: c.id,
      poNumber: c.poNumber,
      poDate: c.poDate,
      vendorNo: c.vendorNo,
      vendorName: c.vendorName,
      vendorMatches: vendorCode ? sameVendor(c.vendorNo, vendorCode) : false,
      matches: flavourName ? anyMatch(flavourName, c.products) : false,
    }))
    .sort((a, b) => {
      if (a.vendorMatches !== b.vendorMatches) return a.vendorMatches ? -1 : 1;
      if (a.matches !== b.matches) return a.matches ? -1 : 1;
      return b.poDate.localeCompare(a.poDate);
    });
}
