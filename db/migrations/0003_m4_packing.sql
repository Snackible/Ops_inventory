-- M4 Packing migration.
-- Owned by M4. Packing runs draw raw kg from accepted batches (M3) and produce
-- packed bags written to the shared packed_stock ledger (M0 contract). Depends on
-- M3 (batches). packed_stock itself is NOT created here — it belongs to M0.

create table if not exists packing_runs (
  id bigint generated always as identity primary key,
  run_code text unique not null,
  run_no integer not null,
  primary_batch_code text not null references batches (batch_code),
  flavour_code text not null,
  sku text not null,
  pack_size_g numeric(10, 2) not null check (pack_size_g > 0),
  bags_filled integer not null check (bags_filled > 0),
  consumed_kg numeric(10, 3) not null,
  packed_kg numeric(10, 3) not null,
  leftover_kg numeric(10, 3) not null default 0,
  loss_kg numeric(10, 3) not null,
  loss_pct numeric(6, 3) not null,
  loss_flagged boolean not null default false,
  fifo_skipped boolean not null default false,
  fifo_reason text,
  packed_by text,
  created_at timestamptz not null default now()
);
create index if not exists packing_runs_batch_idx on packing_runs (primary_batch_code);
create index if not exists packing_runs_sku_idx on packing_runs (sku);

-- One row per source batch a run drew from. Single-part runs have one (the
-- primary); two-part runs (dip + chips/sticks) have two, with the dip as primary
-- so its batch code forms the run code (PLAN.md Appendix A decision).
create table if not exists packing_run_sources (
  id bigint generated always as identity primary key,
  run_code text not null references packing_runs (run_code),
  batch_code text not null references batches (batch_code),
  role text not null,
  input_kg numeric(10, 3) not null,
  leftover_kg numeric(10, 3) not null default 0,
  consumed_kg numeric(10, 3) not null
);
create index if not exists packing_run_sources_run_idx on packing_run_sources (run_code);
create index if not exists packing_run_sources_batch_idx on packing_run_sources (batch_code);
