create table if not exists manual_inventory_entries (
  id serial primary key,
  created_at timestamptz not null default now(),
  entry_date date not null,
  kind text not null check (kind in ('packed', 'raw')),
  sku text,
  flavour_code text,
  product_name text,
  qty numeric not null check (qty > 0),
  reason text not null,
  actor text,
  ref_code text,
  voided_at timestamptz,
  voided_by text
);

create index if not exists manual_inventory_entries_created_at_idx
  on manual_inventory_entries (created_at desc);
