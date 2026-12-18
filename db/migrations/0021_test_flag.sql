-- Test data flag. While "Test mode" is on in the app header, every new lot,
-- packing run, hamper batch, dispatch and RTO case is stamped is_test = true.
-- Test rows are left out of the admin dashboard and can be purged in one go
-- later (scripts/purge-test.mjs).
alter table batches      add column if not exists is_test boolean not null default false;
alter table packing_runs add column if not exists is_test boolean not null default false;
alter table hampers      add column if not exists is_test boolean not null default false;
alter table dispatches   add column if not exists is_test boolean not null default false;
alter table rto_cases    add column if not exists is_test boolean not null default false;

create index if not exists batches_is_test_idx      on batches (is_test)      where is_test;
create index if not exists packing_runs_is_test_idx on packing_runs (is_test) where is_test;
create index if not exists hampers_is_test_idx      on hampers (is_test)      where is_test;
create index if not exists dispatches_is_test_idx   on dispatches (is_test)   where is_test;
create index if not exists rto_cases_is_test_idx    on rto_cases (is_test)    where is_test;
