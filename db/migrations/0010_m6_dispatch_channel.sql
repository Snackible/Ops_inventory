-- M6 Dispatch: which sales channel a dispatch is for. Only 'b2b' dispatches
-- are tied to the Delivery Tracker's order sheet (order_ref); the others
-- (ecom, gtmt, other) are logged here only and never reference that sheet.

alter table dispatches
  add column if not exists channel text not null default 'b2b'
    check (channel in ('b2b', 'ecom', 'gtmt', 'other'));

create index if not exists dispatches_channel_idx on dispatches (channel);
