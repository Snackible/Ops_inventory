-- M6 Dispatch migration.
-- Owned by M6. Admin logs dispatches of QC-approved hampers (M5) and loose
-- cartons (which come off packed_stock, M0/M4). Depends on M4 and M5.

create sequence if not exists dispatch_seq start 1;

create table if not exists dispatches (
  id bigint generated always as identity primary key,
  dispatch_code text unique not null,
  seq integer not null,
  customer_ref text,
  order_ref text,
  courier text,
  tracking_no text,
  invoice_no text,
  note text,
  dispatched_by text,
  created_at timestamptz not null default now()
);

-- One line per thing shipped: a hamper batch (ref = hamper_code) or loose cartons
-- (ref = sku, run_code = the run the bags came off).
create table if not exists dispatch_lines (
  id bigint generated always as identity primary key,
  dispatch_code text not null references dispatches (dispatch_code),
  kind text not null check (kind in ('hamper', 'carton')),
  ref text not null,
  qty integer not null check (qty > 0),
  run_code text
);
create index if not exists dispatch_lines_code_idx on dispatch_lines (dispatch_code);
create index if not exists dispatch_lines_ref_idx on dispatch_lines (ref);
