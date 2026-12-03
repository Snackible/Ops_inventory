-- M3 Inward: vendor invoice, uploaded at registration (before the arrival check).
alter table batches add column if not exists invoice_url text;
