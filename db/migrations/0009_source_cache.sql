-- Mirror the other read-only upstreams into our own DB, the same way 0007 did for
-- vendors — so a page never blocks on another Vercel deployment on the hot path.
--
-- The B2B Ratecard app (catalog + box/add-on presets) and the PO Card Generator
-- (saved purchase orders) were read live over HTTP on every Inward / Hampers /
-- Master render. Even cached, the first load and every cache expiry paid a blocking
-- round trip to an app that itself cold-starts. We now keep a local JSON snapshot
-- here and read it in one fast query; lib/ratecard.ts and lib/poCards.ts refresh it
-- in the background when it goes stale and on an admin's manual resync. The upstreams
-- stay the source of truth — this table is a cache and is always safe to truncate.

-- One JSON snapshot per mirrored source (payload shape is owned by the reader).
create table if not exists source_cache (
  source text primary key,
  payload jsonb not null,
  synced_at timestamptz not null default now()
);

-- sync_state (from 0007) already tracks last-sync bookkeeping for any source, so it
-- is reused here for "ratecard" and "pocards" — no new table needed for that.
