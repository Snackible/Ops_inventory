-- Redo the RTO workflow: a case is now REGISTERED with an expected delivery
-- date, tracked as "active" until someone marks it delivered (arrival_date,
-- repurposed here to mean the actual delivery date, so existing date-range
-- queries keep working unchanged), and only then can its batch lines be
-- decided Reuse or Trash. mfg/expiry date aren't required until Reuse.

alter table rto_cases alter column arrival_date drop not null;
alter table rto_cases add column if not exists expected_delivery date;

alter table rto_batch_lines alter column condition drop not null;
alter table rto_batch_lines add column if not exists decision text check (decision in ('reuse', 'trash'));
alter table rto_batch_lines add column if not exists decided_at timestamptz;
alter table rto_batch_lines add column if not exists decided_by text;

-- "reused" records a batch line put back into packed_stock via Reuse — distinct
-- from "resold" (sold externally through a channel), which the old detailed
-- disposition log already covered.
alter table rto_disposition_log drop constraint if exists rto_disposition_log_action_check;
alter table rto_disposition_log add constraint rto_disposition_log_action_check check (
  action in ('resold', 'repacked_sold', 'clearance', 'staff_sale', 'donated', 'sampled', 'disposed', 'reused')
);
