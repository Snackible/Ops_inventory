-- Same gap as the SKU field (0012): no way to say which batch a packaging
-- item came back with either. Add an optional batch number column.
alter table rto_packaging_log add column if not exists batch_no text;
create index if not exists rto_packaging_log_batch_idx on rto_packaging_log (batch_no);
