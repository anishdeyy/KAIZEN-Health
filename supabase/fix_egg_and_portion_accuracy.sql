-- KAIZEN: Fix Omelette / Egg Calorie & Portion Accuracy
-- Safe & idempotent (explicit UPDATE + INSERT ... WHERE NOT EXISTS; never uses ON CONFLICT)

-- 1. Fix Plain omelette/omlet, Masala omelette, and any unrealistic omelette rows
update public.foods
set
  serving_label = '1 egg omelette',
  serving_grams = 60,
  kcal_100g = 158,
  protein_100g = 11.0,
  carbs_100g = 1.5,
  fat_100g = 11.5,
  fiber_100g = 0.2,
  diet_type = 'egg',
  is_core_offline = true
where
  (lower(name) like '%omelette%' or lower(name) like '%omlet%')
  and (
    lower(name) = 'plain omelette/omlet'
    or lower(name) = 'masala omelette'
    or kcal_100g > 210
    or (serving_grams > 100 and lower(coalesce(serving_label, '')) like '%1 %' and lower(name) not like '%2 egg%')
  );

-- 2. Fix Boiled egg (Ubla anda) unrealistic INDB shell/water weight row
update public.foods
set
  serving_label = '1 egg',
  serving_grams = 50,
  kcal_100g = 155,
  protein_100g = 12.6,
  carbs_100g = 1.1,
  fat_100g = 10.6,
  fiber_100g = 0,
  diet_type = 'egg',
  is_core_offline = true
where lower(name) = 'boiled egg (ubla anda)';

-- 3. Insert clean top-ranked home-style egg entries if not already present
insert into public.foods (
  name,
  local_names,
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
  v.name,
  v.local_names,
  v.serving_label,
  v.serving_grams::numeric,
  v.kcal_100g::numeric,
  v.protein_100g::numeric,
  v.carbs_100g::numeric,
  v.fat_100g::numeric,
  v.fiber_100g::numeric,
  v.diet_type,
  v.source,
  v.cuisine,
  v.region,
  v.is_core_offline::boolean
from (
  values
  ('Egg Omelette (1 Egg, Home Style)', '1 egg omelette, plain omelette, home omelette, omlet, anda omelette', '1 egg', 60, 158, 11, 1.5, 11.5, 0.2, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Omelette (2 Eggs, Home Style)', '2 egg omelette, double egg omelette, masala omelette, omlet, anda omelette', '1 omelette / 2 eggs', 120, 158, 11, 1.5, 11.5, 0.2, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Boiled Egg (Whole)', 'boiled egg, ubla anda, dim seddho, whole boiled egg, hard boiled egg', '1 egg', 50, 155, 12.6, 1.1, 10.6, 0, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Boiled Egg White', 'egg white, boiled egg white, anda white, dim sada ongsho', '1 egg white', 33, 52, 10.9, 0.7, 0.2, 0, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Bhurji (2 Eggs)', 'anda bhurji, egg bhurji, scrambled eggs indian style, dim bhurji', '1 serving', 120, 165, 10.8, 2.5, 11.7, 0.4, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true)
) as v(
  name,
  local_names,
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
where not exists (
  select 1 from public.foods f where lower(f.name) = lower(v.name)
);
