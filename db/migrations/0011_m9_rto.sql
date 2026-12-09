-- M9 RTO (Return to Origin): a shipment comes back — a vendor/distributor
-- truck return, or a dispatched order bouncing back — and operators log what's
-- in it, then QC and sales record what happened to the stock. Ported from the
-- standalone "ops-reject-returns-tracker" spreadsheet: a case per return, its
-- batch lines, a disposition log, and a packaging log. The case P&L (net loss,
-- recovery %, pending stock) is computed in lib/rto.ts, not spreadsheet formulas.

create sequence if not exists rto_case_seq start 1;

create table if not exists rto_cases (
  id bigint generated always as identity primary key,
  case_code text unique not null,
  seq integer not null,
  invoice_no text,
  vendor text,
  dispatch_date date,
  cancel_date date,
  arrival_date date not null,
  reason text,
  forward_freight numeric not null default 0,
  return_freight numeric not null default 0,
  vendor_recovery numeric not null default 0,
  owner text,
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  close_date date,
  accepted_by text,
  created_at timestamptz not null default now()
);
create index if not exists rto_cases_status_idx on rto_cases (status);
create index if not exists rto_cases_arrival_idx on rto_cases (arrival_date);

-- One row per case + batch returned. unit_cost is entered here (not looked up
-- from a product master) since cost can vary by vendor/batch and this app does
-- not mirror per-SKU cost data.
create table if not exists rto_batch_lines (
  id bigint generated always as identity primary key,
  case_code text not null references rto_cases (case_code),
  sku text not null,
  batch_no text not null,
  mfg_date date,
  expiry_date date,
  qty_shipped integer,
  qty_returned integer not null check (qty_returned >= 0),
  qty_damaged integer not null default 0,
  unit_cost numeric not null default 0,
  condition text not null check (condition in ('intact', 'outer_damaged', 'primary_damaged')),
  qc_decision text,
  qc_approver text,
  created_at timestamptz not null default now()
);
create index if not exists rto_batch_lines_case_idx on rto_batch_lines (case_code);

-- One row per movement of returned stock, only logged once it has happened.
create table if not exists rto_disposition_log (
  id bigint generated always as identity primary key,
  case_code text not null references rto_cases (case_code),
  batch_no text not null,
  log_date date not null default current_date,
  action text not null check (
    action in ('resold', 'repacked_sold', 'clearance', 'staff_sale', 'donated', 'sampled', 'disposed')
  ),
  channel text,
  qty integer not null check (qty > 0),
  cash_received numeric not null default 0,
  repacking_labour numeric not null default 0,
  new_material numeric not null default 0,
  other_cost numeric not null default 0,
  disposal_cost numeric not null default 0,
  logged_by text,
  created_at timestamptz not null default now()
);
create index if not exists rto_disposition_log_case_idx on rto_disposition_log (case_code);

create table if not exists rto_packaging_log (
  id bigint generated always as identity primary key,
  case_code text not null references rto_cases (case_code),
  item text not null,
  qty_returned integer not null default 0,
  qty_reused integer not null default 0,
  qty_scrapped integer not null default 0,
  unit_cost numeric not null default 0,
  part_of_resold_goods boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists rto_packaging_log_case_idx on rto_packaging_log (case_code);
