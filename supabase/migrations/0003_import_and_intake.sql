-- TriageDesk 0003: foundations for CSV import and public intake links.
-- Safe to run more than once.

-- 1. Imports and their failed rows
create table if not exists public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  total_rows integer not null check (total_rows between 0 and 1000),
  success_count integer not null default 0 check (success_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  status text not null default 'processing'
    check (status in ('processing', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.import_errors (
  id bigint generated always as identity primary key,
  import_id uuid not null references public.imports (id) on delete cascade,
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  row_number integer not null,
  reason text not null,
  raw jsonb,
  created_at timestamptz not null default now()
);

create index if not exists imports_user_created_idx
  on public.imports (user_id, created_at desc);
create index if not exists import_errors_import_idx
  on public.import_errors (import_id, row_number);

-- 2. Public intake links (owner settings) and a log used for rate limiting
create table if not exists public.intake_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{6,38}[a-z0-9]$'),
  title text not null check (char_length(title) between 1 and 80),
  description text check (char_length(description) <= 500),
  is_active boolean not null default true,
  allowed_fields jsonb not null
    default '{"name": true, "email": true, "category": false, "priority": false}'::jsonb,
  brand_color text not null default '#4f46e5'
    check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists intake_links_user_idx
  on public.intake_links (user_id, created_at desc);

create table if not exists public.intake_submissions (
  id bigint generated always as identity primary key,
  intake_link_id uuid not null references public.intake_links (id) on delete cascade,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists intake_submissions_rate_idx
  on public.intake_submissions (ip_hash, created_at desc);

-- 3. New columns on tickets
alter table public.tickets
  add column if not exists ticket_number bigint generated always as identity,
  add column if not exists source text not null default 'manual',
  add column if not exists import_id uuid,
  add column if not exists intake_link_id uuid,
  add column if not exists triage_attempts smallint not null default 0;

create unique index if not exists tickets_ticket_number_key
  on public.tickets (ticket_number);
create index if not exists tickets_import_idx on public.tickets (import_id);
create index if not exists tickets_triage_pending_idx
  on public.tickets (user_id, created_at) where triaged_at is null;

alter table public.tickets drop constraint if exists tickets_source_check;
alter table public.tickets add constraint tickets_source_check
  check (source in ('manual', 'csv_upload', 'intake_link'));

alter table public.tickets drop constraint if exists tickets_import_id_fkey;
alter table public.tickets add constraint tickets_import_id_fkey
  foreign key (import_id) references public.imports (id) on delete set null;

alter table public.tickets drop constraint if exists tickets_intake_link_id_fkey;
alter table public.tickets add constraint tickets_intake_link_id_fkey
  foreign key (intake_link_id) references public.intake_links (id) on delete set null;

-- 4. Keep updated_at fresh (function created in 0001)
drop trigger if exists imports_set_updated_at on public.imports;
create trigger imports_set_updated_at
  before update on public.imports
  for each row execute function public.set_updated_at();

drop trigger if exists intake_links_set_updated_at on public.intake_links;
create trigger intake_links_set_updated_at
  before update on public.intake_links
  for each row execute function public.set_updated_at();

-- 5. Row Level Security: owners see only their own rows
alter table public.imports enable row level security;
alter table public.import_errors enable row level security;
alter table public.intake_links enable row level security;
alter table public.intake_submissions enable row level security;

drop policy if exists "imports_select_own" on public.imports;
create policy "imports_select_own" on public.imports
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "imports_insert_own" on public.imports;
create policy "imports_insert_own" on public.imports
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "imports_update_own" on public.imports;
create policy "imports_update_own" on public.imports
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "imports_delete_own" on public.imports;
create policy "imports_delete_own" on public.imports
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "import_errors_select_own" on public.import_errors;
create policy "import_errors_select_own" on public.import_errors
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "import_errors_insert_own" on public.import_errors;
create policy "import_errors_insert_own" on public.import_errors
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "import_errors_delete_own" on public.import_errors;
create policy "import_errors_delete_own" on public.import_errors
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "intake_links_select_own" on public.intake_links;
create policy "intake_links_select_own" on public.intake_links
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "intake_links_insert_own" on public.intake_links;
create policy "intake_links_insert_own" on public.intake_links
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "intake_links_update_own" on public.intake_links;
create policy "intake_links_update_own" on public.intake_links
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "intake_links_delete_own" on public.intake_links;
create policy "intake_links_delete_own" on public.intake_links
  for delete to authenticated using ((select auth.uid()) = user_id);

-- intake_submissions has no policies on purpose: only the server (service
-- role) can read or write it.

-- 6. Grants (explicit, least privilege)
revoke all on public.imports, public.import_errors,
  public.intake_links, public.intake_submissions from anon;
revoke all on public.intake_submissions from authenticated;

grant select, insert, update, delete on public.imports to authenticated;
grant select, insert, delete on public.import_errors to authenticated;
grant select, insert, update, delete on public.intake_links to authenticated;
revoke truncate, references, trigger
  on public.imports, public.import_errors, public.intake_links
  from authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.tickets,
  public.imports, public.import_errors,
  public.intake_links, public.intake_submissions to service_role;
