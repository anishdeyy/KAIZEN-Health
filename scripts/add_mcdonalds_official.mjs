import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "seed_mcdonalds_official.sql");

// Format: [name, serving_label, serving_grams, kcal, protein, carbs, fat, diet_type]
const RAW_MCD_ITEMS = [
  // BURGERS
  ["McAloo Tikki Burger", "1 burger (146g)", 146, 339.52, 8.5, 50.27, 11.31, "veg"],
  ["McVeggie Burger", "1 burger (168g)", 168, 387.88, 10.24, 56.54, 13.83, "veg"],
  ["Veg Surprise Burger", "1 burger (132g)", 132, 313.44, 5.71, 39.84, 14.95, "veg"],
  ["Crispy Veggie Burger", "1 burger (212g)", 212, 482.33, 9.9, 62.37, 19.8, "veg"],
  ["McChicken Burger", "1 burger (173g)", 173, 396.77, 15.66, 47.98, 15.7, "non_veg"],
  ["Veg Maharaja Mac", "1 burger (306g)", 306, 832.67, 24.17, 93.84, 37.94, "veg"],
  ["McSpicy Chicken Burger", "1 burger (186g)", 186, 449.92, 21.46, 46.08, 19.36, "non_veg"],
  ["Chicken McGrill Burger", "1 burger (142g)", 142, 274.17, 13.19, 36.18, 8.52, "non_veg"],
  ["McEgg Burger", "1 burger (115g)", 115, 262.77, 12.0, 31.0, 10.0, "egg"],
  ["McSpicy Paneer Burger", "1 burger (199g)", 199, 646.52, 20.29, 52.33, 39.45, "veg"],
  ["Filet-O-Fish Burger", "1 burger (136g)", 136, 345.11, 15.44, 38.85, 14.16, "non_veg"],
  ["Chicken Maharaja Mac", "1 burger (296g)", 296, 689.12, 34.0, 55.39, 36.69, "non_veg"],
  ["McCrispy Chicken Burger", "1 burger (227g)", 227, 507.72, 22.32, 49.38, 27.65, "non_veg"],
  ["The Cheesy Chicken Burger (McDonald's)", "1 burger (235g)", 235, 496.74, 29.86, 41.7, 22.92, "non_veg"],
  ["The Cheesy Mushroom Burger (McDonald's)", "1 burger (220g)", 220, 778.21, 20.82, 75.34, 44.35, "veg"],
  ["Butter Paneer Grilled Burger (McDonald's)", "1 burger (142g)", 142, 382.26, 12.85, 44.12, 17.15, "veg"],

  // BREAKFAST
  ["Veg McMuffin", "1 muffin (119g)", 119, 303.35, 10.22, 38.86, 11.78, "veg"],
  ["Veg Supreme McMuffin", "1 muffin (140g)", 140, 347.96, 10.5, 40.96, 15.78, "veg"],
  ["McDonald's Hot Cake", "1 serving (102g)", 102, 226.0, 6.0, 34.0, 6.6, "veg"],
  ["McDonald's Hash Brown", "1 piece (64g)", 64, 136.8, 1.93, 15.63, 7.32, "veg"],
  ["Egg & Cheese McMuffin", "1 muffin (112g)", 112, 283.46, 14.05, 28.12, 12.31, "egg"],
  ["Egg & Sausage McMuffin", "1 muffin (157g)", 157, 350.46, 22.46, 28.87, 15.94, "non_veg"],
  ["Sausage McMuffin", "1 muffin (112g)", 112, 281.44, 16.25, 28.62, 10.81, "non_veg"],

  // SNACKS, WRAPS & SIDES
  ["McSpicy Paneer Wrap", "1 wrap (250g)", 250, 674.68, 20.96, 59.27, 39.1, "veg"],
  ["McFlavor Peri Peri Fries", "1 medium (110g)", 110, 289.81, 5.19, 29.98, 15.54, "veg"],
  ["Pizza McPuff", "1 piece (87g)", 87, 225.21, 5.45, 24.79, 11.44, "veg"],
  ["McDonald's Chicken Puff", "1 piece (80g)", 80, 212.6, 5.13, 22.28, 11.44, "non_veg"],
  ["Spicy Chicken Wrap (McDonald's)", "1 wrap (257g)", 257, 567.19, 23.74, 57.06, 26.89, "non_veg"],
  ["Chicken McNuggets (4 pcs)", "4 pieces (64g)", 64, 168.58, 10.03, 10.5, 9.54, "non_veg"],
  ["McDonald's World Famous Fries (Small)", "1 small (77g)", 77, 215.77, 3.38, 27.08, 10.39, "veg"],
  ["Egg McWrap", "1 wrap (132g)", 132, 283.78, 7.34, 29.48, 15.13, "egg"],
  ["Tandoori Chicken McWrap", "1 wrap (137g)", 137, 312.1, 13.6, 30.83, 14.9, "non_veg"],
  ["Aloo Tikki McWrap", "1 wrap (147g)", 147, 386.92, 7.19, 41.94, 21.1, "veg"],

  // DESSERTS
  ["McDonald's Soft Serve Cone", "1 cone (81g)", 81.29, 85.73, 1.99, 15.23, 1.82, "veg"],
  ["Mango McSwirl", "1 cone (91g)", 91, 150.03, 2.6, 19.4, 9.32, "veg"],
  ["Chocolate McSwirl", "1 cone (93g)", 93.29, 160.14, 2.71, 20.92, 7.14, "veg"],
  ["Butterscotch McSwirl", "1 cone (95g)", 94.78, 173.54, 2.82, 22.18, 8.11, "veg"],
  ["Bobaaa Sundae (McDonald's)", "1 cup (115g)", 115, 147.28, 2.6, 27.44, 3.0, "veg"],
  ["Mango Soft Serve Sundae", "1 cup (86g)", 86, 193.73, 3.09, 22.84, 10.0, "veg"],
  ["McDonald's Chocolate Sundae", "1 cup (92g)", 91.79, 121.64, 2.25, 19.11, 4.02, "veg"],
  ["McDonald's Strawberry Sundae", "1 cup (92g)", 91.79, 100.99, 1.54, 19.78, 1.77, "veg"],
  ["McDonald's Chocolate Brownie Sundae", "1 cup (111g)", 110.79, 203.26, 3.2, 35.26, 5.45, "veg"],
  ["McFlurry Oreo", "1 cup (87g)", 86.79, 116.36, 2.05, 18.69, 3.7, "veg"],
  ["McFlurry Choco Crunch", "1 cup (94g)", 94.29, 154.19, 2.62, 23.67, 5.39, "veg"],

  // BEVERAGES & MCCAFE (ml units, NEVER katori)
  ["McDonald's Hot Coffee (Black)", "1 cup (200ml)", 200, 6.8, 0.0, 1.7, 0.0, "veg"],
  ["McDonald's Coca-Cola", "1 medium (394ml)", 394, 151.36, 0.0, 37.84, 0.0, "veg"],
  ["McDonald's Fanta", "1 medium (394ml)", 394, 178.88, 0.0, 44.72, 0.0, "veg"],
  ["McDonald's Sprite", "1 medium (394ml)", 394, 165.12, 0.0, 41.28, 0.0, "veg"],
  ["Bobaaa Sprite", "1 cup (230ml)", 230, 149.52, 0.0, 37.38, 0.0, "veg"],
  ["Bobaaa Blast", "1 cup (230ml)", 230, 180.96, 0.0, 45.1, 0.0, "veg"],
  ["Coca-Cola McFloat", "1 glass (287ml)", 286.79, 138.76, 1.52, 29.22, 1.75, "veg"],
  ["Fanta McFloat", "1 glass (287ml)", 286.79, 151.56, 1.52, 32.42, 1.75, "veg"],
  ["McDonald's Cold Coffee", "1 glass (300ml)", 300, 300.15, 9.75, 40.2, 11.15, "veg"],
  ["Cold Coffee McFloat", "1 glass (270ml)", 270, 270.05, 5.91, 45.44, 7.18, "veg"],
  ["McDonald's Iced Tea", "1 glass (400ml)", 400, 193.7, 0.17, 48.25, 0.0, "veg"],
  ["McDonald's Masala Chai", "1 cup (150ml)", 150, 94.23, 1.37, 18.9, 1.46, "veg"],
  ["Minute Maid Pulpy Orange", "1 bottle (300ml)", 300, 156.0, 0.0, 39.0, 0.0, "veg"],
  ["McDonald's Coke Zero", "1 cup (330ml)", 330, 0.1, 0.0, 0.0, 0.0, "veg"],
  ["McDonald's Chocolate Milk Shake", "1 pack (180ml)", 180, 96.0, 6.53, 16.5, 0.6, "veg"],
  ["McCafe Cappuccino (Regular)", "1 cup (240ml)", 240, 136.39, 7.97, 9.98, 7.18, "veg"],
  ["McCafe Cappuccino (Large)", "1 mug (360ml)", 360, 206.5, 11.81, 15.52, 10.8, "veg"],
  ["McCafe Latte", "1 mug (360ml)", 360, 194.65, 11.09, 15.95, 9.61, "veg"],
  ["McCafe Iced Americano", "1 glass (280ml)", 280, 6.31, 1.02, 0.22, 0.07, "veg"],
  ["McCafe Americano", "1 mug (360ml)", 360, 10.69, 1.84, 0.43, 0.18, "veg"],
  ["McCafe Mocha", "1 mug (360ml)", 360, 331.42, 12.85, 50.08, 8.86, "veg"],
  ["McCafe Espresso", "1 shot (30ml)", 30, 6.38, 0.65, 0.75, 0.09, "veg"],
  ["McCafe Macchiato", "1 cup (120ml)", 120, 44.9, 1.91, 5.05, 1.9, "veg"],
  ["McCafe Velvety Hot Chocolate", "1 cup (180ml)", 180, 454.8, 7.0, 34.8, 31.9, "veg"],
  ["McCafe Cold Coffee Frappe", "1 glass (320ml)", 320, 364.0, 5.5, 55.9, 13.15, "veg"],
  ["McCafe Caramel Frappe", "1 glass (320ml)", 320, 445.38, 4.13, 77.12, 13.38, "veg"],
  ["McCafe Chocolate Shake", "1 glass (300ml)", 300, 467.67, 3.78, 90.66, 9.99, "veg"],
  ["McCafe Strawberry Shake", "1 glass (300ml)", 300, 452.34, 3.57, 94.53, 6.66, "veg"],
  ["McCafe Vanilla Oreo Shake", "1 glass (300ml)", 300, 554.25, 13.29, 85.92, 17.49, "veg"],
  ["McCafe Iced Latte", "1 glass (280ml)", 280, 93.38, 5.15, 7.5, 4.69, "veg"],
  ["McCafe Iced Coffee", "1 glass (300ml)", 300, 228.38, 6.05, 37.7, 6.0, "veg"],
  ["McCafe Watermelon Cooler", "1 glass (320ml)", 320, 112.64, 0.04, 28.0, 0.03, "veg"],
  ["McCafe Peach Iced Tea", "1 glass (320ml)", 320, 157.22, 0.83, 38.4, 0.03, "veg"],
  ["McCafe Skillet Cookies", "1 serving (100g)", 100, 304.88, 4.88, 43.15, 11.98, "veg"],
  ["McCafe Garlic Marinara Toasty", "1 piece (65g)", 65, 213.68, 9.1, 21.88, 9.97, "veg"],
  ["McCafe Butter Croissant", "1 piece (60g)", 60, 267.11, 6.22, 31.36, 12.98, "veg"],
  ["McCafe Strawberry Cheesecake", "1 slice (100g)", 100, 337.27, 4.8, 31.03, 21.55, "veg"],
];

const existing = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const byNameLower = new Map();
let maxId = 0;
for (let i = 0; i < existing.length; i++) {
  byNameLower.set(existing[i].name.trim().toLowerCase(), i);
  if (existing[i].id > maxId) maxId = existing[i].id;
}

let added = 0;
let updated = 0;
const normalizedItems = [];

for (const [name, serving_label, serving_grams, kcal, p, c, f, diet_type] of RAW_MCD_ITEMS) {
  const sg = Number(serving_grams);
  const kcal_100g = Number(((kcal * 100) / sg).toFixed(1));
  const protein_100g = Number(((p * 100) / sg).toFixed(1));
  const carbs_100g = Number(((c * 100) / sg).toFixed(1));
  const fat_100g = Number(((f * 100) / sg).toFixed(1));
  const aliasStr = `${name.toLowerCase()}, mcdonalds ${name.toLowerCase().replace(/\(mcdonald's\)/gi, "").trim()}`;

  const payload = {
    id: 0,
    name,
    local_names: aliasStr,
    aliases: aliasStr,
    serving_label,
    serving_grams: Number(sg.toFixed(1)),
    kcal_100g,
    protein_100g,
    carbs_100g,
    fat_100g,
    fiber_100g: 1.0,
    diet_type,
    source: "McDonald's India Official",
    cuisine: "western",
    region: "Pan-India",
    is_core_offline: true,
  };

  normalizedItems.push(payload);
  const key = name.trim().toLowerCase();
  if (byNameLower.has(key)) {
    const idx = byNameLower.get(key);
    payload.id = existing[idx].id;
    existing[idx] = payload;
    updated++;
  } else {
    maxId += 1;
    payload.id = maxId;
    existing.push(payload);
    byNameLower.set(key, existing.length - 1);
    added++;
  }
}

fs.writeFileSync(jsonPath, JSON.stringify(existing));

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

const updateStmts = normalizedItems.map(
  (it) =>
    `update public.foods set local_names = ${sqlStr(
      it.local_names
    )}, serving_label = ${sqlStr(it.serving_label)}, serving_grams = ${
      it.serving_grams
    }, kcal_100g = ${it.kcal_100g}, protein_100g = ${
      it.protein_100g
    }, carbs_100g = ${it.carbs_100g}, fat_100g = ${
      it.fat_100g
    }, fiber_100g = ${it.fiber_100g}, diet_type = ${sqlStr(
      it.diet_type
    )}, source = ${sqlStr(
      it.source
    )}, is_core_offline = true where lower(name) = lower(${sqlStr(it.name)});`
);

const insertValues = normalizedItems.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(it.diet_type)}, ${sqlStr(
      it.source
    )}, ${sqlStr(it.cuisine)}, ${sqlStr(it.region)}, true)`
);

const sqlContent = `-- KAIZEN: Official McDonald's India (N&E) Complete Menu Seed (${normalizedItems.length} items)
-- Safe & idempotent (uses explicit UPDATE + INSERT ... WHERE NOT EXISTS, NEVER ON CONFLICT)

${updateStmts.join("\n")}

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
${insertValues.join(",\n")}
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
  `Done! McDonald's official items processed: ${normalizedItems.length} (added: ${added}, updated: ${updated}). Total offline catalog: ${existing.length}.`
);
