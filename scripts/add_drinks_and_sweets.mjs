import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const jsonPath = path.join(root, "public", "data", "indian_foods.json");
const sqlPath = path.join(root, "supabase", "seed_drinks_and_sweets.sql");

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
    diet_type: "veg",
    source: "Curated Drinks & Mithai",
    cuisine,
    region,
  };
}

const DRINKS_AND_SWEETS = [
  // === A) ENERGY DRINKS, SOFT DRINKS, JUICES & PACKAGED BEVERAGES (ml) ===
  item("Red Bull Original", "redbull, red bull energy drink, energy drink", "1 can (250ml)", 250, 45, 0, 11.0, 0, 0, "packaged"),
  item("Red Bull Sugarfree", "redbull sugarfree, red bull zero, sugar free energy drink", "1 can (250ml)", 250, 3, 0, 0.4, 0, 0, "packaged"),
  item("Monster Energy Original", "monster energy, monster drink, green monster, energy drink", "1 can (350ml)", 350, 46, 0, 11.4, 0, 0, "packaged"),
  item("Monster Energy Ultra Zero / White", "monster white, monster zero, sugar free monster, energy drink", "1 can (350ml)", 350, 3, 0, 0.8, 0, 0, "packaged"),
  item("Sting Energy Drink", "sting red, sting bottle, energy drink", "1 bottle (250ml)", 250, 32, 0, 8.0, 0, 0, "packaged"),
  item("Hell Energy Classic", "hell energy drink, hell classic, energy drink", "1 can (250ml)", 250, 46, 0, 11.2, 0, 0, "packaged"),
  item("Gatorade Sports Drink", "gatorade blue, gatorade orange, sports drink, electrolyte drink", "1 bottle (500ml)", 500, 25, 0, 6.2, 0, 0, "packaged"),
  item("Electral / ORS Drink", "electral ors, ors water, rehydration drink", "1 glass (200ml)", 200, 14, 0, 3.5, 0, 0, "packaged"),

  item("Coca-Cola", "coke, cocacola, cola, cold drink, soft drink", "1 can (300ml)", 300, 44, 0, 10.9, 0, 0, "packaged"),
  item("Coca-Cola Zero Sugar", "coke zero, cocacola zero, zero sugar coke, cold drink", "1 can (300ml)", 300, 0.3, 0, 0, 0, 0, "packaged"),
  item("Diet Coke", "diet cocacola, sugar free coke, cold drink, soft drink", "1 can (300ml)", 300, 0.3, 0, 0, 0, 0, "packaged"),
  item("Pepsi", "pepsi cola, cold drink, soft drink", "1 can (300ml)", 300, 43, 0, 10.8, 0, 0, "packaged"),
  item("Pepsi Black Zero Sugar", "pepsi zero, diet pepsi, cold drink", "1 can (300ml)", 300, 0.3, 0, 0, 0, 0, "packaged"),
  item("Thums Up", "thumbs up, thumsup, strong cola, cold drink, soft drink", "1 can (300ml)", 300, 42, 0, 10.5, 0, 0, "packaged"),
  item("Sprite", "lemon lime soda, cold drink, soft drink", "1 can (300ml)", 300, 45, 0, 11.2, 0, 0, "packaged"),
  item("Limca", "lime cold drink, nimbu soda, soft drink", "1 can (300ml)", 300, 40, 0, 10.0, 0, 0, "packaged"),
  item("7Up", "seven up, lemon soda, cold drink, soft drink", "1 can (300ml)", 300, 44, 0, 11.0, 0, 0, "packaged"),
  item("Mountain Dew", "dew, citrus cold drink, soft drink", "1 can (300ml)", 300, 48, 0, 12.0, 0, 0, "packaged"),
  item("Fanta Orange", "orange cold drink, fanta soda, soft drink", "1 can (300ml)", 300, 52, 0, 13.0, 0, 0, "packaged"),
  item("Mirinda", "mirinda orange, orange soda, cold drink, soft drink", "1 can (300ml)", 300, 53, 0, 13.2, 0, 0, "packaged"),
  item("Appy Fizz", "apple fizz, sparkling apple drink, cold drink", "1 bottle (250ml)", 250, 56, 0, 14.0, 0, 0, "packaged"),
  item("Lahori Zeera / Jeera Soda", "lahori jeera, masala jeera soda, zeera drink, cold drink", "1 bottle (160ml)", 160, 44, 0, 11.0, 0, 0, "packaged"),
  item("Nimbooz", "7up nimbooz, lemon masala drink, nimbu pani", "1 bottle (250ml)", 250, 38, 0, 9.5, 0, 0, "packaged"),
  item("Club Soda / Plain Soda", "plain soda, sparkling water, soda water, carbonated water", "1 glass (250ml)", 250, 0, 0, 0, 0, 0, "packaged"),
  item("Ginger Ale", "schweppes ginger ale, ginger soda, soft drink", "1 can (250ml)", 250, 36, 0, 9.0, 0, 0, "packaged"),
  item("Tonic Water", "indian tonic water, schweppes tonic water", "1 can (250ml)", 250, 34, 0, 8.5, 0, 0, "packaged"),

  item("Maaza Mango", "maaza mango drink, mango juice pack", "1 pack (200ml)", 200, 58, 0.1, 14.4, 0, 0.2, "packaged"),
  item("Frooti Mango", "frooti tetra pack, mango drink", "1 pack (200ml)", 200, 59, 0.1, 14.6, 0, 0.2, "packaged"),
  item("Slice Mango", "slice mango bottle, mango juice", "1 bottle (200ml)", 200, 62, 0.1, 15.4, 0, 0.2, "packaged"),
  item("Real Mixed Fruit Juice", "real fruit power mixed fruit, packaged juice", "1 pack (200ml)", 200, 54, 0.2, 13.2, 0, 0.3, "packaged"),
  item("Real Orange Juice", "real fruit power orange, packaged orange juice", "1 pack (200ml)", 200, 48, 0.4, 11.6, 0, 0.2, "packaged"),
  item("Real Guava Juice", "real guava nectar, amrud juice pack", "1 pack (200ml)", 200, 56, 0.3, 13.8, 0, 0.4, "packaged"),
  item("Tropicana Orange Juice", "tropicana 100 orange, packaged orange juice", "1 pack (200ml)", 200, 46, 0.6, 10.8, 0, 0.2, "packaged"),
  item("Paper Boat Aamras", "paper boat mango aamras, aamras pack", "1 pack (200ml)", 200, 66, 0.3, 16.0, 0.1, 0.5, "packaged"),
  item("Paper Boat Jaljeera", "jal jeera drink, paper boat jaljeera", "1 pack (200ml)", 200, 24, 0.1, 5.8, 0, 0.1, "packaged"),
  item("Paper Boat Aam Panna", "raw mango panna drink, kairi panna", "1 pack (200ml)", 200, 54, 0.1, 13.4, 0, 0.2, "packaged"),
  item("Amul Kool Kesar / Badam / Elaichi", "amul kool flavoured milk, badam milk bottle, kesar milk", "1 bottle (180ml)", 180, 78, 3.0, 10.5, 2.6, 0, "packaged"),
  item("Amul Kool Cafe", "amul kool coffee milk, cold coffee bottle", "1 bottle (180ml)", 180, 80, 3.1, 11.0, 2.5, 0, "packaged"),
  item("Amul Masti Spiced Buttermilk / Chaas", "amul chaas tetra pack, masala chach, packaged buttermilk", "1 pack (200ml)", 200, 32, 1.4, 2.2, 1.8, 0, "packaged"),
  item("Amul Sweet Lassi", "amul lassi tetra pack, packaged sweet lassi", "1 pack (200ml)", 200, 74, 2.4, 11.2, 2.1, 0, "packaged"),
  item("Fresh Tender Coconut Water / Daab", "nariyal pani, daab water, tender coconut water", "1 glass (250ml)", 250, 19, 0.4, 4.2, 0.1, 0, "indian"),
  item("Sugarcane Juice / Ganne ka Ras", "ganne ka ras, akher rosh, fresh sugarcane juice", "1 glass (250ml)", 250, 74, 0.2, 18.2, 0, 0, "indian"),

  // === B) FAMOUS SOUTH & NORTH INDIAN SWEETS (MITHAI) ===
  item("Mysore Pak (Regular)", "mysore pak, classic besan mysore pak, south indian sweet", "1 piece (40g)", 40, 475, 4.5, 56.0, 26.0, 1.2, "regional", "South India"),
  item("Ghee Mysore Pak", "special ghee mysore pak, melt in mouth mysore pak, nei mysore pak", "1 piece (40g)", 40, 510, 4.2, 50.0, 32.5, 1.0, "regional", "South India"),
  item("Badam Mysore Pak", "almond mysore pak, kaju badam mysore pak", "1 piece (40g)", 40, 495, 6.2, 51.0, 29.5, 1.8, "regional", "South India"),
  item("Karupatti Mysore Pak", "palm jaggery mysore pak, karupatti sweet", "1 piece (40g)", 40, 460, 4.6, 54.0, 25.0, 1.4, "regional", "South India"),

  item("Besan Laddu", "besan ladoo, magad laddu, chickpea flour laddu", "1 piece (40g)", 40, 468, 8.2, 52.0, 25.0, 2.4, "indian"),
  item("Motichoor / Mothi Laddu", "motichoor ladoo, motichur laddu, boondi moti laddu", "1 piece (45g)", 45, 392, 4.2, 56.0, 16.5, 1.1, "indian"),
  item("Boondi Laddu", "boondi ladoo, yellow boondi laddu, bundi laddu", "1 piece (45g)", 45, 398, 4.5, 58.0, 16.2, 1.2, "indian"),
  item("Maa Laddu (Moong Dal Laddu)", "maa ladoo, roasted moong besan ghee laddu, tamil maa laddu", "1 piece (40g)", 40, 445, 9.4, 52.0, 22.0, 2.8, "regional", "South India"),
  item("Millet Laddu", "thinai laddu, bajra jowar millet ladoo, healthy millet laddu", "1 piece (35g)", 35, 385, 7.6, 56.0, 14.5, 3.6, "indian"),
  item("Ragi Laddu", "finger millet ladoo, nachni laddu, kezhvaragu laddu", "1 piece (35g)", 35, 378, 6.8, 57.0, 13.8, 4.0, "regional", "South India"),
  item("Gond / Gundh Laddu", "gond ke laddu, winter edible gum dry fruit ladoo, dinkache ladoo", "1 piece (45g)", 45, 455, 6.5, 48.0, 26.0, 2.5, "regional", "North India"),

  item("Kaju Katli / Kaju Burfi", "kaju barfi, cashew fudge, kaju katri", "1 piece (20g)", 20, 482, 10.2, 52.0, 26.0, 1.6, "indian"),
  item("Fig Katli (Anjeer Katli)", "anjeer barfi, anjeer dry fruit katli", "1 piece (25g)", 25, 420, 7.2, 56.0, 18.5, 3.8, "indian"),
  item("Coconut Burfi", "nariyal barfi, thengai burfi, kopra pak", "1 piece (35g)", 35, 412, 3.6, 52.0, 21.0, 3.5, "regional", "South India"),
  item("Besan Burfi", "gram flour barfi, besan chakki", "1 piece (35g)", 35, 456, 7.8, 54.0, 23.0, 2.2, "indian"),
  item("Milk Barfi", "khoya barfi, mawa barfi, plain burfi", "1 piece (35g)", 35, 388, 9.2, 50.0, 16.8, 0, "indian"),
  item("Mango Barfi", "aam barfi, mango khoya burfi", "1 piece (35g)", 35, 368, 7.4, 54.0, 13.8, 0.6, "indian"),
  item("Rose Milk Burfi", "gulkand barfi, rose flavoured milk burfi", "1 piece (35g)", 35, 382, 8.6, 52.0, 15.6, 0.2, "indian"),

  item("Milk Peda", "mawa peda, doodh peda, mathura peda", "1 piece (25g)", 25, 374, 9.5, 51.0, 14.8, 0, "indian"),
  item("Kesar Peda", "saffron milk peda, rajkot kesar peda", "1 piece (25g)", 25, 380, 9.4, 52.0, 15.0, 0, "indian"),
  item("Makhan Peda", "sweet fried mawa peda, makkhan bada", "1 piece (40g)", 40, 410, 6.5, 55.0, 18.2, 0, "regional", "North India"),
  item("Thiratipal / Milk Cake", "kalakand milk cake, alwar milk cake, palgova, therattipal", "1 piece (40g)", 40, 392, 9.8, 49.5, 17.2, 0, "indian"),
  item("Basundi", "thick sweetened saffron milk, gujarati basundi, rabri", "1 katori (100g)", 100, 215, 6.2, 24.5, 10.2, 0.2, "regional", "West India"),
  item("Cham Cham", "chomchom, bengali mawa chamcham, chhena sweet", "1 piece (50g)", 50, 265, 5.4, 48.0, 5.8, 0, "regional", "East India"),
  item("Nolen Gur Cham Cham", "jaggery chamcham, date palm gur chomchom", "1 piece (50g)", 50, 272, 5.4, 49.5, 6.0, 0, "regional", "East India"),
  item("Nolen Gur Rasgulla", "gurer rosogolla, nolen gur roshogolla, jaggery rasgulla", "1 piece (50g)", 50, 198, 4.2, 41.0, 1.8, 0, "regional", "East India"),
  item("Nolen Gur Kacha Golla", "kacha golla, gur sandesh, bengali chhena sweet", "1 piece (35g)", 35, 285, 9.4, 37.0, 10.8, 0, "regional", "East India"),
  item("Gulab Jamun", "khoya gulab jamun, kala jamun", "1 piece (50g)", 50, 315, 4.5, 46.5, 12.2, 0.3, "indian"),
  item("Agra Petha", "dry winter melon sweet, sada petha", "1 piece (40g)", 40, 295, 0.4, 73.0, 0.2, 0.8, "regional", "North India"),
  item("Angoori Petha", "kesar angoori petha, mini syrup petha", "2 pieces (40g)", 40, 260, 0.4, 64.5, 0.2, 0.6, "regional", "North India"),

  item("Wheat Halwa / Tirunelveli Halwa", "nellai iruttukadai halwa, glossy wheat ghee halwa", "1 katori (100g)", 100, 368, 2.2, 52.0, 16.8, 0.5, "regional", "South India"),
  item("Milk Halwa", "pal halwa, kerala white milk halwa", "1 piece (45g)", 45, 385, 5.2, 54.0, 16.5, 0.2, "regional", "South India"),
  item("Dry Fruit Halwa", "karachi halwa, bombay ice halwa with nuts", "1 piece (45g)", 45, 396, 3.2, 58.0, 16.8, 1.0, "indian"),
  item("Sohan Halwa", "multani sohan halwa, crunchy caramelised wheat halwa", "1 piece (35g)", 35, 472, 5.8, 56.0, 24.5, 1.2, "regional", "North India"),
  item("Gajar / Carrot Halwa", "gajar ka halwa, gajrela, carrot pudding", "1 katori (100g)", 100, 224, 3.8, 28.5, 10.6, 1.6, "regional", "North India"),
  item("Banana Halwa", "kerala pazham halwa, nendran banana halwa", "1 piece (45g)", 45, 342, 1.6, 56.0, 12.5, 1.4, "regional", "South India"),
  item("Soan Papdi", "patisa, flaky besan sweet, haldiram soan papdi", "1 piece (25g)", 25, 492, 5.2, 65.0, 23.0, 1.0, "indian"),
  item("Kaju Soan Papdi", "cashew soan papdi, flaky kaju patisa", "1 piece (25g)", 25, 505, 6.0, 63.0, 24.5, 1.2, "indian"),
  item("Jalebi", "crispy jalebi, jilapi, hot sugar syrup jalebi", "1 piece (35g)", 35, 345, 2.6, 56.0, 12.2, 0.4, "indian"),
  item("Paneer Jalebi", "chhena jalebi, mawa jalebi, chenna jilipi", "1 piece (40g)", 40, 362, 6.4, 48.0, 16.0, 0.2, "regional", "North India"),
  item("Jangri / Imarti", "urad dal jangiri, orange imarti sweet", "1 piece (45g)", 45, 358, 4.2, 54.0, 13.8, 0.8, "regional", "South India"),
  item("Badhusha / Balushahi", "badusha sweet, flaky syrup doughnut", "1 piece (50g)", 50, 418, 4.4, 56.0, 19.5, 0.6, "indian"),
  item("Chandrakala", "gujiya moon sweet, stuffed khoya chandrakala", "1 piece (55g)", 55, 425, 5.8, 54.0, 20.5, 0.8, "indian"),
  item("Athirasam", "adhirasam, jaggery rice doughnut, kajjaya", "1 piece (45g)", 45, 372, 3.2, 62.0, 12.5, 1.2, "regional", "South India"),
  item("Ghewar", "rajasthani malai ghevar, honeycomb sweet disc", "1 piece (80g)", 80, 435, 5.4, 52.0, 22.8, 0.5, "regional", "North India"),
  item("Mohanthal", "gujarati besan fudge, rich saffron mohanthal", "1 piece (40g)", 40, 464, 7.6, 51.0, 25.5, 2.0, "regional", "West India"),
  item("Peanut Chikki", "sing chikki, moongphali gajak, groundnut brittle", "1 piece (25g)", 25, 498, 12.8, 54.0, 25.5, 4.2, "indian"),
  item("Baklava", "pistachio almond baklava, filo pastry nut sweet", "1 piece (35g)", 35, 442, 7.2, 46.0, 25.5, 2.2, "western"),
  item("Sweet Boondi", "prasad meethi boondi, saffron sweet boondi", "1 katori (50g)", 50, 388, 4.2, 60.0, 14.5, 1.0, "indian"),

  // === C) FAMOUS INDIAN SAVOURIES & NAMKEEN ===
  item("Madras Mixture", "south indian mixture, spicy boondi sev peanut mixture", "1 katori (30g)", 30, 520, 11.2, 48.0, 31.5, 4.2, "regional", "South India"),
  item("Bombay Mixture", "bombay bhel namkeen, chana dal sev peanut mixture", "1 katori (30g)", 30, 512, 11.5, 50.0, 29.5, 4.0, "regional", "West India"),
  item("Cornflakes Mixture", "makai chivda, crispy cornflakes dryfruit mixture", "1 katori (30g)", 30, 505, 8.2, 54.0, 28.5, 3.0, "indian"),
  item("Aval Mixture (Poha Chivda)", "poha chivda, thin avalakki mixture", "1 katori (30g)", 30, 495, 7.6, 56.0, 26.5, 3.2, "indian"),
  item("Dal Mixture (Chana & Moong Dal Namkeen)", "dalmoth, fried chana moong dal mixture", "1 katori (30g)", 30, 488, 16.5, 48.0, 25.5, 6.0, "indian"),
  item("Millet Mixture", "healthy millet namkeen mixture, navadhanya mixture", "1 katori (30g)", 30, 472, 10.5, 55.0, 23.0, 5.2, "indian"),
  item("Ragi Mixture", "finger millet crunchy mixture, ragi namkeen", "1 katori (30g)", 30, 468, 9.2, 56.0, 22.8, 5.6, "regional", "South India"),
  item("Pudina Mixture", "mint spicy mixture, pudina namkeen", "1 katori (30g)", 30, 515, 10.6, 49.0, 30.8, 4.0, "indian"),
  item("Kara Boondi", "masala fried boondi, spicy garlic kara boondi", "1 katori (30g)", 30, 528, 10.8, 46.0, 33.5, 3.8, "regional", "South India"),
  item("Omapodi", "fine ajwain besan sev, nylon sev", "1 katori (30g)", 30, 535, 12.2, 45.0, 34.0, 4.2, "regional", "South India"),
  item("Palak Sev", "spinach gram flour sev, green palak sev", "1 katori (30g)", 30, 518, 11.8, 47.0, 31.5, 4.5, "indian"),
  item("Karasev / Karachevu", "pepper garlic thick sev, tirunelveli karasev", "1 katori (30g)", 30, 525, 11.4, 46.5, 32.5, 4.0, "regional", "South India"),
  item("Kara Pori / Masala Puffed Rice", "masala murmura, bhadang, spicy jhal muri base", "1 katori (30g)", 30, 425, 7.2, 72.0, 11.8, 2.2, "regional", "South India"),

  item("Butter Murukku", "benne murukku, butter chakli", "2 pieces (30g)", 30, 495, 7.4, 61.0, 24.5, 2.8, "regional", "South India"),
  item("Ribbon Murukku", "ribbon pakoda, nada murukku, ola pakoda", "1 katori (30g)", 30, 510, 9.2, 55.0, 28.0, 3.5, "regional", "South India"),
  item("Ellu / Sesame Murukku", "til chakli, black sesame murukku", "2 pieces (30g)", 30, 498, 8.2, 58.0, 25.8, 3.4, "regional", "South India"),
  item("Garlic Murukku", "poondu murukku, spicy garlic chakli", "2 pieces (30g)", 30, 490, 7.8, 60.0, 24.2, 3.0, "regional", "South India"),
  item("Mullu Murukku", "thorny rice murukku, chakli", "1 piece (25g)", 25, 488, 7.2, 62.0, 23.5, 2.8, "regional", "South India"),
  item("Thenkuzhal Murukku", "thenkulal murukku, white rice urad murukku", "1 piece (25g)", 25, 485, 7.5, 63.0, 22.8, 2.6, "regional", "South India"),
  item("Kai Murukku", "hand-twisted traditional murukku, manapparai kai murukku", "1 piece (30g)", 30, 492, 7.6, 61.0, 24.0, 2.8, "regional", "South India"),
  item("Achu Murukku (Rose Cookies)", "achappam, south indian rose cookie", "2 pieces (30g)", 30, 478, 5.2, 64.0, 22.0, 1.2, "regional", "South India"),
  item("Sweet Murukku / Manogaram", "jaggery coated murukku, manoharam sweet", "1 piece (35g)", 35, 452, 6.2, 66.0, 18.0, 2.0, "regional", "South India"),
  item("Thattai (Crispy Rice Cracker)", "nippattu, chekkalu, crispy spiced rice disc", "2 pieces (30g)", 30, 496, 8.0, 58.0, 25.5, 3.2, "regional", "South India"),
  item("Uppu Seedai", "salted tiny rice balls, krishna jayanthi seedai", "1 katori (30g)", 30, 482, 6.8, 62.0, 23.0, 2.2, "regional", "South India"),
  item("Vella / Sweet Seedai", "jaggery rice balls, sweet seedai", "1 katori (30g)", 30, 445, 5.6, 67.0, 17.2, 2.0, "regional", "South India"),
  item("Melagu Vadai (Pepper Vada)", "hanuman vada, crispy black pepper urad vadai", "1 piece (40g)", 40, 385, 11.2, 42.0, 19.0, 3.6, "regional", "South India"),

  item("Onion Pakoda", "kanda bhajiya, pyaz pakora, crispy onion pakoda", "1 plate (100g)", 100, 285, 6.4, 31.0, 15.0, 3.2, "indian"),
  item("Ribbon Pakoda", "besan rice ribbon pakoda, spicy strips", "1 katori (30g)", 30, 512, 9.4, 54.0, 28.5, 3.6, "regional", "South India"),
  item("Masala Groundnut / Peanut", "sing bhujiya, masala peanuts, kadalai pakoda", "1 katori (30g)", 30, 545, 19.5, 28.0, 39.0, 5.5, "indian"),
  item("Roasted Chana Dal", "pottukadalai, daliya split roasted chickpeas", "1 katori (30g)", 30, 378, 21.5, 58.0, 5.8, 11.0, "indian"),
  item("Mathri", "masala mathri, flaky punjabi mathi cracker", "2 pieces (40g)", 40, 498, 7.6, 54.0, 27.5, 2.4, "regional", "North India"),
  item("Aloo Papdi", "crispy chaat papdi, potato besan papdi", "1 katori (30g)", 30, 495, 7.2, 58.0, 26.0, 2.6, "indian"),
  item("Gathiya", "bhavnagari gathiya, vanela gathiya, gujarati besan snack", "1 katori (30g)", 30, 530, 11.8, 46.0, 33.0, 4.0, "regional", "West India"),
  item("Dry Roasted Salted Cashews", "roasted kaju salted, masala cashew", "1 katori (30g)", 30, 578, 17.5, 31.0, 44.0, 3.2, "indian"),
  item("Dry Roasted Pepper Cashews", "black pepper roasted kaju, kali mirch kaju", "1 katori (30g)", 30, 575, 17.5, 31.5, 43.5, 3.2, "indian"),
  item("Dry Roasted Salted Almonds", "roasted badam salted, roasted almonds", "1 katori (30g)", 30, 595, 21.2, 20.5, 51.0, 11.5, "indian"),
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
const insertedForSql = [];

for (const row of DRINKS_AND_SWEETS) {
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
  insertedForSql.push(row);
  addedCount++;
}

fs.writeFileSync(jsonPath, JSON.stringify(existing));

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

const sqlValues = DRINKS_AND_SWEETS.map(
  (it) =>
    `  (${sqlStr(it.name)}, ${sqlStr(it.local_names)}, ${sqlStr(
      it.serving_label
    )}, ${it.serving_grams}, ${it.kcal_100g}, ${it.protein_100g}, ${
      it.carbs_100g
    }, ${it.fat_100g}, ${it.fiber_100g}, ${sqlStr(it.diet_type)}, ${sqlStr(
      it.source
    )}, ${sqlStr(it.cuisine)}, ${sqlStr(it.region)}, true)`
);

const sqlContent = `-- KAIZEN: Cold Drinks, Energy Drinks, Juices, Indian Sweets & Savouries Seed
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
  `Done! Drinks & Sweets added: ${addedCount} (skipped duplicates: ${skippedCount}). Total offline catalog: ${existing.length}. SQL written to supabase/seed_drinks_and_sweets.sql.`
);
