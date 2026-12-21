-- KAIZEN v3.1: Community Verified Foods Contribution RPC
-- Safe & idempotent: uses WHERE NOT EXISTS (never ON CONFLICT on name)
-- Run anytime in Supabase SQL Editor -> New Query

create or replace function public.contribute_verified_food(
  p_name text,
  p_local_names text default null,
  p_aliases text default null,
  p_serving_label text default '1 serving',
  p_serving_grams numeric default 100,
  p_kcal_100g numeric default 0,
  p_protein_100g numeric default 0,
  p_carbs_100g numeric default 0,
  p_fat_100g numeric default 0,
  p_fiber_100g numeric default 0,
  p_diet_type text default 'veg',
  p_cuisine text default 'indian',
  p_region text default 'Pan-India'
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_label text;
  v_grams numeric;
  v_kcal numeric;
  v_p numeric;
  v_c numeric;
  v_f numeric;
  v_fib numeric;
  v_diet text;
  v_existing_id bigint;
  v_inserted_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  v_name := left(trim(regexp_replace(coalesce(p_name, ''), '<[^>]*>', '', 'g')), 100);
  if length(v_name) < 2 then
    raise exception 'Food name too short';
  end if;

  v_label := left(trim(coalesce(nullif(p_serving_label, ''), '1 serving')), 60);
  v_grams := greatest(5, least(2000, coalesce(p_serving_grams, 100)));
  v_p := round(greatest(0, least(100, coalesce(p_protein_100g, 0))), 1);
  v_c := round(greatest(0, least(100, coalesce(p_carbs_100g, 0))), 1);
  v_f := round(greatest(0, least(100, coalesce(p_fat_100g, 0))), 1);
  v_fib := round(greatest(0, least(100, coalesce(p_fiber_100g, 0))), 1);
  v_kcal := round(greatest(0, least(900, coalesce(p_kcal_100g, 0))), 1);

  if (v_p + v_c + v_f) > 100.5 then
    raise exception 'Macronutrient mass cannot exceed 100g per 100g';
  end if;

  v_diet := case
    when lower(coalesce(p_diet_type, '')) in ('veg', 'egg', 'non_veg') then lower(p_diet_type)
    else 'veg'
  end;

  select id into v_existing_id
  from public.foods
  where lower(name) = lower(v_name)
  limit 1;

  if v_existing_id is not null then
    return v_existing_id;
  end if;

  insert into public.foods (
    name,
    local_names,
    aliases,
    serving_label,
    serving_grams,
    kcal_100g,
    protein_100g,
    carbs_100g,
    fat_100g,
    fiber_100g,
    diet_type,
    source,
    cuisine,
    region,
    is_core_offline
  )
  select
    v_name,
    coalesce(nullif(trim(p_local_names), ''), lower(v_name)),
    coalesce(nullif(trim(p_aliases), ''), lower(v_name)),
    v_label,
    v_grams,
    v_kcal,
    v_p,
    v_c,
    v_f,
    v_fib,
    v_diet,
    'Community Verified',
    coalesce(nullif(trim(p_cuisine), ''), 'indian'),
    coalesce(nullif(trim(p_region), ''), 'Pan-India'),
    true
  where not exists (
    select 1 from public.foods f where lower(f.name) = lower(v_name)
  )
  returning id into v_inserted_id;

  if v_inserted_id is null then
    select id into v_inserted_id
    from public.foods
    where lower(name) = lower(v_name)
    limit 1;
  end if;

  return v_inserted_id;
end;
$$;

revoke all on function public.contribute_verified_food(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, text, text
) from public;

grant execute on function public.contribute_verified_food(
  text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, text, text
) to authenticated;
