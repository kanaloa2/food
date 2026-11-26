-- Import troubleshooting reports: what the Dataverse import saw (table and column names,
-- the chosen mapping, the last error), never row data. Saved from Settings so they can be
-- read for support without copying and pasting. Owner-only.
create table if not exists public.food_import_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  step text not null default '' check (char_length(step) <= 200),
  error text not null default '' check (char_length(error) <= 4000),
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 500000)
);
create index if not exists food_import_reports_user_idx on public.food_import_reports (user_id, created_at desc);

alter table public.food_import_reports enable row level security;
alter table public.food_import_reports force row level security;
revoke all on public.food_import_reports from anon;
grant select, insert, delete on public.food_import_reports to authenticated;

create policy "Food reports: owner reads" on public.food_import_reports
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Food reports: owner inserts" on public.food_import_reports
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Food reports: owner deletes" on public.food_import_reports
  for delete to authenticated using (user_id = (select auth.uid()));
