-- Mirror the vendor master into our own DB.
--
-- Until now vendors were read live from the Google Sheet ("Snackible Master Vendor
-- 2025") on every page that needed them — a Google OAuth + Sheets API round trip
-- per request, which wastes requests and stalls the whole render when the network
-- to Google is slow. We now keep a local mirror here and read it in one fast query;
-- lib/vendors.ts refreshes it in the background when it goes stale and on an admin's
-- manual resync. The sheet stays the source of truth — this table is a cache and is
-- always safe to truncate and re-sync.

create table if not exists vendors (
  code text primary key,
  name text not null,
  category text,
  poc text,
  contact text,
  email text,
  gst_no text,
  products jsonb not null default '[]'::jsonb,
  synced_at timestamptz not null default now()
);

-- Last-sync bookkeeping for any mirrored source (vendors today; ratecard / PO cards
-- can reuse this). Drives the "stale?" check and the "last synced" line in the UI.
create table if not exists sync_state (
  source text primary key,
  synced_at timestamptz,
  ok boolean not null default true,
  detail text,
  row_count integer,
  updated_at timestamptz not null default now()
);
