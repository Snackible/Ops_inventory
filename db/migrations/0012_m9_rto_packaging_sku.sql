-- Operators had no way to say which SKU a packaging item came back with, only
-- a free-text item description — so there was no link between "this carton"
-- and the product it packaged. Add an optional SKU column to the packaging log.
alter table rto_packaging_log add column if not exists sku text;
create index if not exists rto_packaging_log_sku_idx on rto_packaging_log (sku);
