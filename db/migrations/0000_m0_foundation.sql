-- M0 Foundation migration.
-- Owned by M0. Other modules add their own db/migrations/NNNN_mX_*.sql files.
-- Never edit this file to add another module's tables.

-- Event log: append-only. Modules emit here; M7 turns events into notifications,
-- M8 reads them for history. (lib/events.ts)
create table if not exists events (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  type text not null,
  module text not null,
  actor text,
  entity_type text,
  entity_id text,
  payload jsonb
);
create index if not exists events_type_idx on events (type);
create index if not exists events_entity_idx on events (entity_type, entity_id);
create index if not exists events_ts_idx on events (ts);

-- Audit log: who changed what, with before/after. The permanent trail admin uses
-- for complaints and history. (lib/audit.ts)
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  actor text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb
);
create index if not exists audit_entity_idx on audit_log (entity_type, entity_id);
create index if not exists audit_ts_idx on audit_log (ts);

-- Shared packed-stock ledger: the A<->B contract (lib/packedStock.ts). Append-only.
-- M4 fills the write side when packing lands; M5/M6 read via the lib functions now.
create table if not exists packed_stock (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  sku text not null,
  run_code text not null,
  qty integer not null,
  reason text,
  actor text
);
create index if not exists packed_stock_sku_idx on packed_stock (sku);
create index if not exists packed_stock_run_idx on packed_stock (run_code);
