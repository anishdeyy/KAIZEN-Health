-- KAIZEN: Private per-user custom & scanned-menu foods with strict RLS isolation
create table if not exists public.user_custom_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  local_names text,
  aliases text,
  serving_label text not null default '1 serving',
  serving_grams numeric not null default 150,
  kcal_100g numeric not null,
  protein_100g numeric not null default 0,
  carbs_100g numeric not null default 0,
  fat_100g numeric not null default 0,
  fiber_100g numeric not null default 0,
  diet_type text not null default 'veg' check (diet_type in ('veg', 'egg', 'non_veg')),
  cuisine text default 'regional',
  source text default 'Scanned Menu',
  created_at timestamptz not null default now()
);

create unique index if not exists idx_user_custom_foods_user_name
  on public.user_custom_foods (user_id, lower(name));

alter table public.user_custom_foods enable row level security;

drop policy if exists "Users read own custom foods" on public.user_custom_foods;
create policy "Users read own custom foods"
  on public.user_custom_foods
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own custom foods" on public.user_custom_foods;
create policy "Users insert own custom foods"
  on public.user_custom_foods
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own custom foods" on public.user_custom_foods;
create policy "Users delete own custom foods"
  on public.user_custom_foods
  for delete
  using (auth.uid() = user_id);
