-- KAIZEN v3.0: Hinglish Food Cleanup, Non-Veg Classification Fix & Search Ranking Upgrade
-- Safe & idempotent: uses UPDATE + INSERT ... WHERE NOT EXISTS (never ON CONFLICT)

-- 1. Upgrade search_foods_v2 so Curated Hinglish staples & whole-word matches rank at the top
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
  with clean_q as (
    select
      trim(coalesce(q, '')) as raw_q,
      regexp_replace(trim(coalesce(q, '')), '([.*+?^$(){}|[\]\\])', '\\\1', 'g') as esc_q
  )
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
  from public.foods f, clean_q cq
  where
    (cuisine_filter = 'all' or coalesce(f.cuisine, 'indian') = cuisine_filter)
    and (
      cq.raw_q = ''
      or f.name ilike '%' || cq.raw_q || '%'
      or coalesce(f.local_names, '') ilike '%' || cq.raw_q || '%'
      or coalesce(f.aliases, '') ilike '%' || cq.raw_q || '%'
    )
  order by
    case
      when lower(f.name) = lower(cq.raw_q) then 0
      when f.source = 'Curated Hinglish' and cq.esc_q <> '' and (f.name ~* ('\m' || cq.esc_q) or coalesce(f.aliases, '') ~* ('\m' || cq.esc_q)) then 1
      when cq.esc_q <> '' and f.name ~* ('^' || cq.esc_q) then 2
      when cq.esc_q <> '' and f.name ~* ('\m' || cq.esc_q || '\M') then 3
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\m' || cq.esc_q || '\M') then 4
      when cq.esc_q <> '' and f.name ~* ('\m' || cq.esc_q) then 5
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\m' || cq.esc_q) then 6
      when coalesce(f.is_core_offline, true) then 7
      else 8
    end,
    similarity(f.name, cq.raw_q) desc,
    f.id asc
  limit least(greatest(max_results, 1), 60);
$$;

-- 2. Fix misclassified IFCT fish/meat diet types, confusing names (e.g. Chappal), and Hinglish aliases
update public.foods set local_names = 'gehu roti, tawa phulka, dry roti, atta chapati', aliases = 'gehu roti, tawa phulka, dry roti, atta chapati' where lower(name) = lower('Whole Wheat Roti (Phulka / Chapati / Ruti)');
update public.foods set local_names = 'poha, kanda poha, batata poha, chira poha, pohe', aliases = 'poha, kanda poha, batata poha, chira poha, pohe' where lower(name) = lower('Kanda Poha (Flattened Rice)');
update public.foods set local_names = 'upma, suji upma, rava upma, uppittu', aliases = 'upma, suji upma, rava upma, uppittu' where lower(name) = lower('Vegetable Upma (Uppittu)');
update public.foods set local_names = 'moong dal, mung dal, yellow dal, moong dal tadka, peeli dal', aliases = 'moong dal, mung dal, yellow dal, moong dal tadka, peeli dal' where lower(name) = lower('Moong Dal (Yellow Split Lentil)');
update public.foods set local_names = 'masoor dal, red lentil dal, laal dal, masoor tadka', aliases = 'masoor dal, red lentil dal, laal dal, masoor tadka' where lower(name) = lower('Masoor Dal (Red Lentil)');
update public.foods set local_names = 'bhindi, bhindi sabzi, bhindi ki sabji, okra, ladyfinger, bhindi fry', aliases = 'bhindi, bhindi sabzi, bhindi ki sabji, okra, ladyfinger, bhindi fry' where lower(name) = lower('Bhindi Masala (Okra / Ladyfinger)');
update public.foods set local_names = 'aloo matar, aloo matar sabzi, matar aloo, aalu matar sabji', aliases = 'aloo matar, aloo matar sabzi, matar aloo, aalu matar sabji' where lower(name) = lower('Aloo Matar');
update public.foods set local_names = 'baingan bharta, begun bharta, baingan ki sabzi, roasted eggplant', aliases = 'baingan bharta, begun bharta, baingan ki sabzi, roasted eggplant' where lower(name) = lower('Baingan Bharta');
update public.foods set local_names = 'mix veg, mix veg sabzi, mixed vegetable sabji, subji', aliases = 'mix veg, mix veg sabzi, mixed vegetable sabji, subji' where lower(name) = lower('Mix Veg Sabzi');
update public.foods set local_names = 'lauki, ghiya, lauki sabzi, ghiya ki sabji, doodhi, bottle gourd', aliases = 'lauki, ghiya, lauki sabzi, ghiya ki sabji, doodhi, bottle gourd' where lower(name) = lower('Lauki / Ghiya Sabzi (Bottle Gourd)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Country hen, leg, with skin (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Country hen, thigh, with skin (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Country hen, breast, with skin (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Country hen, wing, with skin (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, shoulder (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, chops (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, leg (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, brain (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, tongue (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, lungs (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, heart (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, liver (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, tripe (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, spleen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sheep, kidneys (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, shoulder (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, chops (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, round (leg) (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, tongue (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, heart (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, liver (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, spleen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Calf, kidneys (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Mithun, shoulder (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Mithun, chops (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Mithun, round (leg) (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Hare, shoulder (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Hare, chops (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Hare, leg (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Rabbit, shoulder (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Rabbit, chops (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Rabbit, leg (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Allathi (IFCT)');
update public.foods set name = 'Allathi Fish (Sea Fish)', local_names = 'allathi, sea fish', aliases = 'allathi, sea fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Allathi (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Allathi Fish (Sea Fish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Aluva (IFCT)');
update public.foods set name = 'Aluva Fish (Marine Fish)', local_names = 'aluva fish, marine fish', aliases = 'aluva fish, marine fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Aluva (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Aluva Fish (Marine Fish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Betki (IFCT)');
update public.foods set name = 'Bhetki Fish (Asian Sea Bass)', local_names = 'bhetki, vetki, betki, barramundi, sea bass', aliases = 'bhetki, vetki, betki, barramundi, sea bass', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Betki (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Bhetki Fish (Asian Sea Bass)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Black snapper (IFCT)');
update public.foods set name = 'Black Snapper Fish', local_names = 'black snapper, snapper fish', aliases = 'black snapper, snapper fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Black snapper (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Black Snapper Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Bommuralu (IFCT)');
update public.foods set name = 'Bommuralu Fish', local_names = 'bommuralu, freshwater fish', aliases = 'bommuralu, freshwater fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Bommuralu (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Bommuralu Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Chakla (IFCT)');
update public.foods set name = 'Chakla Fish', local_names = 'chakla fish', aliases = 'chakla fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Chakla (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Chakla Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Chappal (IFCT)');
update public.foods set name = 'Chappal Fish (Indian Halibut)', local_names = 'indian halibut, chappal fish, seer, halibut', aliases = 'indian halibut, chappal fish, seer, halibut', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Chappal (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Chappal Fish (Indian Halibut)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Chelu (IFCT)');
update public.foods set name = 'Chelu Fish (Catfish)', local_names = 'chelu fish, catfish', aliases = 'chelu fish, catfish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Chelu (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Chelu Fish (Catfish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Chembali (IFCT)');
update public.foods set name = 'Chembali Fish (Snapper)', local_names = 'chembali fish, red snapper', aliases = 'chembali fish, red snapper', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Chembali (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Chembali Fish (Snapper)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Eri meen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Gobro (IFCT)');
update public.foods set name = 'Gobro Fish', local_names = 'gobro fish', aliases = 'gobro fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Gobro (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Gobro Fish'));
update public.foods set name = 'Hilsa / Ilish Fish', local_names = 'hilsa, ilish, macher', aliases = 'hilsa, ilish, macher', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Hilsa (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Hilsa / Ilish Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Jallal (IFCT)');
update public.foods set name = 'Jallal Fish', local_names = 'jallal fish', aliases = 'jallal fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Jallal (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Jallal Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Jathi vela meen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kadal bral (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kadali (IFCT)');
update public.foods set name = 'Kadali Fish', local_names = 'kadali fish', aliases = 'kadali fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Kadali (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Kadali Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kalamaara (IFCT)');
update public.foods set name = 'Kalamaara Fish', local_names = 'kalamaara fish', aliases = 'kalamaara fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Kalamaara (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Kalamaara Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kalava (IFCT)');
update public.foods set name = 'Kalava Fish (Grouper)', local_names = 'kalava fish, grouper, reef cod', aliases = 'kalava fish, grouper, reef cod', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Kalava (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Kalava Fish (Grouper)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kanamayya (IFCT)');
update public.foods set name = 'Kanamayya Fish', local_names = 'kanamayya fish', aliases = 'kanamayya fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Kanamayya (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Kanamayya Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kannadi paarai (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Karimeen (IFCT)');
update public.foods set name = 'Karimeen Fish (Pearl Spot)', local_names = 'karimeen, pearl spot, kerala fish', aliases = 'karimeen, pearl spot, kerala fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Karimeen (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Karimeen Fish (Pearl Spot)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Karnagawala (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kayrai (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kiriyan (IFCT)');
update public.foods set name = 'Kiriyan Fish', local_names = 'kiriyan fish', aliases = 'kiriyan fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Kiriyan (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Kiriyan Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Korka (IFCT)');
update public.foods set name = 'Korka Fish', local_names = 'korka fish', aliases = 'korka fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Korka (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Korka Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Kulam paarai (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Maagaa (IFCT)');
update public.foods set name = 'Maagaa Fish', local_names = 'maagaa fish', aliases = 'maagaa fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Maagaa (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Maagaa Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Manda clathi (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Matha (IFCT)');
update public.foods set name = 'Matha Fish', local_names = 'matha fish', aliases = 'matha fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Matha (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Matha Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Mullet (IFCT)');
update public.foods set name = 'Mullet Fish (Parshe / Boi)', local_names = 'mullet, parshe, boi fish', aliases = 'mullet, parshe, boi fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Mullet (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Mullet Fish (Parshe / Boi)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Mural (IFCT)');
update public.foods set name = 'Mural Fish (Garfish)', local_names = 'mural, garfish, needlefish', aliases = 'mural, garfish, needlefish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Mural (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Mural Fish (Garfish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Myil meen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Nalla bontha (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Narba (IFCT)');
update public.foods set name = 'Narba Fish', local_names = 'narba fish', aliases = 'narba fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Narba (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Narba Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Paarai (IFCT)');
update public.foods set name = 'Paarai Fish (Trevally)', local_names = 'paarai fish, trevally', aliases = 'paarai fish, trevally', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Paarai (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Paarai Fish (Trevally)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Padayappa (IFCT)');
update public.foods set name = 'Padayappa Fish (Coastal Marine Fish)', local_names = 'padayappa, sea fish', aliases = 'padayappa, sea fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Padayappa (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Padayappa Fish (Coastal Marine Fish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pali kora (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pambada (IFCT)');
update public.foods set name = 'Pambada Fish', local_names = 'pambada fish', aliases = 'pambada fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Pambada (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Pambada Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pandukopa (IFCT)');
update public.foods set name = 'Pandukopa Fish (Bhetki)', local_names = 'pandukopa, bhetki, sea bass', aliases = 'pandukopa, bhetki, sea bass', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Pandukopa (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Pandukopa Fish (Bhetki)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Parava (IFCT)');
update public.foods set name = 'Parava Fish', local_names = 'parava fish', aliases = 'parava fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Parava (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Parava Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Parcus (IFCT)');
update public.foods set name = 'Parcus Fish', local_names = 'parcus fish', aliases = 'parcus fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Parcus (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Parcus Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Perinkilichai (IFCT)');
update public.foods set name = 'Perinkilichai Fish', local_names = 'perinkilichai fish', aliases = 'perinkilichai fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Perinkilichai (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Perinkilichai Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Phopat (IFCT)');
update public.foods set name = 'Phopat Fish', local_names = 'phopat fish', aliases = 'phopat fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Phopat (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Phopat Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Piranha (IFCT)');
update public.foods set name = 'Piranha Fish', local_names = 'piranha fish', aliases = 'piranha fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Piranha (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Piranha Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pranel (IFCT)');
update public.foods set name = 'Pranel Fish', local_names = 'pranel fish', aliases = 'pranel fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Pranel (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Pranel Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pulli paarai (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Raai vanthu (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Rani (IFCT)');
update public.foods set name = 'Rani Fish (Pink Perch)', local_names = 'rani fish, pink perch, kilimeen', aliases = 'rani fish, pink perch, kilimeen', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Rani (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Rani Fish (Pink Perch)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Red snapper (IFCT)');
update public.foods set name = 'Red Snapper Fish', local_names = 'red snapper, Rane fish', aliases = 'red snapper, Rane fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Red snapper (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Red Snapper Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Red snapper, small (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sadaya (IFCT)');
update public.foods set name = 'Sadaya Fish', local_names = 'sadaya fish', aliases = 'sadaya fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Sadaya (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Sadaya Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sangada (IFCT)');
update public.foods set name = 'Sangada Fish', local_names = 'sangada fish', aliases = 'sangada fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Sangada (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Sangada Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Sankata paarai (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Shark (IFCT)');
update public.foods set name = 'Shark Meat (Mori Fish)', local_names = 'shark, mori fish, sravu', aliases = 'shark, mori fish, sravu', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Shark (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Shark Meat (Mori Fish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Shark, hammer head (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Shark, spotted (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Shelavu (IFCT)');
update public.foods set name = 'Shelavu Fish', local_names = 'shelavu fish', aliases = 'shelavu fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Shelavu (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Shelavu Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Silan (IFCT)');
update public.foods set name = 'Silan Fish', local_names = 'silan fish', aliases = 'silan fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Silan (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Silan Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Silver carp (IFCT)');
update public.foods set name = 'Silver Carp Fish', local_names = 'silver carp, fish', aliases = 'silver carp, fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Silver carp (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Silver Carp Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Stingray (IFCT)');
update public.foods set name = 'Stingray Fish (Sankush)', local_names = 'stingray, sankush fish, thirukkai', aliases = 'stingray, sankush fish, thirukkai', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Stingray (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Stingray Fish (Sankush)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Tarlava (IFCT)');
update public.foods set name = 'Tarlava Fish', local_names = 'tarlava fish', aliases = 'tarlava fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Tarlava (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Tarlava Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Tholam (IFCT)');
update public.foods set name = 'Tholam Fish', local_names = 'tholam fish', aliases = 'tholam fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Tholam (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Tholam Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Tilapia (IFCT)');
update public.foods set name = 'Tilapia Fish', local_names = 'tilapia, jalebi fish', aliases = 'tilapia, jalebi fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Tilapia (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Tilapia Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Valava (IFCT)');
update public.foods set name = 'Valava Fish (Ribbon Fish)', local_names = 'valava fish, ribbon fish', aliases = 'valava fish, ribbon fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Valava (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Valava Fish (Ribbon Fish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Vanjaram (IFCT)');
update public.foods set name = 'Vanjaram / Surmai Fish (Kingfish)', local_names = 'vanjaram, surmai, kingfish, seer fish, neymeen', aliases = 'vanjaram, surmai, kingfish, seer fish, neymeen', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Vanjaram (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Vanjaram / Surmai Fish (Kingfish)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Vela meen (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Vora (IFCT)');
update public.foods set name = 'Vora Fish', local_names = 'vora fish', aliases = 'vora fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Vora (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Vora Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Whale shark (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Xiphinis (IFCT)');
update public.foods set name = 'Swordfish (Xiphinis)', local_names = 'swordfish, xiphinis, sea fish', aliases = 'swordfish, xiphinis, sea fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Xiphinis (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Swordfish (Xiphinis)'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Clam, green shell (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Octopus (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Squid, black (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Squid, hard shell (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Squid, red (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Squid, white, small (IFCT)');
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Catla (IFCT)');
update public.foods set name = 'Katla / Catla Fish', local_names = 'katla, catla, bengali fish, freshwater carp', aliases = 'katla, catla, bengali fish, freshwater carp', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Catla (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Katla / Catla Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Freshwater Eel (IFCT)');
update public.foods set name = 'Freshwater Eel Fish', local_names = 'eel fish, bam fish, kuchia', aliases = 'eel fish, bam fish, kuchia', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Freshwater Eel (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Freshwater Eel Fish'));
update public.foods set diet_type = 'non_veg' where lower(name) = lower('Pangas (IFCT)');
update public.foods set name = 'Pangas Fish (Basa)', local_names = 'pangas, basa, pangasius, fish fillet', aliases = 'pangas, basa, pangasius, fish fillet', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Pangas (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Pangas Fish (Basa)'));
update public.foods set name = 'Rohu / Rui Fish', local_names = 'rohu, rui, carp fish, bengali fish', aliases = 'rohu, rui, carp fish, bengali fish', diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower('Rohu (IFCT)') and not exists (select 1 from public.foods x where lower(x.name) = lower('Rohu / Rui Fish'));
update public.foods set local_names = 'dahi, curd, plain curd, yogurt, dahi bowl', aliases = 'dahi, curd, plain curd, yogurt, dahi bowl' where lower(name) = lower('Plain Curd');

-- 3. Insert Hinglish everyday staples safely (no ON CONFLICT)
insert into public.foods (
  name, local_names, aliases, serving_label, serving_grams,
  kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g,
  diet_type, source, cuisine, region, is_core_offline
)
select
  v.name, v.local_names, v.aliases, v.serving_label, v.serving_grams,
  v.kcal_100g, v.protein_100g, v.carbs_100g, v.fat_100g, v.fiber_100g,
  v.diet_type, v.source, v.cuisine, v.region, v.is_core_offline
from (
  values
    ('Roti / Chapati (Plain Tawa)', 'roti, phulka, chapati, fulka, tawa roti, gehu roti', 'roti, phulka, chapati, fulka, tawa roti, ruti, wheat roti, atta roti', '1 medium roti', 40, 275.3, 9, 48, 3.7, 7, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Aloo Gobi Sabzi', 'gobi aalu sabji, gobhi ki sabji, aloo gobhi, phulkopi', 'aloo gobi, gobi aloo, gobi aalu sabji, gobhi ki sabji, aloo gobhi, phulkopi sabzi', '1 katori', 150, 107.7, 2.5, 13, 4.5, 2.6, 'veg', 'Curated Hinglish', 'indian', 'North India', true),
    ('Yeast Protein (SuperYou / Nutritional)', 'yeast protein, yest protein, superyou, fermented yeast protein', 'yeast protein, yest protein, superyou, fermented yeast protein, vegan whey', '1 scoop (33g)', 33, 361.3, 72.7, 10, 2.5, 4, 'veg', 'Curated Hinglish', 'supplement', 'Pan-India', true),
    ('Aloo Jeera', 'jeera aloo, aloo jeera, aalu jeera sabzi, cumin potato', 'aloo jeera, jeera aloo, aalu jeera, jeera aalu sabji', '1 katori', 150, 144.1, 2.4, 20, 5.5, 2.5, 'veg', 'Curated Hinglish', 'indian', 'North India', true),
    ('Toor Dal / Arhar Dal', 'toor dal, arhar dal, tuvar dal, yellow dal tadka, ghar ki dal', 'toor dal, arhar dal, tuvar dal, ghar ki dal, plain dal', '1 katori', 150, 104.2, 5.2, 13.5, 2.6, 3, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Plain Steamed Rice (Chawal / Bhaat)', 'chawal, bhaat, sada chawal, steamed rice, boiled rice', 'rice, chawal, bhaat, plain rice, white rice, sada chawal', '1 katori', 150, 126.3, 2.7, 28, 0.3, 0.4, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Bhindi Sabzi (Okra)', 'bhindi ki sabji, bhindi sabzi, bhindi fry, ladyfinger sabzi', 'bhindi, bhindi sabzi, bhindi ki sabji, okra sabzi', '1 katori', 130, 98.8, 2.4, 9, 5.2, 3.2, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Aloo Matar Sabzi', 'aloo matar sabzi, aalu matar, matar aloo ki sabji', 'aloo matar, aalu matar, matar aloo sabzi, pea potato curry', '1 katori', 150, 111, 3.2, 14.5, 3.8, 3, 'veg', 'Curated Hinglish', 'indian', 'North India', true),
    ('Dahi / Plain Curd', 'dahi, plain dahi, curd, ghar ka dahi, yogurt', 'dahi, curd, plain curd, yogurt', '1 katori', 150, 64.4, 3.5, 4.5, 3.6, 0, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Poha (Kanda / Batata Poha)', 'poha, pohe, kanda poha, batata poha, chira poha', 'poha, pohe, kanda poha, batata poha', '1 plate', 180, 149.6, 2.9, 25.5, 3.6, 1.8, 'veg', 'Curated Hinglish', 'indian', 'West India', true),
    ('Upma (Suji / Rava Upma)', 'upma, suji upma, rava upma, uppittu', 'upma, suji upma, rava upma', '1 bowl', 180, 143.2, 3.6, 22, 4.2, 1.5, 'veg', 'Curated Hinglish', 'indian', 'South India', true),
    ('Moong Dal (Home Style)', 'moong dal, peeli dal, mung dal, yellow dal', 'moong dal, mung dal, yellow dal, peeli dal', '1 katori', 150, 99.4, 5.5, 13, 2.2, 2.8, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true),
    ('Masoor Dal (Home Style)', 'masoor dal, laal dal, red lentil dal', 'masoor dal, laal dal, red dal', '1 katori', 150, 99.4, 5.4, 13.2, 2.2, 2.6, 'veg', 'Curated Hinglish', 'indian', 'Pan-India', true)
) as v(
  name, local_names, aliases, serving_label, serving_grams,
  kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g,
  diet_type, source, cuisine, region, is_core_offline
)
where not exists (
  select 1 from public.foods f where lower(f.name) = lower(v.name)
);
