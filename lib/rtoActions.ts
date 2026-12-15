import type { RtoAction } from "./rto";

// Split out of lib/rto.ts: a plain display list with no DB/event dependency,
// so a client component (RtoCaseDetail) can use it without pulling in
// everything else rto.ts imports (which reaches lib/events.ts, server-only).
export const RTO_ACTIONS: { value: RtoAction; label: string }[] = [
  { value: "resold", label: "Resold" },
  { value: "repacked_sold", label: "Repacked-sold" },
  { value: "clearance", label: "Clearance" },
  { value: "staff_sale", label: "Staff sale" },
  { value: "donated", label: "Donated" },
  { value: "sampled", label: "Sampled" },
  { value: "disposed", label: "Disposed" },
  { value: "reused", label: "Reused (back to stock)" },
];
