-- Returned stock that's genuinely intact had no way back into real inventory —
-- RTO was pure tracking/P&L. QC can now mark a disposition entry as putting its
-- qty back into packed_stock (gated to "intact" condition batch lines only, in
-- lib/rto.ts). Tracked here so the log shows which entries did this.
alter table rto_disposition_log add column if not exists added_to_stock boolean not null default false;
