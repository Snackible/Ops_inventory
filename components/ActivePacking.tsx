import { Cube } from "@phosphor-icons/react/ssr";

// Read-only "what's on the floor right now" view for admin: every run that's
// been checked out but not yet returned, with how much bulk is out and who has
// it. Operators act on these from "Awaiting return"; this is the oversight copy.

export interface ActivePackingRow {
  run_code: string;
  flavour_code: string;
  flavour_name: string;
  bulk_out_kg: number;
  packed_by: string | null;
  checked_out_at: string;
  fifo_skipped: boolean;
  batch_codes: string[];
}

function sinceLabel(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

export default function ActivePacking({ rows }: { rows: ActivePackingRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">Nothing on the floor right now.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.run_code} className="card flex items-center gap-2.5 px-3 py-2 text-sm">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--c-violet-soft)] text-[var(--c-violet)]">
            <Cube size={14} weight="duotone" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.run_code}</span>
            <span className="ml-2 text-[var(--text-secondary)]">
              {r.flavour_name || r.flavour_code}
            </span>
            <span className="ml-2 text-xs text-[var(--text-muted)]">
              {r.batch_codes.join(", ")}
            </span>
          </span>
          <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-secondary)]">{r.bulk_out_kg} kg out</span>
            {r.packed_by && <span>· {r.packed_by}</span>}
            <span>· {sinceLabel(r.checked_out_at)}</span>
            {r.fifo_skipped && (
              <span className="rounded-full bg-[var(--warn-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn)]">
                FIFO
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
