import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "seed_qsr_fastfood.sql");

function atwaterItem(
  name,
  local_names,
  serving_label,
  serving_grams,
  protein_100g,
  carbs_100g,
  fat_100g,
  fiber_100g,
  diet_type,
  source,
  cuisine = "western"
) {
  const kcal_100g = Number(
    (
      4 * protein_100g +
      4 * carbs_100g +
      9 * fat_100g +
      2 * fiber_100g
    ).toFixed(1)
  );
  return {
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
    region: "Pan-India",
  };
}

function exactKcalItem(
  name,
  local_names,
  serving_label,
  serving_grams,
  kcal_100g,
  protein_100g,
  fat_100g,
  fiber_100g,
  diet_type,
  source
) {
  // Derive carbs_100g deterministically so Atwater physics matches official kcal_100g cleanly
  const carbs_100g = Math.max(
    1,
    Number(
      (
        (kcal_100g - 4 * protein_100g - 9 * fat_100g - 2 * fiber_100g) /
        4
      ).toFixed(1)
    )
  );
  return {
    name,
    local_names,
    serving_label,
    serving_grams,
    kcal_100g: Number(kcal_100g.toFixed(1)),
    protein_100g,
    carbs_100g,
    fat_100g,
    fiber_100g,
    diet_type,
    source,
    cuisine: "western",
    region: "Pan-India",
  };
}

const QSR_ITEMS = [
  // === DOMINO'S INDIA ===
  // Veg Pizzas (1 slice / 85g)
  atwaterItem("Domino's Margherita", "dominos margherita pizza, classic cheese pizza", "1 slice (85g)", 85, 11.2, 33.5, 10.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Double Cheese Margherita", "dominos double cheese pizza, extra cheese margherita", "1 slice (85g)", 85, 12.8, 31.0, 12.6, 1.6, "veg", "Domino's India"),
  atwaterItem("Domino's Farmhouse", "dominos farmhouse pizza, onion capsicum tomato mushroom pizza", "1 slice (85g)", 85, 10.4, 31.5, 9.8, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Peppy Paneer", "dominos peppy paneer pizza, capsicum red paprika paneer", "1 slice (85g)", 85, 11.8, 30.0, 11.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Indi Tandoori Paneer", "dominos tandoori paneer pizza, mint mayo paneer pizza", "1 slice (85g)", 85, 12.0, 29.5, 11.8, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Paneer Makhani", "dominos paneer makhani pizza", "1 slice (85g)", 85, 11.6, 30.5, 11.6, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Mexican Green Wave", "dominos mexican green wave pizza, jalapeno pizza", "1 slice (85g)", 85, 10.2, 31.5, 9.6, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Veggie Paradise", "dominos veggie paradise pizza, corn olives capsicum", "1 slice (85g)", 85, 10.4, 32.0, 9.8, 2.0, "veg", "Domino's India"),
  atwaterItem("Domino's Deluxe Veggie", "dominos deluxe veggie pizza, mushroom paneer corn", "1 slice (85g)", 85, 10.8, 30.5, 10.2, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Veg Extravaganza", "dominos veg extravaganza pizza, loaded veg pizza", "1 slice (85g)", 85, 10.6, 30.0, 10.8, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Cheese N Corn", "dominos cheese and corn pizza", "1 slice (85g)", 85, 10.8, 34.0, 10.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Golden Corn", "dominos pizza mania golden corn", "1 slice (85g)", 85, 9.8, 35.0, 9.2, 1.9, "veg", "Domino's India"),
  atwaterItem("Domino's Cheese N Tomato", "dominos cheese and tomato pizza mania", "1 slice (85g)", 85, 9.8, 33.5, 9.4, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Fresh Veggie", "dominos fresh veggie pizza, onion capsicum pizza", "1 slice (85g)", 85, 10.0, 32.5, 9.4, 2.0, "veg", "Domino's India"),
  atwaterItem("Domino's Achari Do Pyaza", "dominos achari do pyaza paneer pizza", "1 slice (85g)", 85, 10.8, 31.0, 10.4, 1.9, "veg", "Domino's India"),
  atwaterItem("Domino's Paneer & Onion", "dominos pizza mania paneer onion", "1 slice (85g)", 85, 11.0, 31.5, 10.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Veg Loaded", "dominos pizza mania veg loaded", "1 slice (85g)", 85, 9.8, 32.5, 9.8, 2.0, "veg", "Domino's India"),
  atwaterItem("Domino's Schezwan Paneer", "dominos schezwan paneer pizza", "1 slice (85g)", 85, 11.4, 30.5, 11.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's 4 Cheese Pizza", "dominos four cheese pizza", "1 slice (85g)", 85, 13.4, 29.5, 13.8, 1.4, "veg", "Domino's India"),
  atwaterItem("Domino's Cheese Dominator", "dominos cheese dominator pizza", "1 slice (85g)", 85, 13.6, 29.0, 14.2, 1.4, "veg", "Domino's India"),

  // Non-Veg Pizzas (1 slice / 85g)
  atwaterItem("Domino's Chicken Sausage", "dominos chicken sausage pizza", "1 slice (85g)", 85, 12.2, 30.5, 10.8, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Pepper Barbeque Chicken", "dominos pepper bbq chicken pizza", "1 slice (85g)", 85, 13.4, 29.5, 10.4, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Pepperoni", "dominos pepperoni pizza", "1 slice (85g)", 85, 13.8, 28.5, 12.6, 1.5, "non_veg", "Domino's India"),
  atwaterItem("Domino's Indi Chicken Tikka", "dominos indi chicken tikka pizza", "1 slice (85g)", 85, 13.6, 29.0, 10.8, 1.7, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Dominator", "dominos chicken dominator pizza, 5 chicken toppings", "1 slice (85g)", 85, 14.8, 27.5, 12.2, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Non-Veg Supreme", "dominos non veg supreme pizza", "1 slice (85g)", 85, 13.4, 28.5, 11.2, 1.8, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Fiesta", "dominos chicken fiesta pizza", "1 slice (85g)", 85, 13.2, 29.0, 10.6, 1.7, "non_veg", "Domino's India"),
  atwaterItem("Domino's Spiced Double Chicken", "dominos spiced double chicken pizza", "1 slice (85g)", 85, 14.2, 28.5, 11.4, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Golden Delight", "dominos chicken golden delight pizza", "1 slice (85g)", 85, 13.4, 29.5, 11.0, 1.7, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Keema Do Pyaza", "dominos chicken keema do pyaza pizza", "1 slice (85g)", 85, 13.6, 29.0, 11.4, 1.7, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Maximus", "dominos chicken maximus pizza", "1 slice (85g)", 85, 14.5, 28.0, 11.8, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Non-Veg Loaded", "dominos pizza mania non veg loaded", "1 slice (85g)", 85, 12.8, 30.0, 11.2, 1.6, "non_veg", "Domino's India"),

  // Domino's Sides & Desserts
  atwaterItem("Domino's Garlic Breadsticks", "dominos classic garlic bread", "2 pieces (60g)", 60, 8.2, 46.5, 11.8, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Stuffed Garlic Bread", "dominos cheese corn jalapeno stuffed garlic bread", "2 pieces (90g)", 90, 10.6, 36.5, 14.2, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Paneer Tikka Stuffed Garlic Bread", "dominos paneer stuffed garlic bread", "2 pieces (95g)", 95, 11.4, 34.5, 14.6, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Veg Zingy Parcel", "dominos veg parcel, zingy veg parcel", "1 piece (75g)", 75, 8.6, 35.0, 11.4, 1.8, "veg", "Domino's India"),
  atwaterItem("Domino's Chicken Zingy Parcel", "dominos chicken parcel, zingy chicken parcel", "1 piece (75g)", 75, 11.2, 32.5, 11.8, 1.6, "non_veg", "Domino's India"),
  atwaterItem("Domino's Veg Taco Mexicana", "dominos veg taco mexicana", "1 piece (115g)", 115, 7.6, 31.5, 11.2, 2.4, "veg", "Domino's India"),
  atwaterItem("Domino's Chicken Taco Mexicana", "dominos chicken taco mexicana", "1 piece (120g)", 120, 11.4, 28.5, 11.8, 2.0, "non_veg", "Domino's India"),
  atwaterItem("Domino's Veg Burger Pizza", "dominos classic veg burger pizza", "1 piece (135g)", 135, 9.2, 33.0, 10.6, 2.0, "veg", "Domino's India"),
  atwaterItem("Domino's Non-Veg Burger Pizza", "dominos chicken burger pizza", "1 piece (145g)", 145, 12.2, 30.5, 11.4, 1.8, "non_veg", "Domino's India"),
  atwaterItem("Domino's Roasted Chicken Wings", "dominos peri peri roasted chicken wings", "4 pieces (150g)", 150, 19.5, 3.8, 12.6, 0.4, "non_veg", "Domino's India"),
  atwaterItem("Domino's Chicken Meatballs", "dominos peri peri chicken meatballs", "5 pieces (125g)", 125, 17.8, 8.5, 11.6, 0.5, "non_veg", "Domino's India"),
  atwaterItem("Domino's Potato Cheese Shots", "dominos cheesy potato nuggets", "6 pieces (120g)", 120, 6.2, 34.0, 15.8, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Creamy Tomato Pasta (Veg)", "dominos veg creamy tomato pasta", "1 bowl (200g)", 200, 5.4, 21.5, 7.6, 1.6, "veg", "Domino's India"),
  atwaterItem("Domino's Creamy Tomato Pasta (Non-Veg)", "dominos chicken creamy tomato pasta", "1 bowl (200g)", 200, 8.8, 19.5, 8.0, 1.4, "non_veg", "Domino's India"),
  atwaterItem("Domino's Tikka Masala Pasta (Veg)", "dominos veg tikka masala pasta", "1 bowl (200g)", 200, 5.8, 21.0, 7.4, 1.6, "veg", "Domino's India"),
  atwaterItem("Domino's Tikka Masala Pasta (Non-Veg)", "dominos chicken tikka masala pasta", "1 bowl (200g)", 200, 9.2, 19.0, 7.8, 1.4, "non_veg", "Domino's India"),
  atwaterItem("Domino's Choco Lava Cake", "choco lava cake, molten chocolate cake", "1 piece (95g)", 95, 5.6, 48.0, 18.2, 2.2, "veg", "Domino's India"),
  atwaterItem("Domino's Red Velvet Lava Cake", "red velvet molten cake", "1 piece (95g)", 95, 5.4, 49.0, 17.6, 1.4, "veg", "Domino's India"),
  atwaterItem("Domino's Butterscotch Mousse Cake", "butterscotch mousse cup", "1 cup (90g)", 90, 3.8, 36.0, 14.8, 0.4, "veg", "Domino's India"),
  atwaterItem("Domino's Brownie Fantasy", "fudge chocolate brownie fantasy", "1 piece (95g)", 95, 5.8, 52.0, 21.0, 2.4, "veg", "Domino's India"),

  // === PIZZA HUT INDIA (Official menu kcal/100g, 1 slice / 90g) ===
  exactKcalItem("Pizza Hut Margherita", "pizza hut classic margherita", "1 slice (90g)", 90, 292, 11.5, 11.2, 1.8, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Schezwan Margherita", "pizza hut schezwan margherita", "1 slice (90g)", 90, 300, 11.2, 11.8, 1.8, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Corn & Cheese", "pizza hut sweet corn and cheese", "1 slice (90g)", 90, 320, 11.4, 12.6, 1.9, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Veggie Feast", "pizza hut veggie feast", "1 slice (90g)", 90, 265, 10.2, 9.4, 2.2, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Spiced Paneer", "pizza hut spiced paneer", "1 slice (90g)", 90, 276, 11.6, 10.6, 1.9, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Mexican Fiesta", "pizza hut mexican fiesta", "1 slice (90g)", 90, 266, 10.2, 9.6, 2.1, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Tandoori Paneer", "pizza hut tandoori paneer", "1 slice (90g)", 90, 335, 12.6, 14.4, 1.8, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Country Feast", "pizza hut country feast", "1 slice (90g)", 90, 244, 9.6, 8.2, 2.2, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Bold BBQ Veggies", "pizza hut bold bbq veggies", "1 slice (90g)", 90, 242, 9.4, 8.0, 2.2, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Ultimate Tandoori Veggie", "pizza hut ultimate tandoori veggie", "1 slice (90g)", 90, 314, 11.6, 12.8, 2.0, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Veggie Supreme", "pizza hut veggie supreme", "1 slice (90g)", 90, 254, 10.4, 9.0, 2.2, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Awesome American Cheesy", "pizza hut awesome american cheesy", "1 slice (90g)", 90, 290, 11.8, 11.6, 1.6, "veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Mazedar Makhni Paneer", "pizza hut mazedar makhni paneer", "1 slice (90g)", 90, 288, 11.6, 11.8, 1.8, "veg", "Pizza Hut India"),

  exactKcalItem("Pizza Hut Chicken Sausage", "pizza hut chicken sausage", "1 slice (90g)", 90, 310, 12.8, 12.6, 1.6, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Sausage & Sweet Corn", "pizza hut chicken sausage sweet corn", "1 slice (90g)", 90, 277, 11.8, 10.2, 1.8, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Sizzling Schezwan Chicken", "pizza hut sizzling schezwan chicken", "1 slice (90g)", 90, 277, 12.4, 10.6, 1.6, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Dhabe Da Keema", "pizza hut dhabe da keema chicken", "1 slice (90g)", 90, 270, 12.6, 10.4, 1.7, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Chicken Pepperoni", "pizza hut chicken pepperoni", "1 slice (90g)", 90, 301, 13.4, 12.8, 1.5, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Chicken Tikka", "pizza hut chicken tikka", "1 slice (90g)", 90, 275, 13.2, 10.4, 1.6, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Murg Malai Chicken", "pizza hut murg malai chicken", "1 slice (90g)", 90, 269, 12.8, 10.8, 1.5, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Awesome American Cheesy Chicken", "pizza hut awesome american cheesy chicken", "1 slice (90g)", 90, 297, 13.2, 12.2, 1.5, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Chicken Supreme", "pizza hut chicken supreme", "1 slice (90g)", 90, 273, 13.0, 10.4, 1.7, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Chicken Tikka Supreme", "pizza hut chicken tikka supreme", "1 slice (90g)", 90, 267, 13.2, 10.0, 1.7, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Nawabi Murg Makhni", "pizza hut nawabi murg makhni", "1 slice (90g)", 90, 252, 12.4, 9.6, 1.6, "non_veg", "Pizza Hut India"),
  exactKcalItem("Pizza Hut Triple Chicken Feast", "pizza hut triple chicken feast", "1 slice (90g)", 90, 262, 13.6, 9.8, 1.6, "non_veg", "Pizza Hut India"),

  // === MCDONALD'S INDIA ===
  atwaterItem("Chicken Kebab Burger", "mcdonalds chicken kebab burger", "1 burger (140g)", 140, 10.2, 26.5, 7.8, 1.6, "non_veg", "McDonald's India"),
  atwaterItem("BigSpicy Paneer Wrap", "mcdonalds big spicy paneer wrap", "1 wrap (250g)", 250, 8.4, 23.7, 15.6, 2.0, "veg", "McDonald's India"),
  atwaterItem("BigSpicy Chicken Wrap", "mcdonalds big spicy chicken wrap", "1 wrap (257g)", 257, 9.2, 22.2, 10.5, 1.8, "non_veg", "McDonald's India"),
  atwaterItem("Dosa Masala Brioche", "mcdonalds dosa masala brioche burger", "1 burger (145g)", 145, 5.4, 34.0, 9.8, 2.0, "veg", "McDonald's India"),
  atwaterItem("Chicken McNuggets (6 pcs)", "mcdonalds 6 piece chicken mcnuggets", "6 pieces (100g)", 100, 15.6, 16.4, 14.9, 0.8, "non_veg", "McDonald's India"),
  atwaterItem("Piri Piri Fries", "mcdonalds peri peri medium fries", "1 medium (115g)", 115, 4.7, 27.2, 14.1, 3.2, "veg", "McDonald's India"),
  atwaterItem("McDonald's Soft Serve Hot Fudge", "mcdonalds hot fudge sundae soft serve", "1 cup (110g)", 110, 2.6, 24.5, 5.8, 0.4, "veg", "McDonald's India"),

  // === BURGER KING INDIA (Official per-burger calories) ===
  exactKcalItem("BK Veggie Burger", "burger king crispy veg burger", "1 burger (145g)", 145, Number(((353 * 100) / 145).toFixed(1)), 5.8, 9.2, 2.0, "veg", "Burger King India"),
  exactKcalItem("BK Chicken Burger", "burger king crispy chicken burger", "1 burger (165g)", 165, Number(((415 * 100) / 165).toFixed(1)), 9.8, 10.4, 1.5, "non_veg", "Burger King India"),
  exactKcalItem("BK Deluxe Cheese Burger", "burger king veg whopper deluxe cheese burger", "1 burger (245g)", 245, Number(((765 * 100) / 245).toFixed(1)), 9.6, 17.8, 1.8, "veg", "Burger King India"),
  exactKcalItem("BK Deluxe Paneer Burger", "burger king paneer royale deluxe burger", "1 burger (210g)", 210, Number(((621 * 100) / 210).toFixed(1)), 9.8, 15.6, 1.6, "veg", "Burger King India"),
  exactKcalItem("BK Deluxe Chicken Burger", "burger king chicken tandoor grill deluxe burger", "1 burger (175g)", 175, Number(((434 * 100) / 175).toFixed(1)), 12.2, 10.2, 1.5, "non_veg", "Burger King India"),

  // === KFC INDIA ===
  atwaterItem("KFC Hot & Crispy Chicken", "kfc fried chicken piece, hot and crispy chicken", "1 piece (110g)", 110, 19.2, 11.4, 14.8, 0.5, "non_veg", "KFC India"),
  atwaterItem("KFC Hot Wings", "kfc spicy hot wings 4 pcs", "4 pieces (140g)", 140, 17.8, 11.2, 16.2, 0.4, "non_veg", "KFC India"),
  atwaterItem("KFC Boneless Chicken Strips", "kfc crispy boneless chicken strips 3 pcs", "3 pieces (105g)", 105, 19.6, 14.2, 11.6, 0.6, "non_veg", "KFC India"),
  atwaterItem("KFC Chicken Popcorn", "kfc regular popcorn chicken", "1 regular (110g)", 110, 16.8, 17.2, 13.8, 0.6, "non_veg", "KFC India"),
  atwaterItem("KFC Chicken Rice Bowl", "kfc classic chicken rice bowl", "1 bowl (300g)", 300, 7.6, 21.5, 5.6, 1.2, "non_veg", "KFC India"),
  atwaterItem("KFC Popcorn Rice Bowl", "kfc crispy popcorn chicken rice bowl", "1 bowl (320g)", 320, 7.2, 22.8, 6.2, 1.2, "non_veg", "KFC India"),
  atwaterItem("KFC Chizza", "kfc all chicken no crust pizza chizza", "1 serving (220g)", 220, 17.4, 10.6, 14.2, 0.8, "non_veg", "KFC India"),
  atwaterItem("KFC Classic Zinger Burger", "kfc zinger burger, classic chicken zinger", "1 burger (185g)", 185, 13.6, 23.5, 11.8, 1.5, "non_veg", "KFC India"),
  atwaterItem("KFC Tandoori Zinger Burger", "kfc tandoori zinger burger", "1 burger (195g)", 195, 13.2, 23.0, 12.2, 1.5, "non_veg", "KFC India"),
  atwaterItem("KFC Chipotle Fried Chicken", "kfc peri peri chipotle fried chicken", "1 piece (115g)", 115, 18.8, 11.8, 14.6, 0.5, "non_veg", "KFC India"),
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

for (const row of QSR_ITEMS) {
  const key = row.name.trim().toLowerCase();
  const payload = {
    id: 0,
    name: row.name,
    local_names: row.local_names,
    aliases: row.local_names,
    serving_label: row.serving_label,
    serving_grams: row.serving_grams,
    kcal_100g: row.kcal_100g,
    protein_100g: row.protein_100g,
    carbs_100g: row.carbs_100g,
    fat_100g: row.fat_100g,
    fiber_100g: row.fiber_100g,
    diet_type: row.diet_type,
    source: row.source,
    cuisine: row.cuisine,
    region: row.region,
    is_core_offline: true,
  };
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

const sqlValues = QSR_ITEMS.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(it.diet_type)}, ${sqlStr(
      it.source
    )}, ${sqlStr(it.cuisine)}, ${sqlStr(it.region)}, true)`
);

const sqlContent = `-- KAIZEN: India QSR & Fast Food Catalog (Domino's, Pizza Hut, McDonald's, Burger King, KFC)
-- Safe & idempotent (uses WHERE NOT EXISTS, never ON CONFLICT)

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
  `Done! QSR Fast Food added: ${added}, updated: ${updated}. Total offline catalog: ${existing.length}.`
);
