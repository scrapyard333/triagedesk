-- TriageDesk 0004: one ticket per (import, row), so retried batches never duplicate.
-- Safe to run more than once.

alter table public.tickets add column if not exists import_row integer;

create unique index if not exists tickets_import_row_key
  on public.tickets (import_id, import_row);
