-- KAIZEN: Supervised 5-Fold CV + Atwater Physics Auto-Repair Updates
-- Safe & idempotent UPDATE statements (never uses ON CONFLICT)

update public.foods set serving_label = '1 cone (91g)', serving_grams = 91, kcal_100g = 190.6, protein_100g = 2.9, carbs_100g = 21.3, fat_100g = 10.2, fiber_100g = 1 where lower(name) = lower('Mango McSwirl');
