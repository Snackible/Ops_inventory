import { getDb } from "./db";

// A single JSON snapshot per mirrored upstream (see db/migrations/0009). The reader
// owns the payload shape; this layer just stores and returns it. Paired with
// sync_state for the "stale?" check and the "last synced" line in the admin UI.

/** The stored snapshot for a source, or null when nothing has been mirrored yet. */
export async function readSourceCache<T>(source: string): Promise<T | null> {
  const sql = getDb();
  const rows = (await sql`
    select payload from source_cache where source = ${source}
  `) as { payload: T }[];
  return rows[0]?.payload ?? null;
}

/** Overwrite the snapshot for a source. The only writer is each reader's sync(). */
export async function writeSourceCache(source: string, payload: unknown): Promise<void> {
  const sql = getDb();
  await sql`
    insert into source_cache (source, payload, synced_at)
    values (${source}, ${JSON.stringify(payload)}::jsonb, now())
    on conflict (source) do update set payload = excluded.payload, synced_at = now()
  `;
}
