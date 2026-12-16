-- Batches can be received in pieces (pre-packed stock) as well as kg.
-- For a 'pcs' lot, quantity_kg holds the piece count (the column name is
-- historical) and it never enters the kg ledger (batch_stock) or kg totals.
alter table batches
  add column if not exists uom text not null default 'kg'
  check (uom in ('kg', 'pcs'));
