-- M5 Hampers & QC migration.
-- Owned by M5. Hamper batches (N identical hampers) built from box presets (M2),
-- drawing packed bags from the shared packed_stock ledger (M0/M4) with soft carton
-- FIFO. QC reviews each batch. Depends on M4 (packed stock).

create sequence if not exists hamper_seq start 1;

create table if not exists hampers (
  id bigint generated always as identity primary key,
  hamper_code text unique not null,
  seq integer not null,
  box_name text not null,
  box_preset_id text,
  quantity integer not null check (quantity > 0),
  items_per_hamper integer not null,
  over_limit boolean not null default false,
  over_limit_reason text,
  status text not null default 'submitted'
    check (status in ('submitted', 'approved', 'rejected')),
  client_ref text,
  packed_by text,
  created_at timestamptz not null default now()
);
create index if not exists hampers_status_idx on hampers (status);

-- Contents of each identical hamper: packed-SKU items, plus add-ons (Diya, card,
-- logo) which do not draw packed stock.
create table if not exists hamper_items (
  id bigint generated always as identity primary key,
  hamper_code text not null references hampers (hamper_code),
  sku text,
  label text,
  qty_per_hamper integer not null check (qty_per_hamper > 0),
  is_addon boolean not null default false
);
create index if not exists hamper_items_code_idx on hamper_items (hamper_code);

create table if not exists qc_reviews (
  id bigint generated always as identity primary key,
  hamper_code text not null references hampers (hamper_code),
  decision text not null check (decision in ('approved', 'rejected')),
  sample_size integer,
  contents_match boolean,
  photo_url text,
  reject_scope text,
  rejected_units integer,
  note text,
  reviewed_by text,
  created_at timestamptz not null default now()
);
create index if not exists qc_reviews_code_idx on qc_reviews (hamper_code);
