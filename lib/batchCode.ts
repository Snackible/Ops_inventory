// Batch code: flavour letters + vendor number + a global 5-digit running number,
// e.g. PR07-00042 (PR = Peri Peri Ragi Chips, 07 from SUP-07, 00042 = batch #42).
// The number is global across all batches and never resets (PLAN.md Appendix A).

/** Two-digit vendor number from a SUP-xx code. SUP-100+ keeps its extra digit (an
 *  open question in PLAN.md 2a; 42 of 99 slots used, so not urgent). */
export function vendorNumber(vendorCode: string): string {
  const digits = vendorCode.replace(/\D/g, "");
  if (!digits) throw new Error(`Vendor code has no number: ${vendorCode}`);
  return digits.padStart(2, "0");
}

export function buildBatchCode(flavourCode: string, vendorCode: string, seq: number): string {
  const f = flavourCode.toUpperCase();
  if (!/^[A-Z]{2}$/.test(f)) throw new Error(`Flavour code must be two letters: ${flavourCode}`);
  if (!Number.isInteger(seq) || seq < 1) throw new Error(`Bad batch sequence: ${seq}`);
  return `${f}${vendorNumber(vendorCode)}-${String(seq).padStart(5, "0")}`;
}
