-- Remembers the result of each mutating request that carried an Idempotency-Key,
-- so a replay (after an offline queue flush) returns the first result instead of
-- running the write a second time. status = 0 means "claimed, still running".
create table if not exists idempotency_keys (
  key text primary key,
  method text not null,
  path text not null,
  status integer not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists idempotency_keys_created_at_idx on idempotency_keys (created_at);
