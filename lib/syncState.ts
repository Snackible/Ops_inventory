import { getDb } from "./db";

// Last-sync bookkeeping for the mirrored sources (see db/migrations/0007). Keeps
// reads instant by letting lib/vendors.ts (and future mirrors) decide when the
// local copy is stale without touching the upstream, and feeds the "last synced"
// line the admin sees.

export interface SyncState {
  source: string;
  syncedAt: string | null;
  ok: boolean;
  detail: string | null;
  rowCount: number | null;
}

interface Row {
  source: string;
  synced_at: string | null;
  ok: boolean;
  detail: string | null;
  row_count: number | null;
}

export async function getSyncState(source: string): Promise<SyncState | null> {
  const sql = getDb();
  const rows = (await sql`
    select source, synced_at, ok, detail, row_count
    from sync_state where source = ${source}
  `) as Row[];
  const r = rows[0];
  if (!r) return null;
  return {
    source: r.source,
    syncedAt: r.synced_at,
    ok: r.ok,
    detail: r.detail,
    rowCount: r.row_count,
  };
}

/** True when there is no successful sync on record, or the last one is older than ttlMs. */
export function isStale(state: SyncState | null, ttlMs: number): boolean {
  if (!state?.syncedAt) return true;
  return Date.now() - new Date(state.syncedAt).getTime() > ttlMs;
}

export async function recordSyncOk(source: string, rowCount: number): Promise<void> {
  const sql = getDb();
  await sql`
    insert into sync_state (source, synced_at, ok, detail, row_count, updated_at)
    values (${source}, now(), true, null, ${rowCount}, now())
    on conflict (source) do update set
      synced_at = now(), ok = true, detail = null, row_count = ${rowCount}, updated_at = now()
  `;
}

/** Records a failure without moving synced_at, so the mirror stays "stale" and retries. */
export async function recordSyncError(source: string, detail: string): Promise<void> {
  const sql = getDb();
  const msg = detail.slice(0, 500);
  await sql`
    insert into sync_state (source, synced_at, ok, detail, updated_at)
    values (${source}, null, false, ${msg}, now())
    on conflict (source) do update set
      ok = false, detail = ${msg}, updated_at = now()
  `;
}
