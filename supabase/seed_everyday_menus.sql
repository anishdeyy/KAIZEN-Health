-- KAIZEN: Everyday Teas, Coffee, Biscuits/Rusk, Bengali Breakfast, Street Snacks,
-- Indo-Chinese, Momos, Tandoori, Biryani & Cafe Catalog + Upgraded Word-Boundary search_foods_v2
-- Safe & idempotent: run anytime in Supabase SQL Editor -> New Query

-- 1. Upgrade search_foods_v2 to rank whole-word & prefix matches strictly above mid-word substrings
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
      when cq.esc_q <> '' and f.name ~* ('\m' || cq.esc_q || '\M') then 1
      when cq.esc_q <> '' and f.name ~* ('\m' || cq.esc_q) then 2
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\m' || cq.esc_q || '\M') then 3
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\m' || cq.esc_q) then 4
      when coalesce(f.is_core_offline, true) then 5
      else 6
    end,
    similarity(f.name, cq.raw_q) desc,
    f.id asc
  limit least(greatest(max_results, 1), 60);
$$;

-- 2. Seed Everyday Teas, Biscuits, Bengali Breakfast, Street Snacks, Indo-Chinese, Tandoori, Biryani & Cafe Items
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
  v.name,
  v.local_names,
  v.aliases,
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
  ('Milk Tea / Regular Chai (With Sugar)', 'dudh cha, regular tea, chai, tapri chai, doodh chai, chaha, tea with milk, cutting chai', 'dudh cha, regular tea, chai, tapri chai, doodh chai, chaha, tea with milk, cutting chai', '1 tea cup', 150, 50, 1.4, 7.2, 1.6, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Milk Tea / Chai (No Sugar / Sugar-Free)', 'bina cheeni chai, sugarless tea, sugar free chai, dudh cha without sugar, tea without sugar', 'bina cheeni chai, sugarless tea, sugar free chai, dudh cha without sugar, tea without sugar', '1 tea cup', 150, 30, 1.5, 2.4, 1.6, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Black Tea / Lal Cha (Without Milk, No Sugar)', 'tea without milk, black tea, red tea, lal cha, raw tea, kali chai, plain tea', 'tea without milk, black tea, red tea, lal cha, raw tea, kali chai, plain tea', '1 tea cup', 150, 1.3, 0, 0.3, 0, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Black Tea (Without Milk, With Sugar)', 'sweet black tea, lal cha sugar, red tea with sugar, tea without milk with sugar', 'sweet black tea, lal cha sugar, red tea with sugar, tea without milk with sugar', '1 tea cup', 150, 23.3, 0, 5.8, 0, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Lemon Tea (Without Milk)', 'nimbu chai, lemon black tea, lebu cha, hot lemon tea', 'nimbu chai, lemon black tea, lebu cha, hot lemon tea', '1 tea cup', 150, 20, 0, 5, 0, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Masala Chai (With Milk & Sugar)', 'masala chai, spiced milk tea, masala cha, tapri masala chai, chai', 'masala chai, spiced milk tea, masala cha, tapri masala chai, chai', '1 tea cup', 150, 53.3, 1.5, 7.6, 1.8, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Adrak Chai / Ginger Tea (With Milk)', 'adrak wali chai, ginger milk tea, ada cha, adrak chai, ginger tea', 'adrak wali chai, ginger milk tea, ada cha, adrak chai, ginger tea', '1 tea cup', 150, 50, 1.4, 7.2, 1.6, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Elaichi Chai (Cardamom Milk Tea)', 'cardamom tea, elaichi cha, ilaychi chai, elaichi chai', 'cardamom tea, elaichi cha, ilaychi chai, elaichi chai', '1 tea cup', 150, 52, 1.4, 7.5, 1.7, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Kesar Masala Chai', 'saffron masala tea, kesar chai, kesariya chai', 'saffron masala tea, kesar chai, kesariya chai', '1 tea cup', 150, 60, 1.6, 8.5, 2.1, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Green Tea / Herbal Tea / Mint Tea (Unsweetened)', 'green tea, herbal tea, mint tea, tulsi tea, chamomile tea, kahwa unsweetened', 'green tea, herbal tea, mint tea, tulsi tea, chamomile tea, kahwa unsweetened', '1 tea cup', 150, 1.3, 0, 0.3, 0, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Iced Tea (Lemon / Peach / Orange / Litchi)', 'lemon iced tea, peach iced tea, orange iced tea, litchi iced tea, ice tea', 'lemon iced tea, peach iced tea, orange iced tea, litchi iced tea, ice tea', '1 glass', 250, 38, 0, 9.5, 0, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Roast Biscuit / Rusk / Toast Biscuit', 'britannia toastea, toastea, rusk, toast biscuit, biskit, suji rusk, milk rusk, elaichi rusk, roast biskit', 'britannia toastea, toastea, rusk, toast biscuit, biskit, suji rusk, milk rusk, elaichi rusk, roast biskit', '1 piece', 15, 440, 8.5, 76, 11, 2.2, 'veg', 'Curated Shop & Cafe', 'packaged', 'Pan-India', true),
  ('Parle-G Glucose Biscuit', 'parle g, parle-g, glucose biscuit, glucose biskit, biskit', 'parle g, parle-g, glucose biscuit, glucose biskit, biskit', '1 piece', 6, 462, 6.5, 78, 13.5, 1.5, 'veg', 'Curated Shop & Cafe', 'packaged', 'Pan-India', true),
  ('Marie Gold Biscuit', 'marie gold, marie biskit, britannia marie, light tea biscuit, marie biscuit', 'marie gold, marie biskit, britannia marie, light tea biscuit, marie biscuit', '1 piece', 6, 440, 7.2, 77, 11.2, 2, 'veg', 'Curated Shop & Cafe', 'packaged', 'Pan-India', true),
  ('Good Day Butter / Cashew Biscuit', 'butter biscuit, cashew biscuit, good day, butter biskit, kaju biscuit', 'butter biscuit, cashew biscuit, good day, butter biskit, kaju biscuit', '1 piece', 10, 508, 6.2, 67, 24, 1.8, 'veg', 'Curated Shop & Cafe', 'packaged', 'Pan-India', true),
  ('Cream Biscuit / Bourbon / Oreo', 'cream biskit, bourbon biscuit, oreo, chocolate cream biscuit, dark fantasy', 'cream biskit, bourbon biscuit, oreo, chocolate cream biscuit, dark fantasy', '1 piece', 12, 496, 5.2, 71, 21, 2.4, 'veg', 'Curated Shop & Cafe', 'packaged', 'Pan-India', true),
  ('Khari Biscuit / Puff Pastry', 'khari, puff biscuit, jeera khari, bakery khari, khari biskit', 'khari, puff biscuit, jeera khari, bakery khari, khari biskit', '1 piece', 15, 532, 6.8, 54, 32, 2, 'veg', 'Curated Shop & Cafe', 'indian', 'West India', true),
  ('Bun Maska', 'maska bun, butter bun, irani bun maska, bun butter', 'maska bun, butter bun, irani bun maska, bun butter', '1 piece', 85, 288, 6.8, 43.5, 9.6, 1.6, 'veg', 'Curated Shop & Cafe', 'indian', 'West India', true),
  ('Cream Roll', 'bakery cream roll, puff cream roll, vanilla cream roll', 'bakery cream roll, puff cream roll, vanilla cream roll', '1 piece', 55, 336, 4.5, 46, 15, 1.2, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Luchi + Aloo Sabji', 'luchi sabji, luchi torkari, bengali luchi, luchi aloor torkari', 'luchi sabji, luchi torkari, bengali luchi, luchi aloor torkari', '2 pieces + sabji', 160, 200, 4.8, 29, 7.2, 2, 'veg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Koraishutir Kochuri + Sabji', 'kochuri sabji, hing kachori, peas kachori, club kachori, bengali kochuri', 'kochuri sabji, hing kachori, peas kachori, club kachori, bengali kochuri', '2 pieces + sabji', 170, 215, 5.6, 29.5, 8.4, 2.6, 'veg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Dalpuri + Sabji', 'dalpuri, dal puri sabji, bengali dalpuri', 'dalpuri, dal puri sabji, bengali dalpuri', '2 pieces + sabji', 170, 220, 6.4, 30.5, 8.2, 2.8, 'veg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Radhaballavi + Sabji / Aloor Dum', 'radhaballavi, radhaballabi aloor dum, bengali radhaballavi', 'radhaballavi, radhaballabi aloor dum, bengali radhaballavi', '2 pieces + sabji', 180, 225, 6.2, 31, 8.5, 2.8, 'veg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Paratha + Sabji', 'paratha sabji, porota torkari, bengali paratha sabji', 'paratha sabji, porota torkari, bengali paratha sabji', '1 piece + sabji', 180, 192, 5.2, 27, 7, 2.6, 'veg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Poached Egg (Pouched Egg)', 'pouched egg, poached egg, half fry egg, sunny side up, dim poch', 'pouched egg, poached egg, half fry egg, sunny side up, dim poch', '1 piece', 50, 148, 12.5, 0.8, 10.2, 0, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Samosa Pav', 'samosa pao, street samosa pav, mumbai samosa pav', 'samosa pao, street samosa pav, mumbai samosa pav', '1 piece', 135, 256, 5.8, 36, 9.8, 2.4, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Punjabi Samosa', 'samosa, aloo samosa, singara, shingara, street samosa', 'samosa, aloo samosa, singara, shingara, street samosa', '1 piece', 70, 300, 5.2, 35, 15.5, 2.4, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Veg Patties (Aloo Puff)', 'veg puff, aloo patties, bakery puff, veg patis', 'veg puff, aloo patties, bakery puff, veg patis', '1 piece', 85, 312, 4.8, 36, 16.5, 2, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Mirchi Bhaji', 'mirchi bajji, chilli pakora, mirchi vada, mirchi bhajji', 'mirchi bajji, chilli pakora, mirchi vada, mirchi bhajji', '1 plate', 120, 233, 5.5, 25, 12.5, 2.4, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Ladi Pav', 'ladi pav, plain pav, pao bread, single pav', 'ladi pav, plain pav, pao bread, single pav', '1 piece', 45, 278, 7.8, 53, 3.6, 2, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Butter Misal Pav', 'butter misal, kolhapuri butter misal pav', 'butter misal, kolhapuri butter misal pav', '1 plate', 300, 195, 6.6, 23.5, 8.2, 3.2, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Dahi Misal Pav', 'dahi misal, curd misal pav', 'dahi misal, curd misal pav', '1 plate', 310, 174, 7, 23.5, 5.8, 3.2, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Usal Pav', 'usal pao, matki usal pav', 'usal pao, matki usal pav', '1 plate', 260, 160, 7.2, 25, 3.5, 4, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Medu Vada Sambar (3 pcs)', 'vada sambar, medhu vada sambar, 3 medu vada', 'vada sambar, medhu vada sambar, 3 medu vada', '3 pieces', 240, 175, 5.8, 23, 6.6, 2.8, 'veg', 'Curated Shop & Cafe', 'regional', 'South India', true),
  ('Idli Sambar (3 pcs)', 'idli sambhar, idly sambar, 3 idli sambar', 'idli sambhar, idly sambar, 3 idli sambar', '3 pieces', 240, 108, 3.6, 20.5, 1.2, 1.8, 'veg', 'Curated Shop & Cafe', 'regional', 'South India', true),
  ('Dal Vada Sambar (3 pcs)', 'masala vada sambar, parippu vada, chana dal vada sambar', 'masala vada sambar, parippu vada, chana dal vada sambar', '3 pieces', 220, 195, 7.5, 22, 8.4, 3.5, 'veg', 'Curated Shop & Cafe', 'regional', 'South India', true),
  ('Sabudana Vada (2 pcs)', 'sago vada, vrat sabudana vada', 'sago vada, vrat sabudana vada', '2 pieces', 100, 295, 3.4, 42, 12.5, 1.5, 'veg', 'Curated Shop & Cafe', 'regional', 'West India', true),
  ('Mango Lassi', 'aam lassi, mango yogurt drink, mango lassi glass', 'aam lassi, mango yogurt drink, mango lassi glass', '1 glass', 250, 94, 3, 14, 2.8, 0.2, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Malai Lassi', 'thick malai lassi, cream lassi, punjabi malai lassi', 'thick malai lassi, cream lassi, punjabi malai lassi', '1 glass', 250, 110, 3.5, 12.5, 5.2, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Dry Fruit Lassi', 'kaju badam lassi, dryfruit lassi, special dry fruit lassi', 'kaju badam lassi, dryfruit lassi, special dry fruit lassi', '1 glass', 250, 118, 4, 13.5, 5.4, 0.4, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Aloo Kulcha', 'potato kulcha, amritsari aloo kulcha', 'potato kulcha, amritsari aloo kulcha', '1 piece', 110, 278, 6.8, 45, 7.6, 2.8, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Aloo Onion Kulcha', 'pyaz aloo kulcha, onion potato kulcha', 'pyaz aloo kulcha, onion potato kulcha', '1 piece', 115, 274, 6.8, 44.5, 7.5, 2.8, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Mix Kulcha', 'mixed veg kulcha, amritsari mix kulcha', 'mixed veg kulcha, amritsari mix kulcha', '1 piece', 120, 280, 7.4, 43, 8.4, 3, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Aloo Gobhi Kulcha', 'gobi aloo kulcha, cauliflower potato kulcha', 'gobi aloo kulcha, cauliflower potato kulcha', '1 piece', 115, 265, 6.8, 43, 7.2, 3, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Paneer Kulcha', 'cottage cheese kulcha, amritsari paneer kulcha', 'cottage cheese kulcha, amritsari paneer kulcha', '1 piece', 125, 296, 10.8, 38, 11, 2.5, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Chur Chur Naan (Aloo)', 'aloo chur chur naan, crushed butter naan', 'aloo chur chur naan, crushed butter naan', '1 piece', 150, 314, 6.6, 42.5, 13.2, 2.6, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Chur Chur Naan (Mix / Paneer)', 'mix chur chur naan, paneer chur chur naan', 'mix chur chur naan, paneer chur chur naan', '1 piece', 160, 325, 9.2, 39.5, 14.6, 2.6, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Cheese Kulcha (Aloo / Paneer)', 'cheese kulcha, aloo cheese kulcha, paneer cheese kulcha', 'cheese kulcha, aloo cheese kulcha, paneer cheese kulcha', '1 piece', 135, 322, 11.4, 36.5, 14.5, 2.2, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Veg Sweet Corn Soup', 'sweet corn soup veg, sweet corn veg soup', 'sweet corn soup veg, sweet corn veg soup', '1 bowl', 250, 46, 1.4, 8.2, 0.8, 0.7, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Chicken Sweet Corn Soup', 'sweet corn chicken soup, chicken corn soup', 'sweet corn chicken soup, chicken corn soup', '1 bowl', 250, 58, 4.2, 7.2, 1.4, 0.5, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Veg Hot & Sour Soup', 'hot and sour soup veg, spicy veg soup', 'hot and sour soup veg, spicy veg soup', '1 bowl', 250, 38, 1.2, 6.5, 0.8, 0.8, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Chicken Hot & Sour Soup', 'hot and sour chicken soup, spicy chicken soup', 'hot and sour chicken soup, spicy chicken soup', '1 bowl', 250, 50, 4, 5.8, 1.2, 0.6, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Cream of Mushroom Soup', 'mushroom soup, creamy mushroom soup', 'mushroom soup, creamy mushroom soup', '1 bowl', 250, 58, 1.8, 6.4, 2.8, 0.6, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Chicken 65', 'chicken 65, chilli chicken 65, spicy fried chicken', 'chicken 65, chilli chicken 65, spicy fried chicken', '6 pieces', 180, 230, 19.5, 8.5, 13, 0.8, 'non_veg', 'Curated Shop & Cafe', 'indian', 'South India', true),
  ('Chicken Lollipop (4 pcs)', 'chicken lollipop, chicken lolipop, drumettes', 'chicken lollipop, chicken lolipop, drumettes', '4 pieces', 180, 256, 17.5, 11, 15.8, 0.5, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Dragon Chicken (6 pcs)', 'dragon chicken, crispy dragon chicken', 'dragon chicken, crispy dragon chicken', '6 pieces', 200, 235, 16.8, 14.5, 12.2, 1, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Fish Finger (6 pcs)', 'fish finger, crispy fish fingers, bhetki fish finger', 'fish finger, crispy fish fingers, bhetki fish finger', '6 pieces', 180, 234, 15.2, 16, 12, 0.8, 'non_veg', 'Curated Shop & Cafe', 'indian', 'East India', true),
  ('Crispy Baby Corn', 'chilli baby corn, crispy corn, crispy baby corn', 'chilli baby corn, crispy corn, crispy baby corn', '1 plate', 180, 214, 4.2, 24, 11.2, 2.2, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Paneer 65', 'paneer 65, spicy fried paneer 65, chilli paneer dry', 'paneer 65, spicy fried paneer 65, chilli paneer dry', '6 pieces', 180, 252, 13.5, 10.5, 17.4, 1, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Chicken Steamed Momo', 'chicken steamed momos, steamed chicken momo, chicken momo', 'chicken steamed momos, steamed chicken momo, chicken momo', '1 plate (6 pcs)', 180, 186, 11.8, 23, 5.2, 1.4, 'non_veg', 'Curated Shop & Cafe', 'regional', 'Northeast India', true),
  ('Chicken Fried Momo', 'fried chicken momos, chicken fried momo, crispy chicken momo', 'fried chicken momos, chicken fried momo, crispy chicken momo', '1 plate (6 pcs)', 190, 258, 10.6, 25, 12.8, 1.2, 'non_veg', 'Curated Shop & Cafe', 'regional', 'Northeast India', true),
  ('Chicken Pan-Fried Momo', 'kothey momo, pan fried chicken momos, schezwan pan fried momo', 'kothey momo, pan fried chicken momos, schezwan pan fried momo', '1 plate (6 pcs)', 200, 230, 10.8, 24, 10, 1.4, 'non_veg', 'Curated Shop & Cafe', 'regional', 'Northeast India', true),
  ('Chicken Tandoori Momo', 'tandoori chicken momos, tandoori momo', 'tandoori chicken momos, tandoori momo', '1 plate (6 pcs)', 210, 240, 11.5, 22.5, 11.5, 1.2, 'non_veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Chicken Cheese Momo', 'cheese chicken momos, chicken cheese momo', 'cheese chicken momos, chicken cheese momo', '1 plate (6 pcs)', 200, 245, 12.2, 22, 12, 1, 'non_veg', 'Curated Shop & Cafe', 'regional', 'Pan-India', true),
  ('Veg / Paneer Steamed Momo', 'veg steamed momos, paneer steamed momo, veg momo', 'veg steamed momos, paneer steamed momo, veg momo', '1 plate (6 pcs)', 180, 172, 6.8, 27, 4, 2, 'veg', 'Curated Shop & Cafe', 'regional', 'Northeast India', true),
  ('Veg / Paneer Fried Momo', 'veg fried momos, paneer fried momo', 'veg fried momos, paneer fried momo', '1 plate (6 pcs)', 190, 248, 6.4, 28.5, 12, 1.8, 'veg', 'Curated Shop & Cafe', 'regional', 'Northeast India', true),
  ('Veg Hakka Chowmein', 'veg chowmein, street hakka noodles, vegetable chowmein', 'veg chowmein, street hakka noodles, vegetable chowmein', '1 plate', 280, 164, 4.2, 24.5, 5.4, 2.2, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Chowmein', 'anda chowmein, egg hakka noodles, egg noodles', 'anda chowmein, egg hakka noodles, egg noodles', '1 plate', 300, 175, 6.4, 23, 6.2, 1.8, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Mixed Chowmein', 'mixed hakka noodles, chicken egg prawn chowmein, mix chowmein', 'mixed hakka noodles, chicken egg prawn chowmein, mix chowmein', '1 plate', 330, 185, 9.8, 21, 6.6, 1.6, 'non_veg', 'Curated Shop & Cafe', 'indian', 'East India', true),
  ('Veg Schezwan Chowmein', 'schezwan veg noodles, veg schezwan chowmein', 'schezwan veg noodles, veg schezwan chowmein', '1 plate', 290, 171, 4.1, 24.8, 6.1, 2.2, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Schezwan Chowmein', 'schezwan egg noodles, egg schezwan chowmein', 'schezwan egg noodles, egg schezwan chowmein', '1 plate', 300, 182, 6.2, 23.2, 6.8, 1.8, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Chicken Schezwan Chowmein', 'schezwan chicken noodles, chicken schezwan chowmein', 'schezwan chicken noodles, chicken schezwan chowmein', '1 plate', 320, 186, 9, 22, 6.8, 1.6, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Veg Red Sauce Pasta (Arrabbiata)', 'red sauce pasta veg, penne arrabbiata veg, tomato pasta', 'red sauce pasta veg, penne arrabbiata veg, tomato pasta', '1 plate', 280, 145, 4.6, 22.5, 4, 2, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Chicken Red Sauce Pasta', 'red sauce chicken pasta, chicken penne arrabbiata', 'red sauce chicken pasta, chicken penne arrabbiata', '1 plate', 300, 155, 8.4, 20.5, 4.4, 1.8, 'non_veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Veg White Sauce Pasta (Alfredo)', 'white sauce pasta veg, creamy alfredo pasta veg, cheesy white pasta', 'white sauce pasta veg, creamy alfredo pasta veg, cheesy white pasta', '1 plate', 280, 188, 5.4, 21, 9.2, 1.5, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Chicken White Sauce Pasta', 'white sauce chicken pasta, chicken alfredo pasta', 'white sauce chicken pasta, chicken alfredo pasta', '1 plate', 300, 195, 8.8, 19.5, 9.4, 1.4, 'non_veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Tandoori Chicken (Quarter / 1 pc)', 'tandoori chicken leg, tanduri chicken, roasted tandoori chicken', 'tandoori chicken leg, tanduri chicken, roasted tandoori chicken', '1 piece', 180, 184, 24.5, 2.8, 8.2, 0.4, 'non_veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Chicken Reshmi Kabab (5 pcs)', 'reshmi kebab, chicken malai reshmi kabab', 'reshmi kebab, chicken malai reshmi kabab', '5 pieces', 180, 198, 22, 3.5, 10.5, 0.4, 'non_veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Tangri Kabab (1 pc)', 'tangdi kabab, chicken drumstick kabab, tangri kebab', 'tangdi kabab, chicken drumstick kabab, tangri kebab', '1 piece', 110, 195, 21, 3, 11, 0.4, 'non_veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Chicken Tikka Kabab (5 pcs)', 'chicken tikka kebab, chicken tikka dry, tandoori chicken tikka', 'chicken tikka kebab, chicken tikka dry, tandoori chicken tikka', '5 pieces', 175, 180, 25, 3.2, 7.4, 0.4, 'non_veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Veg Fried Rice', 'vegetable fried rice, indo chinese veg fried rice', 'vegetable fried rice, indo chinese veg fried rice', '1 plate', 280, 155, 3.4, 25.5, 4.4, 1.6, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Fried Rice', 'anda fried rice, egg fried rice plate', 'anda fried rice, egg fried rice plate', '1 plate', 300, 168, 5.6, 24, 5.4, 1.4, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Chicken Fried Rice', 'chicken fried rice plate, indo chinese chicken rice', 'chicken fried rice plate, indo chinese chicken rice', '1 plate', 320, 175, 8.4, 22.5, 5.6, 1.2, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Mixed Fried Rice', 'mixed fried rice chicken egg prawn, mix fried rice', 'mixed fried rice chicken egg prawn, mix fried rice', '1 plate', 330, 180, 9.2, 22, 6, 1.2, 'non_veg', 'Curated Shop & Cafe', 'indian', 'East India', true),
  ('Special Chicken Biryani', 'special chicken biriyani, dum chicken biryani, kolkata chicken biryani', 'special chicken biriyani, dum chicken biryani, kolkata chicken biryani', '1 plate', 350, 184, 10.8, 21, 6.4, 1.2, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Special Mutton Biryani', 'mutton biriyani, kolkata mutton biryani, dum mutton biryani', 'mutton biriyani, kolkata mutton biryani, dum mutton biryani', '1 plate', 350, 212, 10.5, 20, 9.8, 1, 'non_veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Double Egg Biryani', 'egg biryani, anda biriyani, double egg biriyani', 'egg biryani, anda biriyani, double egg biriyani', '1 plate', 340, 174, 7.2, 22.5, 6.2, 1.2, 'egg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Veg Pulao', 'vegetable pulao, matar pulao, veg pulav', 'vegetable pulao, matar pulao, veg pulav', '1 plate', 250, 154, 3.4, 25, 4.4, 1.6, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Kashmiri Pulao', 'sweet kashmiri pulao, dry fruit pulao, kashmiri pulav', 'sweet kashmiri pulao, dry fruit pulao, kashmiri pulav', '1 plate', 250, 178, 3.6, 26.5, 6.4, 1.4, 'veg', 'Curated Shop & Cafe', 'regional', 'North India', true),
  ('Paneer Butter Masala', 'paneer makhani, butter paneer masala', 'paneer makhani, butter paneer masala', '1 bowl', 200, 218, 8.8, 9.5, 16.2, 1.2, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Mixed Veg Curry', 'mix veg sabzi, mixed vegetable curry, restaurant mix veg', 'mix veg sabzi, mixed vegetable curry, restaurant mix veg', '1 bowl', 200, 118, 3.2, 11.5, 6.4, 2.8, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Egg Tadka', 'dhaba egg tadka, anda dal tadka, dim torka', 'dhaba egg tadka, anda dal tadka, dim torka', '1 bowl', 220, 155, 8.6, 13.2, 7.4, 2.8, 'egg', 'Curated Shop & Cafe', 'regional', 'East India', true),
  ('Paneer Do-Piyaza', 'paneer do pyaza, paneer dopiaza', 'paneer do pyaza, paneer dopiaza', '1 bowl', 200, 188, 9.2, 8.2, 13.2, 1.4, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Shahi Paneer', 'creamy shahi paneer, mughlai shahi paneer', 'creamy shahi paneer, mughlai shahi paneer', '1 bowl', 200, 222, 8.6, 10.5, 16.4, 1.1, 'veg', 'Curated Shop & Cafe', 'indian', 'North India', true),
  ('Black Coffee (No Sugar)', 'filter black coffee, instant black coffee, espresso, black coffee unsweetened', 'filter black coffee, instant black coffee, espresso, black coffee unsweetened', '1 tea cup', 150, 1.3, 0.1, 0.2, 0, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Milk Coffee (Home / Tapri)', 'instant coffee with milk sugar, nescafe milk coffee, bru coffee, hot coffee', 'instant coffee with milk sugar, nescafe milk coffee, bru coffee, hot coffee', '1 tea cup', 150, 57, 2.1, 7.6, 2, 0, 'veg', 'Curated Shop & Cafe', 'indian', 'Pan-India', true),
  ('Cold Coffee (With Milk & Sugar)', 'cafe cold coffee, iced coffee shake, cold coffee', 'cafe cold coffee, iced coffee shake, cold coffee', '1 glass', 250, 86, 3.2, 12.8, 2.5, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Caffè Americano', 'americano, starbucks americano, cafe americano', 'americano, starbucks americano, cafe americano', '1 mug', 250, 4, 0.3, 0.6, 0, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Cappuccino', 'starbucks cappuccino, cafe cappuccino, froth coffee', 'starbucks cappuccino, cafe cappuccino, froth coffee', '1 mug', 250, 42, 3.4, 3.8, 1.5, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Caffè Latte', 'starbucks latte, cafe latte, hot latte', 'starbucks latte, cafe latte, hot latte', '1 mug', 250, 54, 3.6, 4.8, 2.2, 0, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Caffè Mocha', 'chocolate mocha coffee, starbucks mocha, cafe mocha', 'chocolate mocha coffee, starbucks mocha, cafe mocha', '1 tall cup', 350, 83, 3, 10.5, 3.2, 0.4, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Pistachio Latte', 'pistachio cafe latte, starbucks pistachio latte', 'pistachio cafe latte, starbucks pistachio latte', '1 tall cup', 350, 88, 3.2, 11.5, 3.2, 0.3, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Iced Matcha Latte', 'matcha green tea latte, starbucks iced matcha', 'matcha green tea latte, starbucks iced matcha', '1 tall cup', 350, 58, 2.8, 8.2, 1.6, 0.4, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Iced Protein Latte (Vanilla / Caramel)', 'protein coffee latte, vanilla protein latte, caramel protein latte', 'protein coffee latte, vanilla protein latte, caramel protein latte', '1 tall cup', 350, 63, 7.8, 4.8, 1.4, 0.2, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Iced Protein Matcha', 'protein matcha latte, iced protein matcha', 'protein matcha latte, iced protein matcha', '1 tall cup', 350, 60, 7.5, 4.5, 1.2, 0.4, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Frappuccino (Coffee / Java Chip)', 'starbucks frappuccino, blended cold coffee, java chip frappuccino', 'starbucks frappuccino, blended cold coffee, java chip frappuccino', '1 tall cup', 350, 110, 1.6, 16.8, 4, 0.3, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Chocolate Chip Cookie', 'cafe chocochip cookie, bakery cookie, choco chip cookie', 'cafe chocochip cookie, bakery cookie, choco chip cookie', '1 piece', 45, 478, 5.5, 62, 23, 2, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Double Chocolate Brownie', 'chocolate brownie, walnut brownie, cafe brownie', 'chocolate brownie, walnut brownie, cafe brownie', '1 piece', 70, 450, 6, 54, 24, 2.8, 'veg', 'Curated Shop & Cafe', 'western', 'Pan-India', true),
  ('Egg & Cheese Breakfast Sandwich', 'egg cheese sandwich, cafe breakfast sandwich, starbucks egg sandwich', 'egg cheese sandwich, cafe breakfast sandwich, starbucks egg sandwich', '1 piece', 155, 235, 11.5, 23.5, 10.5, 1.5, 'egg', 'Curated Shop & Cafe', 'western', 'Pan-India', true)
) as v(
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
where not exists (
  select 1 from public.foods f where lower(f.name) = lower(v.name)
);
