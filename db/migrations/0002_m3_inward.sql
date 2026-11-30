-- M3 Inward migration.
-- Owned by M3. Registers bulk lots with a global batch number, and a raw-stock
-- ledger (kg) that M4 Packing draws down. Depends on M2 (flavour_codes).

-- One global counter for the 5-digit batch number. Runs across all batches and
-- never resets (PLAN.md Appendix A), so a Postgres sequence is exactly right.
create sequence if not exists batch_seq start 1;

create table if not exists batches (
  id bigint generated always as identity primary key,
  batch_code text unique not null,
  seq integer not null,
  flavour_code text not null references flavour_codes (code),
  product_name text not null,
  vendor_code text not null,
  quantity_kg numeric(10, 2) not null check (quantity_kg > 0),
  mfg_date date,
  arrival_date date not null,
  best_before date,
  po_ref text,
  label_photo_url text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'held', 'rejected')),
  registered_by text,
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
create index if not exists batches_status_idx on batches (status);
create index if not exists batches_flavour_idx on batches (flavour_code);
create index if not exists batches_arrival_idx on batches (arrival_date);

-- Raw-material stock ledger, append-only. +kg when a batch is accepted; M4 writes
-- -kg as it consumes bulk into packing runs. Current raw stock = sum per batch.
create table if not exists batch_stock (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  batch_code text not null references batches (batch_code),
  qty_kg numeric(10, 2) not null,
  reason text,
  actor text
);
create index if not exists batch_stock_code_idx on batch_stock (batch_code);
