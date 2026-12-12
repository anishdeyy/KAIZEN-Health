import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "seed_restaurant_menus.sql");

function item(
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
  cuisine = "indian",
  region = "Pan-India"
) {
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
    source: "Curated Restaurant Menu",
    cuisine,
    region,
  };
}

const RESTAURANT_ITEMS = [
  // === 1. CHICKEN GRAVIES & KABABS ===
  item("Chicken Curry", "home chicken curry, indian murgh curry, chicken gravy", "1 bowl (200g)", 200, 148, 13.5, 4.2, 8.6, 0.8, "non_veg"),
  item("Butter Chicken (Murgh Makhani)", "murgh makhani, chicken makhani, butter chicken gravy", "1 bowl (200g)", 200, 198, 12.8, 7.5, 13.2, 0.9, "non_veg", "indian", "North India"),
  item("Chicken Tikka Masala", "murgh tikka masala, roasted chicken curry", "1 bowl (200g)", 200, 186, 13.8, 6.8, 11.4, 0.9, "non_veg", "indian", "North India"),
  item("Chicken Korma", "mughlai chicken korma, shahi murgh korma", "1 bowl (200g)", 200, 212, 12.4, 6.4, 15.2, 0.8, "non_veg", "indian", "North India"),
  item("Chicken Saagwala", "palak chicken, chicken saag, spinach chicken curry", "1 bowl (200g)", 200, 156, 14.2, 4.8, 8.8, 1.4, "non_veg", "indian", "North India"),
  item("Chicken Vindaloo", "goan chicken vindaloo, spicy tangy chicken curry", "1 bowl (200g)", 200, 168, 13.5, 5.4, 10.2, 0.9, "non_veg", "regional", "West India"),
  item("Chicken Rogan Josh", "kashmiri chicken rogan josh, spicy red chicken curry", "1 bowl (200g)", 200, 182, 13.6, 4.5, 12.0, 0.8, "non_veg", "regional", "North India"),
  item("Chicken Chettinad", "madras chicken chettinad, pepper coconut chicken curry", "1 bowl (200g)", 200, 178, 14.0, 5.2, 11.2, 1.2, "non_veg", "regional", "South India"),
  item("Chicken Dhansak", "parsi chicken dhansak, lentil chicken curry", "1 bowl (200g)", 200, 164, 12.6, 10.2, 7.8, 2.2, "non_veg", "regional", "West India"),
  item("Chicken Do Pyaza", "chicken dopiaza, onion chicken masala", "1 bowl (200g)", 200, 174, 13.8, 6.4, 10.4, 1.0, "non_veg"),
  item("Chicken Jalfrezi", "bell pepper chicken jalfrezi, stir fried chicken curry", "1 bowl (200g)", 200, 158, 13.6, 6.2, 8.6, 1.4, "non_veg"),
  item("Chicken Kadai", "kadai chicken, karahi chicken, spicy capsicum chicken", "1 bowl (200g)", 200, 184, 14.2, 5.5, 11.6, 1.0, "non_veg"),
  item("Chicken Shahi Korma", "rich cashew cream chicken korma, shahi murgh", "1 bowl (200g)", 200, 224, 12.2, 7.2, 16.2, 0.8, "non_veg", "indian", "North India"),
  item("Chicken Malai Curry", "malai chicken, malai murgh, creamy white chicken curry", "1 bowl (200g)", 200, 215, 13.0, 5.6, 15.6, 0.6, "non_veg", "indian", "North India"),
  item("Chicken Malai Tikka", "malai chicken tikka, malai kabab, creamy grilled chicken tikka", "4 pieces (160g)", 160, 206, 20.5, 3.2, 12.4, 0.4, "non_veg", "indian", "North India"),
  item("Murg Musallam", "murgh musallam, mughlai roast chicken curry", "1 bowl (200g)", 200, 218, 13.4, 6.0, 15.6, 0.8, "non_veg", "indian", "North India"),
  item("Chicken Hara Bhara", "green masala chicken, coriander mint chicken curry", "1 bowl (200g)", 200, 162, 14.0, 4.8, 9.5, 1.2, "non_veg"),
  item("Chicken Methi", "methi murgh, fenugreek chicken curry", "1 bowl (200g)", 200, 166, 14.2, 4.6, 9.8, 1.3, "non_veg"),
  item("Chicken Kolhapuri", "spicy kolhapuri chicken curry, red masala chicken", "1 bowl (200g)", 200, 192, 13.8, 5.8, 12.6, 1.2, "non_veg", "regional", "West India"),
  item("Guntur Chicken", "andhra guntur chilli chicken, spicy dry chicken", "1 serving (180g)", 180, 198, 18.2, 4.8, 11.8, 1.0, "non_veg", "regional", "South India"),
  item("Kadai Chicken Fry", "dry kadai chicken, pepper chicken roast", "1 serving (180g)", 180, 214, 18.8, 5.2, 13.2, 0.9, "non_veg"),
  item("Chicken Lollipop", "chicken lolipop, drumettes", "4 pieces (180g)", 180, 256, 17.5, 11.0, 15.8, 0.5, "non_veg"),
  item("Chicken Chatpat", "tangy chatpata chicken masala", "1 bowl (200g)", 200, 182, 14.0, 6.2, 11.2, 0.9, "non_veg"),
  item("Double Dum Chicken", "dum ka murgh, slow cooked chicken curry", "1 bowl (200g)", 200, 205, 13.6, 5.8, 14.0, 0.8, "non_veg"),
  item("Chicken Hyderabadi", "hyderabadi murgh masala, spicy green red chicken", "1 bowl (200g)", 200, 195, 13.8, 5.6, 13.0, 1.0, "non_veg", "regional", "South India"),
  item("Chicken Kalimirch", "kali mirch chicken, black pepper creamy chicken", "1 bowl (200g)", 200, 196, 14.4, 4.8, 13.2, 0.6, "non_veg", "indian", "North India"),
  item("Chicken Patiala", "patiala shahi chicken, rich punjabi chicken", "1 bowl (200g)", 200, 210, 13.4, 6.4, 14.6, 0.8, "non_veg", "regional", "North India"),
  item("Chicken Bulbul", "mughlai chicken bulbul masala", "1 bowl (200g)", 200, 194, 13.2, 6.2, 13.0, 0.8, "non_veg"),
  item("Chicken Afghani", "afghani murgh, creamy white grilled chicken gravy", "1 bowl (200g)", 200, 216, 13.8, 4.8, 15.8, 0.6, "non_veg", "indian", "North India"),
  item("Chicken Mughlai", "mughlai murgh, rich egg almond chicken curry", "1 bowl (200g)", 200, 218, 13.6, 5.8, 15.6, 0.7, "non_veg", "indian", "North India"),
  item("Chicken Shalimar", "shalimar chicken masala", "1 bowl (200g)", 200, 192, 13.4, 6.0, 12.8, 0.8, "non_veg"),
  item("Chicken Adraki", "adraki murgh, ginger garlic chicken curry", "1 bowl (200g)", 200, 172, 14.2, 5.0, 10.6, 0.9, "non_veg"),
  item("Chicken Pakizahi", "pakeezah chicken curry, mughlai chicken", "1 bowl (200g)", 200, 202, 13.2, 6.2, 13.8, 0.8, "non_veg"),
  item("Chicken Baghdadi", "baghdadi murgh masala", "1 bowl (200g)", 200, 198, 13.5, 5.8, 13.4, 0.8, "non_veg"),
  item("Chicken Rashida", "rashida chicken curry", "1 bowl (200g)", 200, 188, 13.4, 5.6, 12.4, 0.8, "non_veg"),
  item("Chicken Punjabi", "punjabi dhaba chicken curry", "1 bowl (200g)", 200, 186, 14.0, 5.4, 12.0, 0.9, "non_veg", "regional", "North India"),
  item("Chicken Irani", "irani murgh masala", "1 bowl (200g)", 200, 194, 13.5, 6.0, 12.8, 0.8, "non_veg"),
  item("Chicken Pepper Masala", "cheesy pepper chicken roast, black pepper chicken masala", "1 bowl (200g)", 200, 178, 15.2, 4.6, 10.8, 0.8, "non_veg"),

  // === 2. PANEER, CHEESE & LENTILS ===
  item("Palak Paneer", "spinach cottage cheese curry, saag paneer", "1 bowl (200g)", 200, 168, 8.4, 6.8, 12.0, 2.2, "veg", "indian", "North India"),
  item("Paneer Pudina Masala", "mint paneer curry, pudina paneer", "1 bowl (200g)", 200, 182, 8.8, 7.2, 13.0, 1.4, "veg"),
  item("Paneer Bell Pepper Bhurji", "paneer capsicum bhurji, scrambled paneer", "1 bowl (200g)", 200, 194, 10.2, 6.5, 14.2, 1.4, "veg"),
  item("Paneer Khumb Bahar (Paneer Mushroom)", "paneer mushroom masala, matar mushroom paneer", "1 bowl (200g)", 200, 186, 8.6, 7.6, 13.4, 1.6, "veg"),
  item("Matar Methi Paneer Masala", "methi matar paneer, fenugreek peas paneer", "1 bowl (200g)", 200, 188, 8.6, 8.8, 13.2, 2.0, "veg"),
  item("Methi Paneer Chaman", "kashmiri methi chaman, fenugreek paneer gravy", "1 bowl (200g)", 200, 176, 8.8, 6.8, 12.8, 1.8, "veg", "regional", "North India"),
  item("Paneer Korma", "shahi white paneer korma", "1 bowl (200g)", 200, 214, 8.4, 9.2, 16.0, 1.0, "veg"),
  item("Kesari Paneer", "saffron creamy paneer curry", "1 bowl (200g)", 200, 218, 8.5, 9.6, 16.2, 1.0, "veg"),
  item("Paneer Begum Bahar", "mughlai stuffed paneer gravy", "1 bowl (200g)", 200, 212, 8.6, 9.0, 15.8, 1.1, "veg"),
  item("Cheese Butter Masala", "cheese makhani, creamy tomato cheese curry", "1 bowl (200g)", 200, 236, 9.2, 9.8, 18.0, 0.8, "veg"),
  item("Cheese Angoori", "kaju cheese angoori curry, rich cheese kofta", "1 bowl (200g)", 200, 242, 8.8, 11.2, 18.2, 0.8, "veg"),
  item("Paneer Moily", "kerala coconut milk paneer molee, paneer moilee", "1 bowl (200g)", 200, 184, 8.2, 7.4, 13.6, 1.2, "veg", "regional", "South India"),

  item("Dal Fry", "yellow dal fry, restaurant toor dal fry", "1 bowl (200g)", 200, 114, 5.6, 14.8, 3.6, 3.0, "veg"),
  item("Dal Kolhapuri", "spicy kolhapuri dal tadka", "1 bowl (200g)", 200, 122, 5.8, 14.6, 4.4, 3.2, "veg", "regional", "West India"),
  item("Dal Palak", "spinach lentil curry, palak dal", "1 bowl (200g)", 200, 102, 5.6, 13.2, 3.0, 3.2, "veg"),
  item("Pakodey Wali Dahi Kadhi (Kadhi Pakora)", "dahi kadhi pakora, punjabi besan kadhi", "1 bowl (200g)", 200, 128, 3.8, 11.5, 7.4, 1.4, "veg", "regional", "North India"),

  // === 3. ROTI, NAAN & PARATHAS (1 piece) ===
  item("Plain Kulcha", "tandoori plain kulcha", "1 piece (80g)", 80, 290, 8.0, 51.0, 5.8, 2.4, "veg"),
  item("Laccha Paratha", "lachha paratha, flaky layered wheat paratha", "1 piece (85g)", 85, 336, 7.6, 46.5, 13.2, 4.2, "veg", "indian", "North India"),
  item("Methi Roti", "fenugreek wheat roti, methi tandoori roti", "1 piece (45g)", 45, 282, 9.2, 52.0, 4.0, 6.8, "veg"),
  item("Pudina Paratha", "mint layered paratha, pudina lachha paratha", "1 piece (80g)", 80, 326, 7.6, 47.0, 12.0, 4.4, "veg"),
  item("Roomali Roti", "rumali roti, thin handkerchief roti", "1 piece (60g)", 60, 268, 7.8, 52.0, 3.0, 2.2, "veg"),
  item("Garlic Naan", "butter garlic naan, tandoori garlic naan", "1 piece (90g)", 90, 324, 7.8, 49.0, 10.8, 2.2, "veg"),
  item("Cheese Naan", "cheese stuffed tandoori naan", "1 piece (110g)", 110, 342, 10.2, 44.0, 14.0, 2.0, "veg"),
  item("Cheese Garlic / Chilli Naan", "cheese garlic naan, cheese chilli naan", "1 piece (115g)", 115, 346, 10.4, 43.5, 14.5, 2.0, "veg"),
  item("Stuffed Paratha / Kulcha", "aloo mix stuffed kulcha, stuffed tandoori paratha", "1 piece (120g)", 120, 272, 6.8, 43.0, 8.0, 3.2, "veg"),
  item("Paneer Paratha / Kulcha", "paneer stuffed kulcha, dhaba paneer paratha", "1 piece (130g)", 130, 286, 10.6, 36.0, 11.2, 2.8, "veg"),

  // === 4. RICE & BIRYANI (veg) ===
  item("Steam Rice", "plain steamed rice, sada chawal", "1 plate (250g)", 250, 130, 2.7, 28.2, 0.3, 0.4, "veg"),
  item("Masala Rice", "spiced masala bhat, restaurant masala rice", "1 plate (250g)", 250, 156, 3.2, 26.8, 4.0, 1.4, "veg"),
  item("Green Peas Pulao", "matar pulao, peas pilaf", "1 plate (250g)", 250, 152, 3.8, 25.5, 3.8, 1.8, "veg"),
  item("Dal Khichdi", "restaurant dal khichdi tadka, moong toor khichdi", "1 bowl (200g)", 200, 126, 4.4, 19.2, 3.4, 1.8, "veg"),
  item("Vegetable Khichdi", "veg masala khichdi, mix veg khichdi", "1 bowl (200g)", 200, 122, 3.8, 19.5, 3.2, 2.0, "veg"),
  item("Palak Khichdi", "spinach dal khichdi, lasooni palak khichdi", "1 bowl (200g)", 200, 118, 4.2, 18.2, 3.0, 2.2, "veg"),
  item("Vegetable Pulao", "mixed veg pulao, veg pilaf", "1 plate (250g)", 250, 154, 3.4, 25.0, 4.4, 1.6, "veg"),
  item("Paneer Kesari Pulao", "saffron paneer pulao, shahi paneer pulao", "1 plate (250g)", 250, 178, 5.4, 23.5, 6.8, 1.2, "veg"),
  item("Vegetable Biryani", "veg dum biryani, subz biryani", "1 plate (250g)", 250, 158, 3.8, 24.5, 4.8, 1.8, "veg"),
  item("Hyderabadi Veg Biryani", "spicy hyderabadi vegetable dum biryani", "1 plate (250g)", 250, 166, 3.9, 24.8, 5.4, 1.8, "veg", "regional", "South India"),
  item("Mushroom Biryani", "button mushroom dum biryani", "1 plate (250g)", 250, 156, 4.4, 23.8, 4.6, 1.8, "veg"),
  item("Paneer Tikka Biryani", "tandoori paneer dum biryani", "1 plate (250g)", 250, 188, 7.4, 22.0, 7.6, 1.4, "veg"),

  // === 5. INDO-CHINESE MAIN COURSE, RICE & NOODLES (veg) ===
  item("Vegetable Manchurian Gravy", "veg manchurian with gravy, indo chinese manchurian", "1 bowl (220g)", 220, 138, 3.0, 17.5, 6.2, 1.8, "veg"),
  item("Veg Thai Green Curry", "thai green curry vegetables coconut milk", "1 bowl (220g)", 220, 146, 2.6, 9.8, 10.6, 2.0, "veg", "western"),
  item("Veg Thai Red Curry", "thai red curry vegetables coconut milk", "1 bowl (220g)", 220, 148, 2.6, 10.2, 10.8, 2.0, "veg", "western"),
  item("Veg Schezwan Pepper Sauce", "exotic veg in schezwan pepper sauce", "1 bowl (220g)", 220, 126, 2.8, 13.5, 6.6, 2.0, "veg"),
  item("Veg Hot Garlic Sauce", "vegetables in hot garlic sauce", "1 bowl (220g)", 220, 118, 2.6, 13.2, 5.8, 2.0, "veg"),
  item("Baby Corn & Mushroom in Hunan Sauce", "babycorn mushroom hunan gravy", "1 bowl (220g)", 220, 122, 3.2, 12.8, 6.2, 2.2, "veg"),
  item("Chilli Mushroom (Mushroom in Chilli Sauce)", "chilli mushroom gravy, spicy mushroom manchurian", "1 bowl (220g)", 220, 134, 3.6, 13.5, 7.2, 1.8, "veg"),
  item("Mushroom Black Bean Sauce", "mushroom in black bean gravy", "1 bowl (220g)", 220, 124, 3.8, 12.2, 6.6, 2.0, "veg"),
  item("Chilli Paneer Gravy (Paneer Chilli Sauce)", "chilli paneer gravy, paneer in chilli sauce", "1 bowl (220g)", 220, 206, 9.8, 11.4, 13.4, 1.2, "veg"),
  item("Paneer in Red Thai Curry", "cottage cheese thai red curry", "1 bowl (220g)", 220, 214, 8.8, 9.8, 15.6, 1.4, "veg", "western"),
  item("Paneer in Hunan Sauce", "cottage cheese hunan gravy", "1 bowl (220g)", 220, 198, 9.6, 11.0, 12.8, 1.2, "veg"),
  item("Paneer in Hot Garlic Sauce", "paneer hot garlic gravy", "1 bowl (220g)", 220, 196, 9.6, 11.2, 12.6, 1.2, "veg"),
  item("Paneer in Black Bean Sauce", "paneer black bean gravy", "1 bowl (220g)", 220, 194, 9.8, 10.4, 12.6, 1.4, "veg"),
  item("Paneer Burnt Chilli Sauce", "burnt chilli paneer gravy", "1 bowl (220g)", 220, 202, 9.6, 10.8, 13.2, 1.2, "veg"),
  item("Tofu Manchurian / Chilli Gravy", "chilli tofu gravy, tofu manchurian sauce", "1 bowl (220g)", 220, 138, 8.6, 10.2, 6.8, 1.6, "veg"),

  item("Mushroom Fried Rice", "mushroom garlic fried rice", "1 plate (280g)", 280, 156, 3.8, 24.8, 4.6, 1.8, "veg"),
  item("Veg Burnt Ginger / Garlic Fried Rice", "burnt garlic fried rice, ginger garlic rice", "1 plate (280g)", 280, 162, 3.4, 25.5, 5.2, 1.5, "veg"),
  item("Corn & Bell Pepper Fried Rice", "sweet corn capsicum fried rice", "1 plate (280g)", 280, 158, 3.6, 25.8, 4.6, 1.8, "veg"),
  item("Veg Schezwan Fried Rice", "spicy schezwan veg fried rice", "1 plate (280g)", 280, 168, 3.5, 25.2, 5.8, 1.7, "veg"),
  item("Mushroom Schezwan Rice", "mushroom schezwan fried rice", "1 plate (280g)", 280, 166, 3.9, 24.4, 5.6, 1.8, "veg"),
  item("Veg Malaysian Rice", "malaysian fried rice veg", "1 plate (280g)", 280, 174, 3.8, 25.0, 6.4, 1.8, "veg"),
  item("Pot Rice (Indo-Chinese Clay Pot Rice)", "veg pot rice with gravy", "1 plate (280g)", 280, 164, 4.0, 23.8, 5.8, 1.8, "veg"),
  item("Veg Schezwan Triple Rice", "triple schezwan fried rice with manchurian gravy", "1 plate (320g)", 320, 178, 4.1, 24.5, 6.8, 1.8, "veg"),
  item("Combination Rice (Fried Rice + Noodles)", "veg combination rice noodles", "1 plate (280g)", 280, 166, 3.8, 25.2, 5.4, 1.8, "veg"),
  item("Veg Hakka Noodles", "plain veg hakka noodles, street veg noodles", "1 plate (280g)", 280, 164, 4.2, 24.5, 5.4, 2.2, "veg"),
  item("Veg Chilli Garlic Noodles", "chilli garlic noodles veg", "1 plate (280g)", 280, 170, 4.2, 24.6, 6.0, 2.2, "veg"),
  item("Veg Schezwan Noodles", "spicy schezwan veg noodles", "1 plate (280g)", 280, 172, 4.1, 24.8, 6.1, 2.2, "veg"),
  item("Veg Singapore Noodles", "singapore curry noodles veg", "1 plate (280g)", 280, 174, 4.3, 24.6, 6.3, 2.2, "veg"),
  item("Veg American Chopsuey", "crispy noodles sweet tangy sauce", "1 plate (280g)", 280, 178, 3.4, 24.2, 7.4, 1.8, "veg"),
  item("Veg Triple Schezwan Noodles", "triple schezwan noodles with manchurian gravy", "1 plate (320g)", 320, 180, 4.2, 24.2, 7.0, 2.0, "veg"),

  // === 6. SIDES & CHAAT ===
  item("Roasted Papad", "urad roasted papad, dry roasted papadam", "1 piece (15g)", 15, 355, 22.0, 56.0, 3.4, 7.5, "veg"),
  item("Masala Papad", "onion tomato masala papad, crispy topped papad", "1 piece (40g)", 40, 215, 9.8, 28.0, 7.0, 3.8, "veg"),
  item("Veg Raita", "cucumber onion boondi curd raita", "1 katori (100g)", 100, 62, 3.1, 5.2, 3.2, 0.5, "veg"),
  item("Plain Curd", "fresh dahi bowl, plain yogurt", "1 katori (100g)", 100, 66, 3.6, 4.6, 3.6, 0, "veg"),
  item("French Fries", "salted potato fries, medium fries", "1 medium serving (120g)", 120, 312, 3.4, 41.0, 15.0, 3.8, "veg", "western"),
  item("Garlic Bread", "toasted herb garlic bread", "2 pieces (70g)", 70, 338, 7.8, 46.0, 13.5, 2.2, "veg", "western"),
  item("Cheese Garlic Bread", "cheesy garlic bread toast", "2 pieces (90g)", 90, 356, 10.6, 38.0, 18.0, 1.8, "veg", "western"),
  item("Paneer Pakoda", "fried besan paneer pakora", "4 pieces (120g)", 120, 286, 11.4, 18.5, 18.6, 1.6, "veg"),
  item("Cheese Pakoda", "fried cheese cube pakora, cheese balls", "4 pieces (110g)", 110, 318, 11.8, 19.0, 21.8, 1.0, "veg"),
  item("Mix Veg Pakoda", "assorted veg bhajiya plate", "1 plate (120g)", 120, 272, 5.8, 28.0, 15.0, 3.0, "veg"),
  item("Dahi Aloo Tikki Chaat", "aloo tikki chole dahi chaat", "1 plate (180g)", 180, 212, 4.6, 28.5, 8.8, 2.6, "veg", "regional", "North India"),
  item("Sev Puri", "mumbai sev puri chaat, 6 pcs", "1 plate / 6 pcs (140g)", 140, 224, 4.8, 32.0, 8.4, 2.4, "veg", "regional", "West India"),
  item("Pani Puri / Golgappa", "golgappe, puchka, fuchka, 6 pcs", "1 plate / 6 pcs (120g)", 120, 148, 3.2, 25.0, 3.8, 1.8, "veg", "indian", "Pan-India"),
];

const existing = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const byNameLower = new Map();
let maxId = 0;
for (let i = 0; i < existing.length; i++) {
  byNameLower.set(existing[i].name.trim().toLowerCase(), i);
  if (existing[i].id > maxId) maxId = existing[i].id;
}

let addedCount = 0;
let skippedCount = 0;

for (const row of RESTAURANT_ITEMS) {
  const key = row.name.trim().toLowerCase();
  if (byNameLower.has(key)) {
    skippedCount++;
    continue;
  }
  maxId += 1;
  existing.push({
    id: maxId,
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
  });
  byNameLower.set(key, existing.length - 1);
  addedCount++;
}

fs.writeFileSync(jsonPath, JSON.stringify(existing));

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

const sqlValues = RESTAURANT_ITEMS.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(it.diet_type)}, ${sqlStr(
      it.source
    )}, ${sqlStr(it.cuisine)}, ${sqlStr(it.region)}, true)`
);

const sqlContent = `-- KAIZEN: Indian & Indo-Chinese Restaurant Menus Seed
-- Safe & idempotent (uses WHERE NOT EXISTS, avoiding ON CONFLICT 42P10 errors)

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
  `Done! Restaurant menu items added: ${addedCount} (skipped duplicates: ${skippedCount}). Total offline catalog: ${existing.length}. SQL written to supabase/seed_restaurant_menus.sql.`
);
