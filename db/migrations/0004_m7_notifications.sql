-- M7 Notifications migration.
-- Owned by M7. Turns events (M0) into notifications targeted at a person or a
-- role. Photos go to the Google Shared Drive, not the DB, so no table for them.

create table if not exists notifications (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- target either a specific user OR a role (one of them is set).
  recipient text,
  recipient_role text,
  type text not null,
  title text not null,
  body text,
  entity_type text,
  entity_id text,
  source_event_id bigint,
  read_at timestamptz
);
create index if not exists notifications_recipient_idx on notifications (recipient);
create index if not exists notifications_role_idx on notifications (recipient_role);
create index if not exists notifications_created_idx on notifications (created_at);

-- Single-row cursor: the last event id turned into notifications, so we never
-- process an event twice.
create table if not exists notification_cursor (
  id integer primary key default 1 check (id = 1),
  last_event_id bigint not null default 0
);
insert into notification_cursor (id, last_event_id) values (1, 0)
on conflict (id) do nothing;
