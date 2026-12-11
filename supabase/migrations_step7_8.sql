-- DesiMacro AI: Schema upgrades for Step 6, Step 7 (Workouts + Recomp + Training Env), and Step 8 (30k Multi-Cuisine Search)
-- Run in Supabase SQL Editor -> New Query

-- 1. Profiles: allow 'recomp' goal + add training_env ('home' | 'gym')
alter table public.profiles drop constraint if exists profiles_goal_check;
alter table public.profiles
  add constraint profiles_goal_check
  check (goal in ('deficit', 'maintain', 'gain', 'recomp'));

alter table public.profiles
  add column if not exists training_env text check (training_env in ('home', 'gym')) default 'home';

-- 2. Step Logs: hydration tracking
alter table public.step_logs
  add column if not exists water_ml int default 0;

-- 3. Chat Messages: soft-archive history
alter table public.chat_messages
  add column if not exists is_archived boolean default false;

-- 4. Workout Logs with strict per-user RLS
create table if not exists public.workout_logs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null default current_date,
  exercise_id text not null,
  exercise_name text not null,
  muscle_group text not null,
  equipment text default 'body weight',
  sets int not null default 3,
  reps int not null default 10,
  weight_kg numeric default 0,
  estimated_kcal int default 18,
  created_at timestamptz default now()
);

create index if not exists workout_logs_user_date_idx
  on public.workout_logs (user_id, log_date);

alter table public.workout_logs enable row level security;

drop policy if exists "Own workout logs" on public.workout_logs;
create policy "Own workout logs"
  on public.workout_logs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Foods table: multi-cuisine + regional aliases + core offline flag + hybrid RPC
alter table public.foods
  add column if not exists cuisine text default 'indian',
  add column if not exists region text default 'Pan-India',
  add column if not exists aliases text default '',
  add column if not exists is_core_offline boolean default true;

create index if not exists foods_cuisine_idx on public.foods (cuisine);
create index if not exists foods_core_offline_idx on public.foods (is_core_offline);
create index if not exists foods_aliases_trgm_idx on public.foods using gin (aliases gin_trgm_ops);
create index if not exists foods_local_names_trgm_idx on public.foods using gin (local_names gin_trgm_ops);

-- Deduplicate foods by name before adding unique constraint for chunked upsert
delete from public.foods a
using public.foods b
where a.id > b.id and lower(a.name) = lower(b.name);

alter table public.foods drop constraint if exists foods_name_unique;
alter table public.foods add constraint foods_name_unique unique (name);

create or replace function public.search_foods_v2(
  q text,
  cuisine_filter text default 'all',
  max_results int default 30
)
returns table (
  id bigint,
  name text,
  local_names text,
  aliases text,
  serving_label text,
  serving_grams numeric,
  kcal_100g numeric,
  protein_100g numeric,
  carbs_100g numeric,
  fat_100g numeric,
  fiber_100g numeric,
  diet_type text,
  source text,
  cuisine text,
  region text,
  is_core_offline boolean
)
language sql
stable
as $$
  select
    f.id,
    f.name,
    f.local_names,
    coalesce(f.aliases, '') as aliases,
    f.serving_label,
    f.serving_grams,
    f.kcal_100g,
    f.protein_100g,
    f.carbs_100g,
    f.fat_100g,
    f.fiber_100g,
    f.diet_type,
    f.source,
    coalesce(f.cuisine, 'indian') as cuisine,
    coalesce(f.region, 'Pan-India') as region,
    coalesce(f.is_core_offline, true) as is_core_offline
  from public.foods f
  where
    (cuisine_filter = 'all' or coalesce(f.cuisine, 'indian') = cuisine_filter)
    and (
      trim(coalesce(q, '')) = ''
      or f.name ilike '%' || trim(q) || '%'
      or coalesce(f.local_names, '') ilike '%' || trim(q) || '%'
      or coalesce(f.aliases, '') ilike '%' || trim(q) || '%'
    )
  order by
    case when lower(f.name) = lower(trim(coalesce(q, ''))) then 0
         when lower(f.name) like lower(trim(coalesce(q, ''))) || '%' then 1
         when coalesce(f.is_core_offline, true) then 2
         else 3 end,
    similarity(f.name, coalesce(q, '')) desc,
    f.id asc
  limit least(greatest(max_results, 1), 60);
$$;
