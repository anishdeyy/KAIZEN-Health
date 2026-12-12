import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "seed_pan_india_menus.sql");

function makeItem(
  name,
  local_names,
  serving_label,
  serving_grams,
  protein_100g,
  carbs_100g,
  fat_100g,
  fiber_100g,
  diet_type,
  cuisine = "indian",
  region = "Pan-India"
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
    source: "Curated Pan-India",
    cuisine,
    region,
  };
}

const PAN_INDIA_ITEMS = [
  // 1. BENGALI / DHABA TARKA, KASHA & MUTTON GRAVIES (1 bowl / 200g)
  makeItem("Chicken Tarka", "murgh tadka, dhaba chicken tarka, bengali chicken tadka", "1 bowl (200g)", 200, 12.2, 11.5, 8.2, 2.4, "non_veg", "regional", "East India"),
  makeItem("Chicken Kasha / Kosha", "chicken kosha, bengali kosha murgi, spicy dry chicken curry", "1 bowl (200g)", 200, 14.5, 5.2, 11.0, 1.0, "non_veg", "regional", "East India"),
  makeItem("Chicken Masala", "dhaba chicken masala, bhuna chicken masala", "1 bowl (200g)", 200, 14.0, 5.8, 10.6, 1.0, "non_veg"),
  makeItem("Tangri Masala", "tangdi masala, chicken drumstick gravy", "1 bowl (200g)", 200, 13.8, 5.4, 11.2, 0.9, "non_veg"),
  makeItem("Handi Mutton", "champaran handi mutton, ahuna mutton, matka mutton", "1 bowl (200g)", 200, 14.2, 4.4, 14.5, 0.8, "non_veg", "regional", "East India"),
  makeItem("Mutton Curry", "home mutton curry, goat meat curry, mangshor jhol", "1 bowl (200g)", 200, 14.6, 3.8, 13.5, 0.7, "non_veg"),
  makeItem("Mutton Kasha / Kosha", "kosha mangsho, bengali mutton kasha, bhuna mutton", "1 bowl (200g)", 200, 15.2, 4.6, 14.8, 0.8, "non_veg", "regional", "East India"),
  makeItem("Mutton Masala", "dhaba mutton masala, spicy goat masala", "1 bowl (200g)", 200, 14.8, 5.0, 14.2, 0.9, "non_veg"),
  makeItem("Mutton Rogan Josh", "kashmiri mutton rogan josh, lamb rogan josh", "1 bowl (200g)", 200, 14.5, 4.2, 13.8, 0.8, "non_veg", "regional", "North India"),
  makeItem("Afghani Mutton", "creamy afghani mutton, white mutton korma", "1 bowl (200g)", 200, 13.8, 4.8, 15.6, 0.6, "non_veg", "indian", "North India"),
  makeItem("Keema Mutton", "mutton keema matar, minced goat curry", "1 bowl (200g)", 200, 15.5, 4.4, 14.2, 0.9, "non_veg"),
  makeItem("Mutton Pepper Masala", "kali mirch mutton, south indian mutton pepper roast", "1 bowl (200g)", 200, 15.4, 4.2, 13.4, 0.8, "non_veg", "regional", "South India"),
  makeItem("Mutton Chettinad", "madras mutton chettinad, spicy coconut mutton curry", "1 bowl (200g)", 200, 14.8, 4.8, 13.6, 1.1, "non_veg", "regional", "South India"),
  makeItem("Mutton Kadai", "kadai gosht, karahi mutton", "1 bowl (200g)", 200, 14.6, 5.0, 13.8, 1.0, "non_veg"),
  makeItem("Mutton Fry", "dry mutton fry, telangana mutton fry", "1 serving (180g)", 180, 18.2, 3.8, 14.5, 0.6, "non_veg", "regional", "South India"),
  makeItem("Mutton Roast", "kerala mutton roast, spicy dry mutton chukka", "1 serving (180g)", 180, 17.8, 4.4, 14.0, 0.8, "non_veg", "regional", "South India"),
  makeItem("Mutton Pepper Dry", "black pepper mutton dry, andhra mutton pepper fry", "1 serving (180g)", 180, 18.5, 3.6, 13.6, 0.6, "non_veg", "regional", "South India"),
  makeItem("Nawabi Murgh / Chicken Laziz", "chicken laziz, mughlai nawabi chicken", "1 bowl (200g)", 200, 13.5, 6.2, 14.4, 0.8, "non_veg", "indian", "North India"),
  makeItem("Gongura Chicken Curry", "andhra gongura chicken, sorrel leaves chicken curry", "1 bowl (200g)", 200, 14.2, 4.6, 10.2, 1.4, "non_veg", "regional", "South India"),
  makeItem("Chicken Manchurian Gravy", "indo chinese chicken manchurian gravy", "1 bowl (220g)", 220, 10.6, 12.2, 7.8, 1.2, "non_veg"),
  makeItem("Chilli Chicken Gravy", "indo chinese chilli chicken gravy", "1 bowl (220g)", 220, 12.2, 9.8, 8.2, 1.0, "non_veg"),
  makeItem("Prawn Masala", "jhinga masala, chingri masala curry", "1 bowl (200g)", 200, 13.8, 4.8, 7.8, 0.8, "non_veg", "regional", "West India"),
  makeItem("Prawn Pepper Masala", "pepper prawns curry, black pepper jhinga", "1 bowl (200g)", 200, 14.6, 4.2, 7.4, 0.8, "non_veg", "regional", "South India"),
  makeItem("Prawn Chettinad", "chettinad eral masala, spicy prawn curry", "1 bowl (200g)", 200, 14.2, 4.6, 8.2, 1.0, "non_veg", "regional", "South India"),
  makeItem("Prawns Curry", "coastal prawn curry, chingri curry", "1 bowl (200g)", 200, 13.6, 4.5, 7.6, 0.7, "non_veg"),
  makeItem("Fish Masala", "masala fish curry, dhaba machli masala", "1 bowl (200g)", 200, 14.4, 4.4, 8.2, 0.8, "non_veg"),
  makeItem("Nandu Masala / Crab Masala", "crab curry, nandu varuval, kankra jhal", "1 bowl (200g)", 200, 13.8, 4.6, 7.2, 0.8, "non_veg", "regional", "South India"),

  // 2. MOMOS - FULL MATRIX (1 plate / 6 pcs / 180g)
  makeItem("Veg Steamed Momos", "steamed veg momo, vegetable dumplings", "1 plate / 6 pcs (180g)", 180, 5.4, 28.5, 3.6, 2.0, "veg", "regional", "Northeast India"),
  makeItem("Veg Fried Momos", "crispy fried veg momo", "1 plate / 6 pcs (180g)", 180, 5.2, 29.0, 11.4, 1.9, "veg", "regional", "Northeast India"),
  makeItem("Veg Gravy Momos", "tandoori creamy gravy veg momos, schezwan gravy momos", "1 plate / 6 pcs (220g)", 220, 4.8, 22.0, 9.6, 1.8, "veg"),
  makeItem("Veg Kurkure Momos", "crunchy kurkure veg momos", "1 plate / 6 pcs (200g)", 200, 5.0, 31.0, 13.8, 1.8, "veg"),
  makeItem("Paneer Steamed Momos", "steamed paneer momo", "1 plate / 6 pcs (180g)", 180, 8.2, 24.5, 6.2, 1.6, "veg", "regional", "North India"),
  makeItem("Paneer Fried Momos", "crispy fried paneer momo", "1 plate / 6 pcs (180g)", 180, 7.8, 25.0, 13.2, 1.5, "veg", "regional", "North India"),
  makeItem("Paneer Gravy Momos", "paneer afghani gravy momos, chilli gravy momos", "1 plate / 6 pcs (220g)", 220, 7.2, 20.5, 11.4, 1.4, "veg"),
  makeItem("Paneer Kurkure Momos", "crunchy kurkure paneer momos", "1 plate / 6 pcs (200g)", 200, 7.4, 27.5, 15.0, 1.5, "veg"),
  makeItem("Chicken Gravy Momos", "chicken afghani gravy momos, chilli gravy chicken momos", "1 plate / 6 pcs (220g)", 220, 10.2, 19.5, 10.4, 1.2, "non_veg"),
  makeItem("Chicken Kurkure Momos", "crunchy kurkure chicken momos", "1 plate / 6 pcs (200g)", 200, 10.4, 25.5, 14.2, 1.2, "non_veg"),
  makeItem("Cheese Corn Steamed Momos", "sweet corn cheese steamed momo", "1 plate / 6 pcs (180g)", 180, 7.4, 26.5, 7.2, 1.6, "veg"),
  makeItem("Cheese Corn Fried Momos", "sweet corn cheese fried momo", "1 plate / 6 pcs (180g)", 180, 7.0, 27.0, 13.6, 1.5, "veg"),
  makeItem("Cheese Corn Gravy Momos", "sweet corn cheese gravy momos", "1 plate / 6 pcs (220g)", 220, 6.5, 21.5, 11.8, 1.4, "veg"),
  makeItem("Cheese Corn Kurkure Momos", "kurkure corn cheese momos", "1 plate / 6 pcs (200g)", 200, 6.6, 28.5, 15.2, 1.4, "veg"),

  // 3. KOLKATA FISH FRY, COASTAL SEAFOOD & CRISPY FRIED CHICKEN
  makeItem("Vetki / Bhetki Fish Fry", "kolkata fish fry, bhetki fish fry, crumb fried vetki", "1 piece (110g)", 110, 15.8, 14.5, 12.2, 0.8, "non_veg", "regional", "East India"),
  makeItem("Pomfret Fry", "whole fried pomfret, tawa pomfret fry", "1 piece (140g)", 140, 17.5, 4.2, 10.8, 0.4, "non_veg", "regional", "West India"),
  makeItem("Vetki Fish Finger", "kolkata bhetki fish finger, crispy fish fingers", "4 pieces (120g)", 120, 15.2, 16.0, 12.0, 0.8, "non_veg", "regional", "East India"),
  makeItem("Vetki Fish Ball", "kolkata fish ball, steamed fried fish balls", "4 pieces (100g)", 100, 14.8, 12.0, 9.5, 0.6, "non_veg", "regional", "East India"),
  makeItem("Lote / Loitta Fish Fry", "bombil fry, kolkata loitta fry, bombay duck crispy fry", "4 pieces (120g)", 120, 13.8, 14.2, 12.4, 0.6, "non_veg", "regional", "East India"),
  makeItem("Fish Cutlet", "kolkata fish cutlet, minced fish patty", "1 piece (80g)", 80, 14.2, 17.5, 11.8, 1.0, "non_veg", "regional", "East India"),
  makeItem("Fish Popcorn", "crispy fish popcorn bites", "1 serving (120g)", 120, 15.0, 17.0, 12.6, 0.8, "non_veg"),
  makeItem("Fish Kabiraji", "kolkata fish kabiraji cutlet, egg net fish fry", "1 piece (150g)", 150, 15.6, 12.8, 14.6, 0.6, "non_veg", "regional", "East India"),
  makeItem("Fish & Chips", "batter fried fish with french fries", "1 plate (260g)", 260, 10.8, 22.5, 11.4, 1.8, "non_veg", "western"),
  makeItem("Kanji Fish", "crispy dry ginger garlic kanji fish", "1 serving (160g)", 160, 16.2, 11.5, 11.2, 0.8, "non_veg"),
  makeItem("Fish Manchurian", "indo chinese fish manchurian", "1 serving (180g)", 180, 13.8, 11.4, 9.6, 0.8, "non_veg"),
  makeItem("Chilli Fish", "indo chinese chilli fish dry", "1 serving (180g)", 180, 15.4, 9.8, 9.2, 0.8, "non_veg"),
  makeItem("Schezwan Fish", "spicy schezwan fish dry", "1 serving (180g)", 180, 14.8, 10.4, 10.2, 0.9, "non_veg"),
  makeItem("Garlic Fish", "butter garlic indo chinese fish", "1 serving (180g)", 180, 15.2, 8.8, 9.8, 0.7, "non_veg"),
  makeItem("Hot Garlic Fish", "hot garlic sauce fish", "1 serving (180g)", 180, 14.8, 9.6, 9.6, 0.8, "non_veg"),
  makeItem("Sweet & Sour Fish", "sweet and sour pineapple fish", "1 serving (180g)", 180, 13.4, 14.2, 8.2, 0.8, "non_veg"),
  makeItem("Fish Apollo", "hyderabadi apollo fish fry, curry leaf fish", "1 serving (160g)", 160, 17.6, 6.2, 10.8, 0.6, "non_veg", "regional", "South India"),
  makeItem("Fish 65", "crispy south indian fish 65", "1 serving (160g)", 160, 16.8, 8.4, 11.8, 0.6, "non_veg", "regional", "South India"),
  makeItem("Fish Tikka", "tandoori grilled fish tikka", "4 pieces (140g)", 140, 20.5, 3.2, 6.8, 0.4, "non_veg", "indian", "North India"),
  makeItem("Fish Irani", "irani spiced grilled fish", "1 serving (160g)", 160, 18.8, 4.5, 9.4, 0.5, "non_veg"),
  makeItem("Pomfret Tandoori", "whole tandoori pomfret roast", "1 whole (180g)", 180, 19.6, 2.8, 7.2, 0.4, "non_veg"),

  makeItem("Prawns Popcorn", "crispy shrimp prawns popcorn", "1 serving (120g)", 120, 14.6, 17.5, 12.2, 0.7, "non_veg"),
  makeItem("Butter Garlic Fish", "pan seared butter garlic fish fillet", "1 serving (160g)", 160, 18.2, 3.6, 10.6, 0.4, "non_veg"),
  makeItem("Butter Garlic Prawns", "tawa butter garlic prawns", "1 serving (150g)", 150, 17.8, 3.4, 10.4, 0.3, "non_veg"),
  makeItem("Amritsari Fish / Macchi", "besan fried amritsari fish pakora", "4 pieces (140g)", 140, 15.8, 12.4, 12.6, 1.0, "non_veg", "regional", "North India"),
  makeItem("Masala Fry Fish", "tawa masala fried fish steak", "1 piece (130g)", 130, 17.8, 4.5, 10.2, 0.6, "non_veg"),
  makeItem("Lemon Fish Tikki", "herb lemon grilled fish patty", "2 pieces (110g)", 110, 17.2, 9.5, 8.4, 0.8, "non_veg"),
  makeItem("Crab Claws", "crispy stuffed fried crab claws", "4 pieces (120g)", 120, 13.8, 16.5, 11.4, 0.6, "non_veg"),
  makeItem("Golden Fried Calamari / Squid", "crispy fried squid rings", "1 serving (130g)", 130, 14.8, 15.8, 11.8, 0.5, "non_veg"),
  makeItem("Prawns Koliwada", "mumbai spicy fried prawns koliwada", "1 serving (140g)", 140, 15.6, 10.8, 12.2, 0.8, "non_veg", "regional", "West India"),
  makeItem("Fish Koliwada", "mumbai koliwada fried fish", "1 serving (150g)", 150, 16.2, 10.4, 11.8, 0.8, "non_veg", "regional", "West India"),
  makeItem("Malwani Surmai Fry", "rava fried kingfish steak, surmai rava fry", "1 piece (130g)", 130, 18.2, 7.6, 10.8, 0.5, "non_veg", "regional", "West India"),
  makeItem("Prawns Fry", "tawa spiced prawns fry", "1 serving (140g)", 140, 18.4, 4.8, 9.6, 0.6, "non_veg"),
  makeItem("Prawns Chilli", "indo chinese chilli prawns dry", "1 serving (160g)", 160, 16.2, 8.4, 9.2, 0.7, "non_veg"),
  makeItem("Prawns Pepper Dry", "south indian black pepper prawns roast", "1 serving (140g)", 140, 18.6, 4.2, 9.4, 0.6, "non_veg", "regional", "South India"),
  makeItem("Prawns Ginger Dry", "ginger garlic dry prawns", "1 serving (150g)", 150, 17.4, 5.8, 8.8, 0.6, "non_veg"),
  makeItem("Prawns Pakoda", "crispy besan fried prawns pakora", "6 pieces (120g)", 120, 14.2, 13.8, 13.2, 0.9, "non_veg"),

  makeItem("Crispy Fried Chicken", "southern fried chicken pieces", "2 pieces (160g)", 160, 18.4, 11.2, 14.2, 0.5, "non_veg"),
  makeItem("Fried Chicken Leg Piece", "crispy fried chicken drumstick", "1 piece (110g)", 110, 18.6, 10.8, 14.0, 0.4, "non_veg"),
  makeItem("Crispy Chicken Wings", "fried chicken hot wings", "4 pieces (160g)", 160, 17.2, 11.5, 16.4, 0.4, "non_veg"),
  makeItem("Chicken Finger", "crispy breaded chicken strips fingers", "4 pieces (120g)", 120, 18.5, 14.5, 11.8, 0.6, "non_veg"),
  makeItem("Chicken Meatball", "fried spiced chicken meatballs", "4 pieces (100g)", 100, 17.8, 8.5, 11.4, 0.5, "non_veg"),
  makeItem("Chicken Cutlet", "kolkata chicken cutlet, breaded chicken patty", "1 piece (85g)", 85, 15.2, 16.5, 12.4, 0.9, "non_veg", "regional", "East India"),
  makeItem("Chicken Popcorn", "crispy chicken popcorn bites", "1 serving (120g)", 120, 16.4, 16.8, 13.2, 0.6, "non_veg"),
  makeItem("Chicken Nuggets", "crispy golden chicken nuggets", "6 pieces (120g)", 120, 15.8, 16.2, 13.8, 0.6, "non_veg"),
  makeItem("Chicken Pakoda", "street style fried chicken pakora", "6 pieces (140g)", 140, 16.8, 11.8, 13.6, 0.8, "non_veg"),

  // 4. HYDERABADI / SOUTH BIRYANIS, STARTERS & EGG DISHES
  makeItem("Hyderabadi Chicken Dum Biryani", "kacchi dum chicken biryani, hyderabadi biryani", "1 plate (300g)", 300, 10.8, 21.5, 6.6, 1.1, "non_veg", "regional", "South India"),
  makeItem("Fry Piece Chicken Biryani", "andhra chicken fry piece biryani", "1 plate (300g)", 300, 11.4, 21.0, 7.6, 1.0, "non_veg", "regional", "South India"),
  makeItem("Hyderabadi Mutton Dum Biryani", "kacchi mutton dum biryani", "1 plate (300g)", 300, 10.6, 20.5, 9.4, 1.0, "non_veg", "regional", "South India"),
  makeItem("Fish Biryani", "coastal fish dum biryani", "1 plate (300g)", 300, 10.4, 22.0, 6.2, 1.0, "non_veg", "regional", "South India"),
  makeItem("Prawns Biryani", "jhinga biryani, eral dum biryani", "1 plate (300g)", 300, 10.8, 21.8, 6.0, 1.0, "non_veg", "regional", "South India"),
  makeItem("Kolkata Aloo Biryani", "veg aloo biryani bengali style", "1 plate (300g)", 300, 3.6, 26.5, 5.8, 1.8, "veg", "regional", "East India"),
  makeItem("Kaju Biryani", "cashew spiced veg biryani", "1 plate (300g)", 300, 4.8, 24.5, 7.2, 1.8, "veg", "regional", "South India"),
  makeItem("Biryani Rice / Kushka", "plain kushka biryani rice without meat", "1 plate (280g)", 280, 3.4, 27.5, 5.2, 1.0, "veg", "regional", "South India"),
  makeItem("Ghee Rice", "nei choru, fragrant ghee spiced rice", "1 plate (250g)", 250, 3.0, 27.5, 6.8, 0.7, "veg", "regional", "South India"),
  makeItem("Chicken Pulao", "yakhni chicken pulao, mild spiced chicken rice", "1 plate (280g)", 280, 10.2, 22.0, 5.8, 0.9, "non_veg"),
  makeItem("Prawns Fried Rice", "indo chinese shrimp fried rice", "1 plate (300g)", 300, 8.6, 23.0, 5.2, 1.2, "non_veg"),
  makeItem("Mixed Non-Veg Fried Rice", "chicken egg prawn mixed fried rice", "1 plate (320g)", 320, 9.6, 22.0, 5.8, 1.2, "non_veg"),
  makeItem("Paneer Fried Rice", "paneer cubes veg fried rice", "1 plate (280g)", 280, 6.8, 22.5, 6.6, 1.4, "veg"),
  makeItem("Gobi Fried Rice", "street style cauliflower manchurian fried rice", "1 plate (280g)", 280, 3.8, 25.0, 5.8, 1.8, "veg"),
  makeItem("Kaju Fried Rice", "cashew nut veg fried rice", "1 plate (280g)", 280, 4.8, 23.5, 7.6, 1.6, "veg"),

  makeItem("Kalmi Kabab", "tandoori chicken leg kalmi kebab", "1 serving (160g)", 160, 21.5, 2.8, 10.6, 0.4, "non_veg", "indian", "North India"),
  makeItem("Haryali Chicken Tikka", "green pudina coriander chicken tikka", "1 serving (160g)", 160, 23.5, 3.2, 7.4, 0.6, "non_veg", "indian", "North India"),
  makeItem("Chicken Sholay", "spicy roasted chicken sholay kebab", "1 serving (160g)", 160, 21.0, 4.4, 9.8, 0.6, "non_veg"),
  makeItem("Chicken Lemon Dry", "tangy lemon pepper chicken dry", "1 serving (160g)", 160, 20.5, 5.2, 8.8, 0.5, "non_veg"),
  makeItem("Chicken Guntur Dry", "spicy andhra guntur dry chicken", "1 serving (160g)", 160, 19.8, 4.8, 11.0, 0.9, "non_veg", "regional", "South India"),
  makeItem("Chicken Curry Leaf Dry", "karivepaku chicken fry, curry leaf pepper chicken", "1 serving (160g)", 160, 20.2, 4.6, 10.4, 0.9, "non_veg", "regional", "South India"),
  makeItem("Chicken Ghee Roast", "kundapur mangalorean chicken ghee roast", "1 serving (160g)", 160, 18.6, 4.2, 15.8, 0.7, "non_veg", "regional", "South India"),
  makeItem("Chicken Fry", "south indian tawa chicken fry", "1 serving (160g)", 160, 19.6, 4.8, 11.4, 0.6, "non_veg"),

  makeItem("Gobi Manchurian", "crispy cauliflower manchurian dry", "1 serving (180g)", 180, 3.8, 22.5, 9.6, 2.4, "veg"),
  makeItem("Gobi 65", "crispy spiced cauliflower 65", "1 serving (160g)", 160, 4.2, 20.5, 11.2, 2.5, "veg", "regional", "South India"),
  makeItem("Gobi Curry Leaf Dry", "karivepaku gobi fry", "1 serving (160g)", 160, 4.0, 19.8, 10.6, 2.6, "veg", "regional", "South India"),
  makeItem("Gobi Kaju Dry", "cauliflower cashew spicy dry fry", "1 serving (160g)", 160, 5.4, 18.5, 12.2, 2.4, "veg"),
  makeItem("Mushroom Manchurian", "indo chinese mushroom manchurian dry", "1 serving (170g)", 170, 4.6, 18.2, 9.4, 2.0, "veg"),
  makeItem("Mushroom 65", "crispy spiced button mushroom 65", "1 serving (160g)", 160, 4.8, 16.5, 10.8, 2.0, "veg"),
  makeItem("Mushroom Pepper Dry", "black pepper garlic roasted mushrooms", "1 serving (160g)", 160, 4.6, 8.2, 7.6, 2.2, "veg"),
  makeItem("Baby Corn Manchurian", "crispy baby corn manchurian dry", "1 serving (170g)", 170, 3.8, 21.5, 9.8, 2.2, "veg"),
  makeItem("Baby Corn 65", "spiced fried baby corn 65", "1 serving (160g)", 160, 4.0, 20.0, 10.8, 2.2, "veg"),
  makeItem("Baby Corn Chilli", "indo chinese chilli baby corn dry", "1 serving (170g)", 170, 3.8, 19.5, 9.4, 2.2, "veg"),
  makeItem("Paneer Manchurian", "indo chinese paneer manchurian dry", "1 serving (180g)", 180, 12.4, 12.2, 14.8, 1.0, "veg"),
  makeItem("Tandoori Mushroom Tikka", "grilled marinated button mushrooms", "1 serving (150g)", 150, 5.4, 6.2, 6.8, 2.2, "veg"),
  makeItem("Kaju Masala", "rich cashew curry masala, kaju curry", "1 bowl (200g)", 200, 6.8, 14.5, 18.2, 1.8, "veg"),
  makeItem("Veg Malai Kofta", "creamy paneer potato dumplings gravy", "1 bowl (200g)", 200, 5.8, 14.2, 15.6, 1.4, "veg", "indian", "North India"),
  makeItem("Veg Diwani Handi", "mixed vegetables rich cashew spinach gravy", "1 bowl (200g)", 200, 4.2, 11.4, 10.8, 2.6, "veg"),

  makeItem("Egg Pakoda", "besan fried boiled egg pakora, egg bajji", "4 pieces (140g)", 140, 10.2, 14.5, 13.4, 1.0, "egg"),
  makeItem("Egg Chilli", "indo chinese chilli egg dry", "1 serving (160g)", 160, 11.2, 9.5, 11.8, 0.8, "egg"),
  makeItem("Egg 65", "crispy spiced boiled egg 65", "1 serving (160g)", 160, 11.5, 8.8, 12.4, 0.7, "egg", "regional", "South India"),
  makeItem("Egg Pepper Dry", "black pepper fried boiled eggs", "1 serving (140g)", 140, 12.2, 3.6, 11.6, 0.5, "egg", "regional", "South India"),
  makeItem("Egg Manchurian", "indo chinese egg manchurian", "1 serving (160g)", 160, 10.8, 11.2, 11.6, 0.8, "egg"),
  makeItem("Egg Masala", "indian style boiled egg onion tomato masala", "1 bowl (200g)", 200, 9.4, 5.8, 10.2, 1.0, "egg"),
  makeItem("Egg Pepper Masala", "cheesy pepper gravy boiled egg masala", "1 bowl (200g)", 200, 9.6, 5.2, 10.4, 0.9, "egg"),
  makeItem("Egg Fry", "tawa spicy boiled egg fry", "1 serving (120g)", 120, 12.4, 3.2, 12.2, 0.4, "egg"),

  // 5. DESI STREET SNACKS, MAGGI, SAMOSAS & SHAKES
  makeItem("Veg Samosa", "aloo samosa, singara, street samosa", "1 piece (70g)", 70, 5.2, 34.5, 15.2, 2.4, "veg"),
  makeItem("Chicken Samosa", "keema chicken stuffed crispy patti samosa", "1 piece (65g)", 65, 11.4, 28.0, 13.8, 1.4, "non_veg"),
  makeItem("Keema / Lamb Samosa", "mutton keema stuffed crispy samosa", "1 piece (65g)", 65, 11.8, 27.5, 14.6, 1.4, "non_veg"),
  makeItem("Veg Spring Roll", "crispy chinese vegetable spring rolls", "2 pieces (100g)", 100, 4.4, 29.0, 11.8, 2.0, "veg"),
  makeItem("Plain Maggi Noodles", "2 minute masala maggi instant noodles", "1 bowl (200g)", 200, 3.6, 23.5, 5.8, 1.2, "veg"),
  makeItem("Veg Maggi", "vegetable masala maggi noodles", "1 bowl (230g)", 230, 3.5, 21.5, 5.4, 1.6, "veg"),
  makeItem("Egg Maggi", "scrambled egg masala maggi noodles", "1 bowl (250g)", 250, 5.8, 19.5, 6.8, 1.2, "egg"),
  makeItem("Peri Peri French Fries", "spicy peri peri masala fries", "1 serving (130g)", 130, 3.4, 41.0, 15.2, 3.8, "veg", "western"),
  makeItem("Cheese Nachos", "crispy corn nachos with cheese salsa dip", "1 serving (100g)", 100, 6.4, 46.0, 19.5, 3.2, "veg", "western"),
  makeItem("Mirchi Bajji", "stuffed green chilli besan pakora", "2 pieces (90g)", 90, 5.4, 24.5, 12.2, 2.4, "veg", "regional", "South India"),
  makeItem("Punugulu", "crispy fermented rice urad street fritters", "6 pieces (120g)", 120, 5.6, 33.0, 11.4, 1.8, "veg", "regional", "South India"),
  makeItem("Aloo Bajji", "sliced potato besan pakora", "4 pieces (100g)", 100, 4.4, 28.0, 12.6, 2.2, "veg", "regional", "South India"),
  makeItem("Egg Bajji / Bonda", "besan batter fried boiled egg bonda", "2 pieces (120g)", 120, 9.8, 16.5, 13.0, 1.0, "egg", "regional", "South India"),
  makeItem("Mysore Bonda", "crispy maida curd urad mysore bajji", "3 pieces (120g)", 120, 5.2, 32.0, 14.2, 1.4, "veg", "regional", "South India"),
  makeItem("Muntha Masala", "andhra puffed rice spicy peanut street chaat", "1 bowl (140g)", 140, 6.8, 36.0, 9.2, 2.8, "veg", "regional", "South India"),
  makeItem("Egg Muntha Masala", "andhra puffed rice boiled egg chaat", "1 bowl (160g)", 160, 8.2, 30.5, 9.6, 2.4, "egg", "regional", "South India"),

  makeItem("Strawberry Lassi", "sweet pink strawberry dahi lassi", "1 glass (250ml)", 250, 2.9, 14.2, 2.8, 0.2, "veg"),
  makeItem("Rose Lassi", "gulab rose syrup sweet lassi", "1 glass (250ml)", 250, 3.0, 13.8, 2.9, 0, "veg"),
  makeItem("Oreo Milkshake", "creamy oreo cookie ice cream milkshake", "1 glass (300ml)", 300, 3.2, 19.5, 5.8, 0.4, "veg", "western"),
  makeItem("Ferrero Rocher Milkshake", "hazelnut chocolate ferrero milkshake", "1 glass (300ml)", 300, 3.6, 20.5, 7.2, 0.6, "veg", "western"),
  makeItem("Royal Falooda", "rose milk vermicelli sabja ice cream falooda", "1 glass (300ml)", 300, 2.8, 22.0, 4.4, 0.8, "veg"),
  makeItem("Paal Sarbath", "madurai chilled milk nannari sarbath", "1 glass (250ml)", 250, 2.4, 15.2, 2.6, 0, "veg", "regional", "South India"),

  // 6. COMPLETE SOUTH INDIAN TIFFIN (IDLI, VADA, DOSA, UTTAPAM)
  makeItem("Steam Idli", "soft steamed south indian rice idli", "2 pieces (120g)", 120, 4.1, 27.5, 0.8, 1.4, "veg", "regional", "South India"),
  makeItem("Mini Idli", "button mini tiffin idli", "10 pieces (150g)", 150, 4.1, 27.5, 0.8, 1.4, "veg", "regional", "South India"),
  makeItem("Ghee Idli", "steamed idli drizzled with pure ghee", "2 pieces (130g)", 130, 3.8, 25.4, 7.6, 1.3, "veg", "regional", "South India"),
  makeItem("Ghee Podi Idli", "gunpowder molagapodi ghee idli", "2 pieces (135g)", 135, 4.6, 26.0, 9.2, 1.8, "veg", "regional", "South India"),
  makeItem("Sambar Idli", "idli soaked in hot sambar", "2 pieces (240g)", 240, 3.5, 18.5, 1.4, 1.9, "veg", "regional", "South India"),
  makeItem("Fried Idli", "tawa crispy spiced fried idli", "1 plate (160g)", 160, 4.0, 26.5, 8.2, 1.6, "veg", "regional", "South India"),
  makeItem("Butter Fried Idli", "butter tossed masala fried idli", "1 plate (165g)", 165, 3.9, 25.5, 9.4, 1.5, "veg", "regional", "South India"),
  makeItem("Schezwan Fried Idli", "indo chinese schezwan chilli idli", "1 plate (170g)", 170, 3.9, 26.0, 8.6, 1.6, "veg", "regional", "South India"),
  makeItem("Peri Peri Fried Idli", "spicy peri peri masala fried idli", "1 plate (160g)", 160, 4.0, 26.5, 8.2, 1.6, "veg", "regional", "South India"),
  makeItem("Idli with Kumbakonam Kadappa", "idli served with moong dal potato kadappa stew", "1 plate (240g)", 240, 4.2, 20.5, 3.2, 2.0, "veg", "regional", "South India"),

  makeItem("Sambar Vada", "medu vada soaked in hot sambar", "2 pieces (220g)", 220, 5.2, 19.5, 7.0, 2.6, "veg", "regional", "South India"),
  makeItem("Rasam Vada", "medu vada soaked in pepper rasam", "2 pieces (200g)", 200, 4.6, 18.5, 6.8, 2.0, "veg", "regional", "South India"),
  makeItem("Masala Vada", "paruppu vadai, chana dal crunchy vada", "2 pieces (100g)", 100, 9.4, 31.0, 12.8, 4.4, "veg", "regional", "South India"),
  makeItem("Dahi Vada", "dahi bhalla, thayir vadai, curd soaked lentil vada", "2 pieces (180g)", 180, 5.6, 17.5, 6.4, 1.6, "veg"),
  makeItem("Kuli Paniyaram", "paddu, appe, paniyaram fermented dumplings", "5 pieces (125g)", 125, 4.6, 28.0, 5.8, 1.8, "veg", "regional", "South India"),
  makeItem("Aloo Bonda", "batata vada, potato stuffed besan fried ball", "2 pieces (100g)", 100, 4.2, 27.5, 11.4, 2.2, "veg", "regional", "South India"),
  makeItem("Vazhakkai / Plantain Bajji", "raw banana bajji, kela pakora", "2 pieces (90g)", 90, 4.0, 31.0, 11.8, 2.0, "veg", "regional", "South India"),
  makeItem("Kesari Bath", "rava kesari, saffron ghee suji halwa", "1 bowl (120g)", 120, 2.8, 41.0, 10.6, 0.8, "veg", "regional", "South India"),
  makeItem("Payasam / Kheer", "semiya payasam, milk vermicelli kheer", "1 bowl (150ml)", 150, 3.4, 21.5, 4.6, 0.3, "veg"),
  makeItem("Vada Curry", "chennai vadacurry, crumbled dal vada spicy gravy", "1 bowl (150g)", 150, 6.4, 14.8, 7.6, 2.4, "veg", "regional", "South India"),

  makeItem("Paper Plain Dosa", "extra thin crispy paper roast dosa", "1 piece (90g)", 90, 4.2, 31.0, 5.6, 1.4, "veg", "regional", "South India"),
  makeItem("Paper Masala Dosa", "crispy paper roast potato masala dosa", "1 piece (170g)", 170, 3.8, 27.0, 6.2, 2.0, "veg", "regional", "South India"),
  makeItem("Ghee Roast Plain Dosa", "nei roast dosa, crispy pure ghee dosa", "1 piece (115g)", 115, 3.9, 27.5, 11.2, 1.3, "veg", "regional", "South India"),
  makeItem("Ghee Roast Masala Dosa", "nei masala roast dosa", "1 piece (195g)", 195, 3.6, 24.5, 10.4, 1.8, "veg", "regional", "South India"),
  makeItem("Podi Dosa", "karapodi spiced lentil powder dosa", "1 piece (110g)", 110, 4.8, 29.0, 6.8, 1.8, "veg", "regional", "South India"),
  makeItem("Podi Masala Dosa", "gunpowder spiced potato masala dosa", "1 piece (190g)", 190, 4.3, 26.0, 7.2, 2.2, "veg", "regional", "South India"),
  makeItem("Butter Plain Dosa", "crispy butter roast plain dosa", "1 piece (115g)", 115, 4.0, 27.5, 10.6, 1.3, "veg", "regional", "South India"),
  makeItem("Butter Masala Dosa", "butter roast potato masala dosa", "1 piece (195g)", 195, 3.7, 24.5, 9.8, 1.8, "veg", "regional", "South India"),
  makeItem("Cheese Dosa", "melted cheddar mozzarella plain dosa", "1 piece (130g)", 130, 6.8, 24.5, 9.6, 1.2, "veg", "regional", "South India"),
  makeItem("Cheese Masala Dosa", "melted cheese potato masala dosa", "1 piece (210g)", 210, 5.6, 23.0, 9.0, 1.7, "veg", "regional", "South India"),
  makeItem("Chilli Cheese Dosa", "green chilli garlic cheese dosa", "1 piece (135g)", 135, 6.6, 24.0, 9.8, 1.3, "veg", "regional", "South India"),
  makeItem("Paneer Dosa", "spiced paneer bhurji stuffed dosa", "1 piece (185g)", 185, 8.4, 21.5, 8.8, 1.5, "veg", "regional", "South India"),
  makeItem("Mysore Dosa", "spicy red chutney spread mysore plain dosa", "1 piece (120g)", 120, 4.3, 28.5, 6.2, 1.6, "veg", "regional", "South India"),
  makeItem("Set Dosa", "soft fluffy sponge set dosa pair", "2 pieces (160g)", 160, 4.2, 28.0, 3.6, 1.4, "veg", "regional", "South India"),
  makeItem("Kal Dosa", "thick tawa fermented kal dosai", "2 pieces (160g)", 160, 4.4, 29.0, 3.2, 1.5, "veg", "regional", "South India"),
  makeItem("Schezwan Cheese Masala Dosa", "street style schezwan cheese potato masala dosa", "1 piece (220g)", 220, 5.4, 23.5, 9.4, 1.8, "veg", "regional", "South India"),
  makeItem("Chocolate Dosa", "kids sweet nutella chocolate crisp dosa", "1 piece (130g)", 130, 4.2, 34.0, 9.5, 1.4, "veg", "regional", "South India"),

  makeItem("Plain Uttapam", "thick fermented rice lentil pancake", "1 piece (150g)", 150, 4.2, 28.0, 2.8, 1.5, "veg", "regional", "South India"),
  makeItem("Tomato Uttapam", "fresh tomato coriander topped uttapam", "1 piece (160g)", 160, 4.1, 26.5, 3.0, 1.8, "veg", "regional", "South India"),
  makeItem("Onion Tomato Uttapam", "classic onion tomato uthappam", "1 piece (170g)", 170, 4.1, 26.0, 3.2, 1.9, "veg", "regional", "South India"),
  makeItem("Masala Uttapam", "spiced potato masala topped uttapam", "1 piece (185g)", 185, 3.9, 26.5, 4.2, 2.0, "veg", "regional", "South India"),
  makeItem("Mix Veg Uttapam", "carrot capsicum onion tomato uttapam", "1 piece (175g)", 175, 4.1, 25.0, 3.4, 2.2, "veg", "regional", "South India"),
  makeItem("Ghee Masala Uttapam", "pure ghee roasted masala uttapam", "1 piece (190g)", 190, 3.8, 25.0, 7.6, 1.9, "veg", "regional", "South India"),
  makeItem("Butter Uttapam", "butter roasted onion uttapam", "1 piece (165g)", 165, 4.0, 25.5, 7.2, 1.6, "veg", "regional", "South India"),
  makeItem("Butter Cheese Masala Uttapam", "loaded butter cheese masala uttapam", "1 piece (210g)", 210, 5.6, 22.5, 9.8, 1.8, "veg", "regional", "South India"),
  makeItem("Schezwan / Peri Peri Uttapam", "spicy fusion schezwan peri peri uttapam", "1 piece (175g)", 175, 4.0, 26.0, 4.8, 1.8, "veg", "regional", "South India"),
];

const existing = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const byNameLower = new Map();
let maxId = 0;
for (let i = 0; i < existing.length; i++) {
  byNameLower.set(existing[i].name.trim().toLowerCase(), i);
  if (existing[i].id > maxId) maxId = existing[i].id;
}

let added = 0;
let skipped = 0;

for (const row of PAN_INDIA_ITEMS) {
  const key = row.name.trim().toLowerCase();
  if (byNameLower.has(key)) {
    skipped++;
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
  added++;
}

fs.writeFileSync(jsonPath, JSON.stringify(existing));

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

const sqlValues = PAN_INDIA_ITEMS.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(it.diet_type)}, ${sqlStr(
      it.source
    )}, ${sqlStr(it.cuisine)}, ${sqlStr(it.region)}, true)`
);

const sqlContent = `-- KAIZEN: Pan-India Dhaba, Momos Matrix, Coastal Seafood, Biryanis, Street & Complete South Indian Tiffin Seed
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
  `Done! Pan-India menus added: ${added} (skipped existing: ${skipped}). Total offline catalog: ${existing.length}.`
);
