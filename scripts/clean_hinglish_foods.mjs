import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const JSON_PATH = path.join(ROOT, "public", "data", "indian_foods.json");
const SQL_PATH = path.join(ROOT, "supabase", "clean_hinglish_foods.sql");

function sqlStr(val) {
  if (val === null || val === undefined) return "null";
  return `'${String(val).replace(/'/g, "''")}'`;
}

function atwaterKcal(p, c, f, fib = 0) {
  return Math.round((4 * p + 4 * c + 9 * f + 2 * fib) * 10) / 10;
}

const IFCT_FISH_RENAMES = {
  "Chappal (IFCT)": { name: "Chappal Fish (Indian Halibut)", aliases: "indian halibut, chappal fish, seer, halibut" },
  "Betki (IFCT)": { name: "Bhetki Fish (Asian Sea Bass)", aliases: "bhetki, vetki, betki, barramundi, sea bass" },
  "Catla (IFCT)": { name: "Katla / Catla Fish", aliases: "katla, catla, bengali fish, freshwater carp" },
  "Rohu (IFCT)": { name: "Rohu / Rui Fish", aliases: "rohu, rui, carp fish, bengali fish" },
  "Hilsa (IFCT)": { name: "Hilsa / Ilish Fish", aliases: "hilsa, ilish, macher" },
  "Pangas (IFCT)": { name: "Pangas Fish (Basa)", aliases: "pangas, basa, pangasius, fish fillet" },
  "Vanjaram (IFCT)": { name: "Vanjaram / Surmai Fish (Kingfish)", aliases: "vanjaram, surmai, kingfish, seer fish, neymeen" },
  "Karimeen (IFCT)": { name: "Karimeen Fish (Pearl Spot)", aliases: "karimeen, pearl spot, kerala fish" },
  "Tilapia (IFCT)": { name: "Tilapia Fish", aliases: "tilapia, jalebi fish" },
  "Rani (IFCT)": { name: "Rani Fish (Pink Perch)", aliases: "rani fish, pink perch, kilimeen" },
  "Mullet (IFCT)": { name: "Mullet Fish (Parshe / Boi)", aliases: "mullet, parshe, boi fish" },
  "Mural (IFCT)": { name: "Mural Fish (Garfish)", aliases: "mural, garfish, needlefish" },
  "Padayappa (IFCT)": { name: "Padayappa Fish (Coastal Marine Fish)", aliases: "padayappa, sea fish" },
  "Xiphinis (IFCT)": { name: "Swordfish (Xiphinis)", aliases: "swordfish, xiphinis, sea fish" },
  "Freshwater Eel (IFCT)": { name: "Freshwater Eel Fish", aliases: "eel fish, bam fish, kuchia" },
  "Piranha (IFCT)": { name: "Piranha Fish", aliases: "piranha fish" },
  "Shark (IFCT)": { name: "Shark Meat (Mori Fish)", aliases: "shark, mori fish, sravu" },
  "Stingray (IFCT)": { name: "Stingray Fish (Sankush)", aliases: "stingray, sankush fish, thirukkai" },
  "Silver carp (IFCT)": { name: "Silver Carp Fish", aliases: "silver carp, fish" },
  "Black snapper (IFCT)": { name: "Black Snapper Fish", aliases: "black snapper, snapper fish" },
  "Red snapper (IFCT)": { name: "Red Snapper Fish", aliases: "red snapper, Rane fish" },
  "Allathi (IFCT)": { name: "Allathi Fish (Sea Fish)", aliases: "allathi, sea fish" },
  "Aluva (IFCT)": { name: "Aluva Fish (Marine Fish)", aliases: "aluva fish, marine fish" },
  "Bommuralu (IFCT)": { name: "Bommuralu Fish", aliases: "bommuralu, freshwater fish" },
  "Chakla (IFCT)": { name: "Chakla Fish", aliases: "chakla fish" },
  "Chelu (IFCT)": { name: "Chelu Fish (Catfish)", aliases: "chelu fish, catfish" },
  "Chembali (IFCT)": { name: "Chembali Fish (Snapper)", aliases: "chembali fish, red snapper" },
  "Gobro (IFCT)": { name: "Gobro Fish", aliases: "gobro fish" },
  "Jallal (IFCT)": { name: "Jallal Fish", aliases: "jallal fish" },
  "Kadali (IFCT)": { name: "Kadali Fish", aliases: "kadali fish" },
  "Kalamaara (IFCT)": { name: "Kalamaara Fish", aliases: "kalamaara fish" },
  "Kalava (IFCT)": { name: "Kalava Fish (Grouper)", aliases: "kalava fish, grouper, reef cod" },
  "Kanamayya (IFCT)": { name: "Kanamayya Fish", aliases: "kanamayya fish" },
  "Kiriyan (IFCT)": { name: "Kiriyan Fish", aliases: "kiriyan fish" },
  "Korka (IFCT)": { name: "Korka Fish", aliases: "korka fish" },
  "Maagaa (IFCT)": { name: "Maagaa Fish", aliases: "maagaa fish" },
  "Matha (IFCT)": { name: "Matha Fish", aliases: "matha fish" },
  "Narba (IFCT)": { name: "Narba Fish", aliases: "narba fish" },
  "Paarai (IFCT)": { name: "Paarai Fish (Trevally)", aliases: "paarai fish, trevally" },
  "Pambada (IFCT)": { name: "Pambada Fish", aliases: "pambada fish" },
  "Pandukopa (IFCT)": { name: "Pandukopa Fish (Bhetki)", aliases: "pandukopa, bhetki, sea bass" },
  "Parava (IFCT)": { name: "Parava Fish", aliases: "parava fish" },
  "Parcus (IFCT)": { name: "Parcus Fish", aliases: "parcus fish" },
  "Perinkilichai (IFCT)": { name: "Perinkilichai Fish", aliases: "perinkilichai fish" },
  "Phopat (IFCT)": { name: "Phopat Fish", aliases: "phopat fish" },
  "Pranel (IFCT)": { name: "Pranel Fish", aliases: "pranel fish" },
  "Sadaya (IFCT)": { name: "Sadaya Fish", aliases: "sadaya fish" },
  "Sangada (IFCT)": { name: "Sangada Fish", aliases: "sangada fish" },
  "Shelavu (IFCT)": { name: "Shelavu Fish", aliases: "shelavu fish" },
  "Silan (IFCT)": { name: "Silan Fish", aliases: "silan fish" },
  "Tarlava (IFCT)": { name: "Tarlava Fish", aliases: "tarlava fish" },
  "Tholam (IFCT)": { name: "Tholam Fish", aliases: "tholam fish" },
  "Valava (IFCT)": { name: "Valava Fish (Ribbon Fish)", aliases: "valava fish, ribbon fish" },
  "Vora (IFCT)": { name: "Vora Fish", aliases: "vora fish" },
};

const HINGLISH_ALIAS_ENRICHMENTS = {
  "Bhindi Masala (Okra / Ladyfinger)": "bhindi, bhindi sabzi, bhindi ki sabji, okra, ladyfinger, bhindi fry",
  "Aloo Matar": "aloo matar, aloo matar sabzi, matar aloo, aalu matar sabji",
  "Lauki / Ghiya Sabzi (Bottle Gourd)": "lauki, ghiya, lauki sabzi, ghiya ki sabji, doodhi, bottle gourd",
  "Baingan Bharta": "baingan bharta, begun bharta, baingan ki sabzi, roasted eggplant",
  "Mix Veg Sabzi": "mix veg, mix veg sabzi, mixed vegetable sabji, subji",
  "Moong Dal (Yellow Split Lentil)": "moong dal, mung dal, yellow dal, moong dal tadka, peeli dal",
  "Masoor Dal (Red Lentil)": "masoor dal, red lentil dal, laal dal, masoor tadka",
  "Plain Curd": "dahi, curd, plain curd, yogurt, dahi bowl",
  "Kanda Poha (Flattened Rice)": "poha, kanda poha, batata poha, chira poha, pohe",
  "Vegetable Upma (Uppittu)": "upma, suji upma, rava upma, uppittu",
  "Whole Wheat Roti (Phulka / Chapati / Ruti)": "gehu roti, tawa phulka, dry roti, atta chapati",
};

const RAW_HINGLISH_STAPLES = [
  {
    name: "Roti / Chapati (Plain Tawa)",
    local_names: "roti, phulka, chapati, fulka, tawa roti, gehu roti",
    aliases: "roti, phulka, chapati, fulka, tawa roti, ruti, wheat roti, atta roti",
    serving_label: "1 medium roti",
    serving_grams: 40,
    protein_100g: 9.0,
    carbs_100g: 48.0,
    fat_100g: 3.7,
    fiber_100g: 7.0,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Aloo Gobi Sabzi",
    local_names: "gobi aalu sabji, gobhi ki sabji, aloo gobhi, phulkopi",
    aliases: "aloo gobi, gobi aloo, gobi aalu sabji, gobhi ki sabji, aloo gobhi, phulkopi sabzi",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 2.5,
    carbs_100g: 13.0,
    fat_100g: 4.5,
    fiber_100g: 2.6,
    diet_type: "veg",
    cuisine: "indian",
    region: "North India",
    source: "Curated Hinglish",
  },
  {
    name: "Yeast Protein (SuperYou / Nutritional)",
    local_names: "yeast protein, yest protein, superyou, fermented yeast protein",
    aliases: "yeast protein, yest protein, superyou, fermented yeast protein, vegan whey",
    serving_label: "1 scoop (33g)",
    serving_grams: 33,
    protein_100g: 72.7,
    carbs_100g: 10.0,
    fat_100g: 2.5,
    fiber_100g: 4.0,
    diet_type: "veg",
    cuisine: "supplement",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Aloo Jeera",
    local_names: "jeera aloo, aloo jeera, aalu jeera sabzi, cumin potato",
    aliases: "aloo jeera, jeera aloo, aalu jeera, jeera aalu sabji",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 2.4,
    carbs_100g: 20.0,
    fat_100g: 5.5,
    fiber_100g: 2.5,
    diet_type: "veg",
    cuisine: "indian",
    region: "North India",
    source: "Curated Hinglish",
  },
  {
    name: "Toor Dal / Arhar Dal",
    local_names: "toor dal, arhar dal, tuvar dal, yellow dal tadka, ghar ki dal",
    aliases: "toor dal, arhar dal, tuvar dal, ghar ki dal, plain dal",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 5.2,
    carbs_100g: 13.5,
    fat_100g: 2.6,
    fiber_100g: 3.0,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Plain Steamed Rice (Chawal / Bhaat)",
    local_names: "chawal, bhaat, sada chawal, steamed rice, boiled rice",
    aliases: "rice, chawal, bhaat, plain rice, white rice, sada chawal",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 2.7,
    carbs_100g: 28.0,
    fat_100g: 0.3,
    fiber_100g: 0.4,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Bhindi Sabzi (Okra)",
    local_names: "bhindi ki sabji, bhindi sabzi, bhindi fry, ladyfinger sabzi",
    aliases: "bhindi, bhindi sabzi, bhindi ki sabji, okra sabzi",
    serving_label: "1 katori",
    serving_grams: 130,
    protein_100g: 2.4,
    carbs_100g: 9.0,
    fat_100g: 5.2,
    fiber_100g: 3.2,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Aloo Matar Sabzi",
    local_names: "aloo matar sabzi, aalu matar, matar aloo ki sabji",
    aliases: "aloo matar, aalu matar, matar aloo sabzi, pea potato curry",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 3.2,
    carbs_100g: 14.5,
    fat_100g: 3.8,
    fiber_100g: 3.0,
    diet_type: "veg",
    cuisine: "indian",
    region: "North India",
    source: "Curated Hinglish",
  },
  {
    name: "Dahi / Plain Curd",
    local_names: "dahi, plain dahi, curd, ghar ka dahi, yogurt",
    aliases: "dahi, curd, plain curd, yogurt",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 3.5,
    carbs_100g: 4.5,
    fat_100g: 3.6,
    fiber_100g: 0.0,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Poha (Kanda / Batata Poha)",
    local_names: "poha, pohe, kanda poha, batata poha, chira poha",
    aliases: "poha, pohe, kanda poha, batata poha",
    serving_label: "1 plate",
    serving_grams: 180,
    protein_100g: 2.9,
    carbs_100g: 25.5,
    fat_100g: 3.6,
    fiber_100g: 1.8,
    diet_type: "veg",
    cuisine: "indian",
    region: "West India",
    source: "Curated Hinglish",
  },
  {
    name: "Upma (Suji / Rava Upma)",
    local_names: "upma, suji upma, rava upma, uppittu",
    aliases: "upma, suji upma, rava upma",
    serving_label: "1 bowl",
    serving_grams: 180,
    protein_100g: 3.6,
    carbs_100g: 22.0,
    fat_100g: 4.2,
    fiber_100g: 1.5,
    diet_type: "veg",
    cuisine: "indian",
    region: "South India",
    source: "Curated Hinglish",
  },
  {
    name: "Moong Dal (Home Style)",
    local_names: "moong dal, peeli dal, mung dal, yellow dal",
    aliases: "moong dal, mung dal, yellow dal, peeli dal",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 5.5,
    carbs_100g: 13.0,
    fat_100g: 2.2,
    fiber_100g: 2.8,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
  {
    name: "Masoor Dal (Home Style)",
    local_names: "masoor dal, laal dal, red lentil dal",
    aliases: "masoor dal, laal dal, red dal",
    serving_label: "1 katori",
    serving_grams: 150,
    protein_100g: 5.4,
    carbs_100g: 13.2,
    fat_100g: 2.2,
    fiber_100g: 2.6,
    diet_type: "veg",
    cuisine: "indian",
    region: "Pan-India",
    source: "Curated Hinglish",
  },
];

function main() {
  const foods = JSON.parse(fs.readFileSync(JSON_PATH, "utf8"));
  const updateStatements = [];
  let fixedIfctDiet = 0;
  let renamedCount = 0;
  let aliasEnriched = 0;

  for (const item of foods) {
    const src = String(item.source || "");
    const oldName = String(item.name || "");

    // 1. Fix misclassified IFCT fish/poultry/meat rows (carbs <= 1, fiber == 0, protein >= 12)
    if (
      src.includes("IFCT") &&
      item.diet_type === "veg" &&
      Number(item.carbs_100g || 0) <= 1 &&
      Number(item.fiber_100g || 0) === 0 &&
      Number(item.protein_100g || 0) >= 12
    ) {
      item.diet_type = "non_veg";
      fixedIfctDiet++;
      updateStatements.push(
        `update public.foods set diet_type = 'non_veg' where lower(name) = lower(${sqlStr(oldName)});`
      );
    }

    // 2. Rename confusing IFCT raw names (especially "Chappal (IFCT)")
    if (IFCT_FISH_RENAMES[oldName]) {
      const target = IFCT_FISH_RENAMES[oldName];
      item.name = target.name;
      item.local_names = target.aliases;
      item.aliases = target.aliases;
      item.diet_type = "non_veg";
      item.cuisine = "regional";
      renamedCount++;
      updateStatements.push(
        `update public.foods set name = ${sqlStr(target.name)}, local_names = ${sqlStr(target.aliases)}, aliases = ${sqlStr(target.aliases)}, diet_type = 'non_veg', cuisine = 'regional' where lower(name) = lower(${sqlStr(oldName)}) and not exists (select 1 from public.foods x where lower(x.name) = lower(${sqlStr(target.name)}));`
      );
    }

    // 3. Enrich everyday Hinglish aliases
    if (HINGLISH_ALIAS_ENRICHMENTS[oldName]) {
      const extraAlias = HINGLISH_ALIAS_ENRICHMENTS[oldName];
      const mergedAliases = [item.aliases, item.local_names, extraAlias]
        .filter(Boolean)
        .join(", ");
      item.aliases = extraAlias;
      item.local_names = extraAlias;
      aliasEnriched++;
      updateStatements.push(
        `update public.foods set local_names = ${sqlStr(extraAlias)}, aliases = ${sqlStr(extraAlias)} where lower(name) = lower(${sqlStr(oldName)});`
      );
      void mergedAliases;
    }
  }

  // Deduplicate existing names before inserting staples
  const existingMap = new Map(foods.map((f) => [String(f.name).toLowerCase(), f]));
  let maxId = foods.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
  const insertedStaples = [];

  for (const s of RAW_HINGLISH_STAPLES) {
    const kcal = atwaterKcal(s.protein_100g, s.carbs_100g, s.fat_100g, s.fiber_100g);
    const existing = existingMap.get(s.name.toLowerCase());
    if (existing) {
      existing.local_names = s.local_names;
      existing.aliases = s.aliases;
      existing.serving_label = s.serving_label;
      existing.serving_grams = s.serving_grams;
      existing.kcal_100g = kcal;
      existing.protein_100g = s.protein_100g;
      existing.carbs_100g = s.carbs_100g;
      existing.fat_100g = s.fat_100g;
      existing.fiber_100g = s.fiber_100g;
      existing.source = s.source;
      existing.cuisine = s.cuisine;
      existing.region = s.region;
    } else {
      maxId++;
      const row = {
        id: maxId,
        name: s.name,
        local_names: s.local_names,
        aliases: s.aliases,
        serving_label: s.serving_label,
        serving_grams: s.serving_grams,
        kcal_100g: kcal,
        protein_100g: s.protein_100g,
        carbs_100g: s.carbs_100g,
        fat_100g: s.fat_100g,
        fiber_100g: s.fiber_100g,
        diet_type: s.diet_type,
        source: s.source,
        cuisine: s.cuisine,
        region: s.region,
        is_core_offline: true,
      };
      foods.push(row);
      existingMap.set(s.name.toLowerCase(), row);
      insertedStaples.push(row);
    }
  }

  fs.writeFileSync(JSON_PATH, JSON.stringify(foods), "utf8");

  const sqlParts = [
    "-- KAIZEN v3.0: Hinglish Food Cleanup, Non-Veg Classification Fix & Search Ranking Upgrade",
    "-- Safe & idempotent: uses UPDATE + INSERT ... WHERE NOT EXISTS (never ON CONFLICT)",
    "",
    "-- 1. Upgrade search_foods_v2 so Curated Hinglish staples & whole-word matches rank at the top",
    `create or replace function public.search_foods_v2(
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
      regexp_replace(trim(coalesce(q, '')), '([.*+?^$(){}|[\\]\\\\])', '\\\\\\1', 'g') as esc_q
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
      when f.source = 'Curated Hinglish' and cq.esc_q <> '' and (f.name ~* ('\\m' || cq.esc_q) or coalesce(f.aliases, '') ~* ('\\m' || cq.esc_q)) then 1
      when cq.esc_q <> '' and f.name ~* ('^' || cq.esc_q) then 2
      when cq.esc_q <> '' and f.name ~* ('\\m' || cq.esc_q || '\\M') then 3
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\\m' || cq.esc_q || '\\M') then 4
      when cq.esc_q <> '' and f.name ~* ('\\m' || cq.esc_q) then 5
      when cq.esc_q <> '' and (coalesce(f.local_names, '') || ' ' || coalesce(f.aliases, '')) ~* ('\\m' || cq.esc_q) then 6
      when coalesce(f.is_core_offline, true) then 7
      else 8
    end,
    similarity(f.name, cq.raw_q) desc,
    f.id asc
  limit least(greatest(max_results, 1), 60);
$$;`,
    "",
    "-- 2. Fix misclassified IFCT fish/meat diet types, confusing names (e.g. Chappal), and Hinglish aliases",
    ...updateStatements,
    "",
    "-- 3. Insert Hinglish everyday staples safely (no ON CONFLICT)",
    `insert into public.foods (
  name, local_names, aliases, serving_label, serving_grams,
  kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g,
  diet_type, source, cuisine, region, is_core_offline
)
select
  v.name, v.local_names, v.aliases, v.serving_label, v.serving_grams,
  v.kcal_100g, v.protein_100g, v.carbs_100g, v.fat_100g, v.fiber_100g,
  v.diet_type, v.source, v.cuisine, v.region, v.is_core_offline
from (
  values`,
    RAW_HINGLISH_STAPLES.map((s) => {
      const kcal = atwaterKcal(s.protein_100g, s.carbs_100g, s.fat_100g, s.fiber_100g);
      return `    (${sqlStr(s.name)}, ${sqlStr(s.local_names)}, ${sqlStr(s.aliases)}, ${sqlStr(s.serving_label)}, ${s.serving_grams}, ${kcal}, ${s.protein_100g}, ${s.carbs_100g}, ${s.fat_100g}, ${s.fiber_100g}, ${sqlStr(s.diet_type)}, ${sqlStr(s.source)}, ${sqlStr(s.cuisine)}, ${sqlStr(s.region)}, true)`;
    }).join(",\n"),
    `) as v(
  name, local_names, aliases, serving_label, serving_grams,
  kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g,
  diet_type, source, cuisine, region, is_core_offline
)
where not exists (
  select 1 from public.foods f where lower(f.name) = lower(v.name)
);`,
    "",
  ];

  fs.writeFileSync(SQL_PATH, sqlParts.join("\n"), "utf8");
  console.log(
    `Done! Fixed IFCT non_veg: ${fixedIfctDiet}, Renamed IFCT fish: ${renamedCount}, Enriched aliases: ${aliasEnriched}, Added Hinglish staples: ${insertedStaples.length}. Total catalog: ${foods.length}`
  );
}

main();
