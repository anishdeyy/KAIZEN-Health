import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "fix_egg_and_portion_accuracy.sql");

const existing = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

let fixedRows = 0;

for (const row of existing) {
  const lower = (row.name || "").toLowerCase();

  // Fix Plain omelette/omlet and Masala omelette rows cleanly to home-cooked 1-egg calibration
  if (
    lower === "plain omelette/omlet" ||
    lower === "masala omelette" ||
    lower === "masala omelette/omlet"
  ) {
    row.serving_label = "1 egg omelette";
    row.serving_grams = 60;
    row.kcal_100g = 158;
    row.protein_100g = 11.0;
    row.carbs_100g = 1.5;
    row.fat_100g = 11.5;
    row.fiber_100g = 0.2;
    row.diet_type = "egg";
    row.is_core_offline = true;
    fixedRows++;
  } else if (
    (lower.includes("omelette") || lower.includes("omlet")) &&
    row.diet_type !== "veg" &&
    (row.kcal_100g > 210 ||
      (row.serving_grams > 100 &&
        /1\s*(?:egg|large egg|piece|omelette\b)/i.test(row.serving_label || "") &&
        !/2\s*egg/i.test(`${row.name} ${row.serving_label || ""}`)))
  ) {
    row.serving_label = "1 egg omelette";
    row.serving_grams = 60;
    row.kcal_100g = 158;
    row.protein_100g = 11.0;
    row.carbs_100g = 1.5;
    row.fat_100g = 11.5;
    row.fiber_100g = 0.2;
    row.is_core_offline = true;
    fixedRows++;
  } else if (lower === "boiled egg (ubla anda)") {
    row.serving_label = "1 egg";
    row.serving_grams = 50;
    row.kcal_100g = 155;
    row.protein_100g = 12.6;
    row.carbs_100g = 1.1;
    row.fat_100g = 10.6;
    row.fiber_100g = 0;
    row.diet_type = "egg";
    row.is_core_offline = true;
    fixedRows++;
  }
}

const CANONICAL_EGG_ENTRIES = [
  {
    name: "Egg Omelette (1 Egg, Home Style)",
    local_names: "1 egg omelette, plain omelette, home omelette, omlet, anda omelette",
    serving_label: "1 egg",
    serving_grams: 60,
    kcal_100g: 158,
    protein_100g: 11.0,
    carbs_100g: 1.5,
    fat_100g: 11.5,
    fiber_100g: 0.2,
    diet_type: "egg",
    cuisine: "indian",
    region: "Pan-India",
  },
  {
    name: "Egg Omelette (2 Eggs, Home Style)",
    local_names: "2 egg omelette, double egg omelette, masala omelette, omlet, anda omelette",
    serving_label: "1 omelette / 2 eggs",
    serving_grams: 120,
    kcal_100g: 158,
    protein_100g: 11.0,
    carbs_100g: 1.5,
    fat_100g: 11.5,
    fiber_100g: 0.2,
    diet_type: "egg",
    cuisine: "indian",
    region: "Pan-India",
  },
  {
    name: "Boiled Egg (Whole)",
    local_names: "boiled egg, ubla anda, dim seddho, whole boiled egg, hard boiled egg",
    serving_label: "1 egg",
    serving_grams: 50,
    kcal_100g: 155,
    protein_100g: 12.6,
    carbs_100g: 1.1,
    fat_100g: 10.6,
    fiber_100g: 0,
    diet_type: "egg",
    cuisine: "indian",
    region: "Pan-India",
  },
  {
    name: "Boiled Egg White",
    local_names: "egg white, boiled egg white, anda white, dim sada ongsho",
    serving_label: "1 egg white",
    serving_grams: 33,
    kcal_100g: 52,
    protein_100g: 10.9,
    carbs_100g: 0.7,
    fat_100g: 0.2,
    fiber_100g: 0,
    diet_type: "egg",
    cuisine: "indian",
    region: "Pan-India",
  },
  {
    name: "Egg Bhurji (2 Eggs)",
    local_names: "anda bhurji, egg bhurji, scrambled eggs indian style, dim bhurji",
    serving_label: "1 serving",
    serving_grams: 120,
    kcal_100g: 165,
    protein_100g: 10.8,
    carbs_100g: 2.5,
    fat_100g: 11.7,
    fiber_100g: 0.4,
    diet_type: "egg",
    cuisine: "indian",
    region: "Pan-India",
  },
];

const byNameLower = new Map();
let maxId = 0;
for (let i = 0; i < existing.length; i++) {
  byNameLower.set(existing[i].name.trim().toLowerCase(), i);
  if (existing[i].id > maxId) maxId = existing[i].id;
}

let addedCount = 0;
let updatedCount = 0;

for (const entry of CANONICAL_EGG_ENTRIES) {
  const key = entry.name.trim().toLowerCase();
  const payload = {
    id: 0,
    name: entry.name,
    local_names: entry.local_names,
    aliases: entry.local_names,
    serving_label: entry.serving_label,
    serving_grams: entry.serving_grams,
    kcal_100g: entry.kcal_100g,
    protein_100g: entry.protein_100g,
    carbs_100g: entry.carbs_100g,
    fat_100g: entry.fat_100g,
    fiber_100g: entry.fiber_100g,
    diet_type: entry.diet_type,
    source: "Curated Shop & Cafe",
    cuisine: entry.cuisine,
    region: entry.region,
    is_core_offline: true,
  };

  if (byNameLower.has(key)) {
    const idx = byNameLower.get(key);
    payload.id = existing[idx].id;
    existing[idx] = payload;
    updatedCount++;
  } else {
    maxId += 1;
    payload.id = maxId;
    existing.push(payload);
    byNameLower.set(key, existing.length - 1);
    addedCount++;
  }
}

fs.writeFileSync(jsonPath, JSON.stringify(existing));

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

const sqlValues = CANONICAL_EGG_ENTRIES.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(
      it.diet_type
    )}, 'Curated Shop & Cafe', ${sqlStr(it.cuisine)}, ${sqlStr(
      it.region
    )}, true)`
);

const sqlContent = `-- KAIZEN: Fix Omelette / Egg Calorie & Portion Accuracy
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
${sqlValues.join(",\n")}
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
`;

fs.writeFileSync(sqlPath, sqlContent, "utf8");
console.log(
  `Done! Fixed ${fixedRows} existing egg/omelette rows, added ${addedCount}, updated ${updatedCount} canonical egg entries. Total catalog: ${existing.length}.`
);
