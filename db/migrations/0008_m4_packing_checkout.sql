-- M4 Packing: split a run into two steps — checkout (bulk taken out) and
-- return (leftover weighed back in, pack size + bags recorded). Everything
-- about the output is unknown, and so nullable, until the return happens.

alter table packing_runs
  add column if not exists status text not null default 'completed'
    check (status in ('checked_out', 'completed'));
alter table packing_runs add column if not exists returned_at timestamptz;

alter table packing_runs alter column sku drop not null;
alter table packing_runs alter column pack_size_g drop not null;
alter table packing_runs alter column bags_filled drop not null;
alter table packing_runs alter column consumed_kg drop not null;
alter table packing_runs alter column packed_kg drop not null;
alter table packing_runs alter column leftover_kg drop not null;
alter table packing_runs alter column loss_kg drop not null;
alter table packing_runs alter column loss_pct drop not null;

create index if not exists packing_runs_status_idx on packing_runs (status);
