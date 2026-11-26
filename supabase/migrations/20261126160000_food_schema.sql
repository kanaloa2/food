-- Food schema. Lives in the same Supabase project as Packlist (so one account signs in to
-- both), with its own food_ tables and food-photos bucket.
-- Every row belongs to one user (user_id = auth.uid()). RLS restricts every table to its
-- owner, and a composite foreign key (restaurant_id, user_id) guarantees an order can only
-- point at a restaurant owned by the same user.

create table public.food_restaurants (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  cuisine text not null default '',
  phone text not null default '',
  -- Links must be http(s) so a stored value can never become a javascript: link.
  menu_url text not null default '' check (menu_url = '' or menu_url ~* '^https?://'),
  website text not null default '' check (website = '' or website ~* '^https?://'),
  address text not null default '',
  description text not null default '',
  photo text,
  favorite boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null,
  unique (id, user_id)
);

create table public.food_orders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  restaurant_id uuid not null,
  -- What was ordered, e.g. "Pad see ew, spring rolls".
  items text not null default '',
  -- Local wall-clock time, YYYY-MM-DDTHH:mm (kept as text so it round-trips exactly).
  ordered_at text not null check (ordered_at ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  rating smallint check (rating between 1 and 5),
  total numeric(10, 2) check (total >= 0),
  method text not null default '',
  description text not null default '',
  photo text,
  created_at bigint not null,
  updated_at bigint not null,
  unique (id, user_id),
  foreign key (restaurant_id, user_id) references public.food_restaurants (id, user_id) on delete cascade
);

create index on public.food_restaurants (user_id);
create index on public.food_orders (user_id);
create index on public.food_orders (restaurant_id, user_id);

-- Row level security: owner-only access, nothing for anon.
do $$
declare t text;
begin
  foreach t in array array['food_restaurants','food_orders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "Owner can read" on public.%I for select to authenticated using (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "Owner can insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "Owner can update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "Owner can delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- Live updates across devices (Realtime respects RLS).
alter publication supabase_realtime add table public.food_restaurants, public.food_orders;

-- Photos: private bucket, each user may only touch files under "<their uid>/".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('food-photos', 'food-photos', false, 5242880, array['image/jpeg']);

create policy "Food: users read own photos" on storage.objects for select to authenticated
  using (bucket_id = 'food-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Food: users upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'food-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Food: users update own photos" on storage.objects for update to authenticated
  using (bucket_id = 'food-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'food-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Food: users delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'food-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
