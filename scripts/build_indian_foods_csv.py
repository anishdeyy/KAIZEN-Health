"""
Converts INDB.xlsx in the project root + a curated 100+ Everyday Indian Staples
& Regional Aliases Pack into Supabase-ready indian_foods.csv (and public/data/indian_foods.json)
matching public.foods columns:
name, local_names, serving_label, serving_grams, kcal_100g, protein_100g,
carbs_100g, fat_100g, fiber_100g, diet_type, source

Uses Python standard library (zipfile + xml.etree.ElementTree) so it runs
without requiring openpyxl or pandas.
"""

import csv
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile

NS_URI = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS = {"m": NS_URI}

NON_VEG_PATTERN = re.compile(
    r"\b(chicken|mutton|fish|prawn|prawns|shrimp|meat|keema|lamb|goat|beef|pork|crab|lobster|tuna|salmon|sardine|mackerel|pomfret|rohu|hilsa|anchovy|duck|turkey|bacon|ham|sausage|salami|seafood)\b",
    re.IGNORECASE,
)
EGG_PATTERN = re.compile(
    r"\b(egg|eggs|omelette|omelet|bhurji|anda|poached|scrambled|frittata)\b",
    re.IGNORECASE,
)
HIGH_FAT_ALLOWLIST = re.compile(
    r"\b(oil|ghee|butter|margarine|mayonnaise|almond|almonds|cashew|cashews|walnut|walnuts|pistachio|hazelnut|pecan|flax|chia|sesame|sunflower|pumpkin|seed|seeds|nut|nuts)\b",
    re.IGNORECASE,
)
COOKED_DISH_EXCLUSION = re.compile(
    r"\b(poori|puri|bhatura|kofta|curry|sabzi|pakora|pakoda|bonda|samosa|kachori|mathri|cutlet|vada|vadai|toast|burger|cheela|chilla|raita|bhalla|gulab|gunjia|ghujia|mal pua|pulao|uttapam|manchurian|murukku|sev|papdi|chips|fritters|chaat|bhel|kebab|chops|nugget|finger|orly|baghar|tadka|pickle|aachar|burfi|namak|roll|balls|soup|paneer|fish|chicken|mutton|egg)\b",
    re.IGNORECASE,
)

# Curated Everyday Indian Staples & Regional Aliases Pack (105 verified dishes)
# Tuple format:
# (name, local_names, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type)
CURATED_STAPLES = [
    # --- Breads & Rotis ---
    ("Whole Wheat Roti (Phulka / Chapati)", "roti, phulka, chapati, fulka, wheat roti, chapathi", "1 medium roti", 35.0, 297.0, 9.6, 56.0, 3.8, 7.2, "veg"),
    ("Ghee Roti / Butter Phulka", "ghee roti, butter chapati, tawa roti with ghee", "1 medium roti", 38.0, 340.0, 8.8, 51.0, 11.0, 6.5, "veg"),
    ("Tandoori Roti", "tandoori roti, restaurant wheat roti", "1 medium roti", 55.0, 275.0, 8.5, 52.0, 3.2, 5.5, "veg"),
    ("Plain Paratha", "paratha, tawa paratha, triangle paratha, parantha", "1 medium paratha", 65.0, 326.0, 7.2, 46.0, 12.5, 4.8, "veg"),
    ("Aloo Paratha", "aloo paratha, potato stuffed paratha, aalu parantha", "1 medium paratha", 120.0, 245.0, 5.6, 36.5, 8.5, 3.8, "veg"),
    ("Paneer Paratha", "paneer paratha, cottage cheese stuffed paratha", "1 medium paratha", 130.0, 272.0, 10.4, 31.0, 11.8, 3.4, "veg"),
    ("Gobhi Paratha", "gobi paratha, cauliflower stuffed paratha", "1 medium paratha", 120.0, 232.0, 5.8, 34.0, 8.0, 4.0, "veg"),
    ("Methi Thepla", "thepla, gujarati methi thepla, fenugreek flatbread", "1 medium thepla", 40.0, 290.0, 7.8, 43.0, 9.5, 5.0, "veg"),
    ("Jowar Bhakri", "bhakri, jowar bhakri, sorghum roti, jolada rotti", "1 medium bhakri", 65.0, 255.0, 7.5, 52.0, 1.8, 6.8, "veg"),
    ("Bajra Roti / Bhakri", "bajra roti, pearl millet bhakri, bajri rotla", "1 medium roti", 65.0, 268.0, 8.2, 50.0, 3.8, 7.0, "veg"),
    ("Missi Roti", "missi roti, besan wheat roti", "1 medium roti", 50.0, 285.0, 11.2, 46.0, 6.2, 7.5, "veg"),
    ("Makki Ki Roti", "makki ki roti, cornmeal flatbread, punjabi makke di roti", "1 medium roti", 70.0, 260.0, 5.8, 50.0, 4.2, 5.2, "veg"),
    ("Puri (Poori / Luchi)", "puri, poori, luchi, fried wheat poori", "1 small puri", 25.0, 315.0, 7.5, 44.0, 12.0, 3.2, "veg"),
    ("Bhatura", "bhatura, bhature, chole bhature bread", "1 small bhatura", 50.0, 325.0, 7.4, 46.0, 12.2, 2.0, "veg"),
    ("Plain Naan", "naan, tandoori naan, maida naan", "1 medium naan", 85.0, 290.0, 8.2, 52.0, 5.2, 2.2, "veg"),
    ("Butter Naan", "butter naan, garlic butter naan", "1 medium naan", 95.0, 330.0, 7.8, 48.0, 11.5, 2.0, "veg"),
    ("Kulcha (Plain / Amritsari)", "kulcha, amritsari kulcha, aloo kulcha", "1 medium kulcha", 90.0, 295.0, 7.6, 49.0, 7.5, 2.8, "veg"),

    # --- Breakfast Staples ---
    ("Kanda Poha (Flattened Rice)", "poha, kanda poha, batata poha, chivda, avalakki", "1 katori", 150.0, 138.0, 2.9, 24.5, 3.2, 1.8, "veg"),
    ("Vegetable Upma", "upma, suji upma, rava upma, uppittu", "1 katori", 150.0, 132.0, 3.6, 21.0, 3.8, 2.1, "veg"),
    ("Steamed Idli", "idli, rava idli, rice idli, south indian idli", "1 medium idli", 45.0, 135.0, 4.1, 27.5, 0.8, 1.4, "veg"),
    ("Plain Dosa", "dosa, sada dosa, crispy rice dosa", "1 medium dosa", 80.0, 175.0, 4.4, 31.0, 3.6, 1.5, "veg"),
    ("Masala Dosa", "masala dosa, potato masala dosa", "1 medium dosa", 180.0, 168.0, 3.9, 26.5, 5.1, 2.1, "veg"),
    ("Pesarattu (Moong Dal Dosa)", "pesarattu, green moong dosa, moong dal chilla", "1 medium dosa", 95.0, 165.0, 8.6, 23.0, 4.2, 4.0, "veg"),
    ("Besan Chilla (Savory Chickpea Pancake)", "besan chilla, besan cheela, gram flour pancake, pudla", "1 medium chilla", 80.0, 185.0, 9.2, 22.0, 6.5, 4.5, "veg"),
    ("Moong Dal Chilla", "moong dal chilla, yellow moong cheela", "1 medium chilla", 80.0, 172.0, 9.8, 21.5, 5.0, 3.8, "veg"),
    ("Onion Uttapam", "uttapam, onion tomato uttapam, oothappam", "1 medium uttapam", 140.0, 158.0, 4.2, 27.0, 3.5, 1.9, "veg"),
    ("Medu Vada (Urad Dal Vada)", "medu vada, urad dal vada, sambar vada", "1 medium vada", 50.0, 265.0, 7.8, 30.0, 12.5, 3.0, "veg"),
    ("Daliya (Broken Wheat Porridge)", "daliya, dalia khichdi, cracked wheat porridge", "1 katori", 180.0, 96.0, 3.1, 18.0, 1.2, 2.8, "veg"),
    ("Rolled Oats (Cooked with Water/Milk)", "oats, masala oats, oatmeal porridge", "1 bowl", 200.0, 92.0, 3.8, 15.0, 1.8, 2.4, "veg"),
    ("Sabudana Khichdi", "sabudana khichdi, sago khichdi, tapioca pearls", "1 katori", 150.0, 195.0, 2.1, 35.0, 5.2, 0.8, "veg"),
    ("Aloo Poha", "aloo poha, potato poha", "1 katori", 150.0, 146.0, 2.6, 25.5, 3.6, 1.7, "veg"),
    ("Brown Bread Toast", "brown bread, whole wheat bread, atta bread slice", "1 slice", 30.0, 248.0, 8.8, 46.0, 3.0, 5.2, "veg"),
    ("White Bread Slice", "white bread, sandwich bread slice", "1 slice", 28.0, 265.0, 7.8, 50.5, 3.2, 2.4, "veg"),

    # --- Dals, Pulses & Legumes ---
    ("Dal Tadka (Toor / Arhar Dal)", "dal tadka, yellow dal, toor dal, arhar dal, dal fry", "1 katori", 150.0, 118.0, 5.8, 15.5, 3.6, 3.2, "veg"),
    ("Moong Dal (Yellow Split Lentil)", "moong dal, mung dal, yellow moong dal, light home dal", "1 katori", 150.0, 102.0, 6.2, 14.5, 2.1, 2.8, "veg"),
    ("Masoor Dal (Red Lentil)", "masoor dal, kali masoor, red lentil curry", "1 katori", 150.0, 106.0, 6.4, 15.0, 2.2, 3.0, "veg"),
    ("Dal Makhani", "dal makhani, black urad dal, makhni dal", "1 katori", 150.0, 158.0, 5.6, 14.2, 8.6, 3.4, "veg"),
    ("Chana Dal", "chana dal, bengal gram dal, chana dal fry", "1 katori", 150.0, 132.0, 6.8, 17.5, 3.8, 4.1, "veg"),
    ("Rajma Masala (Kidney Bean Curry)", "rajma, rajma chawal curry, red kidney beans", "1 katori", 150.0, 136.0, 6.2, 18.8, 3.9, 4.6, "veg"),
    ("Chole / Chana Masala (Chickpea Curry)", "chole, chana masala, kabuli chana, pindi chole", "1 katori", 150.0, 148.0, 6.5, 19.5, 4.8, 4.8, "veg"),
    ("Kala Chana Curry (Black Chickpeas)", "kala chana, black chana sabzi, sukha kala chana", "1 katori", 150.0, 134.0, 7.2, 18.0, 3.5, 5.2, "veg"),
    ("Sambar (South Indian Lentil Stew)", "sambar, sambhar, drumstick sambar", "1 katori", 150.0, 68.0, 3.0, 9.5, 1.9, 2.4, "veg"),
    ("Rasam", "rasam, tomato rasam, pepper rasam", "1 katori", 150.0, 34.0, 1.0, 5.5, 0.8, 0.9, "veg"),
    ("Kadhi Pakora", "kadhi, punjabi kadhi pakora, besan dahi kadhi", "1 katori", 150.0, 128.0, 3.8, 11.5, 7.4, 1.4, "veg"),

    # --- Rice & Khichdi ---
    ("Steamed White Rice (Chawal)", "steamed rice, plain chawal, bhat, boiled rice", "1 katori", 150.0, 130.0, 2.7, 28.2, 0.3, 0.4, "veg"),
    ("Jeera Rice", "jeera rice, cumin rice, zeera pulao", "1 katori", 150.0, 162.0, 3.0, 27.5, 4.4, 0.7, "veg"),
    ("Brown Rice (Cooked)", "brown rice, boiled brown chawal", "1 katori", 150.0, 123.0, 2.7, 25.6, 1.0, 1.8, "veg"),
    ("Moong Dal Khichdi", "khichdi, dal khichdi, moong dal khichri", "1 katori", 180.0, 116.0, 4.2, 18.8, 2.6, 1.8, "veg"),
    ("Vegetable Pulao", "veg pulao, vegetable pulao, matar pulao", "1 katori", 160.0, 152.0, 3.4, 24.5, 4.5, 1.9, "veg"),
    ("Veg Biryani", "veg biryani, vegetable dum biryani", "1 bowl", 220.0, 178.0, 4.1, 26.0, 6.2, 2.0, "veg"),
    ("Curd Rice (Dahi Chawal)", "curd rice, thayir sadam, dahi chawal", "1 katori", 160.0, 118.0, 3.4, 19.0, 3.0, 0.5, "veg"),

    # --- Paneer, Soya & High-Protein Veg ---
    ("Paneer (Raw / Fresh Cottage Cheese)", "paneer, raw paneer, malai paneer, cottage cheese", "100g", 100.0, 265.0, 18.3, 3.2, 20.8, 0.0, "veg"),
    ("Low-Fat Paneer", "low fat paneer, toned milk paneer", "100g", 100.0, 185.0, 21.0, 3.5, 9.5, 0.0, "veg"),
    ("Paneer Bhurji", "paneer bhurji, scrambled paneer", "1 katori", 150.0, 228.0, 14.5, 4.8, 16.8, 1.1, "veg"),
    ("Palak Paneer", "palak paneer, spinach paneer curry", "1 katori", 150.0, 168.0, 9.2, 6.2, 11.8, 2.1, "veg"),
    ("Matar Paneer", "matar paneer, mutter paneer, peas paneer curry", "1 katori", 150.0, 174.0, 8.8, 9.4, 11.2, 2.2, "veg"),
    ("Kadai Paneer", "kadai paneer, karahi paneer", "1 katori", 150.0, 196.0, 9.4, 7.6, 14.2, 1.8, "veg"),
    ("Paneer Tikka (Grilled)", "paneer tikka, tandoori paneer tikka", "150g", 150.0, 215.0, 14.8, 5.5, 14.8, 1.0, "veg"),
    ("Soya Chunks (Boiled / Nutrela)", "soya chunks, nutrela, meal maker, boiled soyabean", "1 katori", 100.0, 115.0, 17.5, 10.5, 0.4, 4.2, "veg"),
    ("Soya Chunks Curry / Sabzi", "soya curry, soya chunks masala, nutrela sabzi", "1 katori", 150.0, 134.0, 13.8, 9.8, 4.2, 3.5, "veg"),
    ("Tofu (Firm Soy Paneer)", "tofu, soy paneer, vegan paneer", "100g", 100.0, 112.0, 12.2, 2.4, 6.1, 0.8, "veg"),
    ("Sprouted Moong (Steamed / Salad)", "sprouts, sprouted moong, moong salad, ankoorit moong", "1 katori", 100.0, 86.0, 7.4, 13.5, 0.5, 4.1, "veg"),
    ("Roasted Chana (Bhuna Chana)", "roasted chana, bhuna chana, sattu chana", "1 handful", 35.0, 369.0, 20.5, 58.0, 5.2, 12.0, "veg"),
    ("Sattu Drink (Unsweetened / Salted)", "sattu, chana sattu sharbat, roasted gram flour drink", "1 glass", 250.0, 72.0, 4.2, 11.5, 1.0, 2.2, "veg"),

    # --- Sabzis & Vegetable Curries ---
    ("Aloo Gobhi (Dry)", "aloo gobi, aloo gobhi sabzi, potato cauliflower", "1 katori", 150.0, 108.0, 2.5, 14.2, 4.6, 2.8, "veg"),
    ("Bhindi Masala (Okra / Ladyfinger)", "bhindi, bhindi masala, ladyfinger sabzi", "1 katori", 150.0, 104.0, 2.4, 10.8, 5.6, 3.4, "veg"),
    ("Aloo Matar", "aloo matar, potato peas curry", "1 katori", 150.0, 112.0, 3.1, 15.8, 4.1, 2.7, "veg"),
    ("Baingan Bharta", "baingan bharta, roasted eggplant mash", "1 katori", 150.0, 96.0, 1.9, 10.2, 5.2, 3.2, "veg"),
    ("Mix Veg Sabzi", "mix veg, mixed vegetable curry", "1 katori", 150.0, 115.0, 2.8, 12.5, 5.9, 3.1, "veg"),
    ("Lauki / Ghiya Sabzi (Bottle Gourd)", "lauki sabzi, ghiya, dudhi sabzi", "1 katori", 150.0, 62.0, 1.3, 7.8, 2.9, 1.9, "veg"),
    ("Chana Saag / Sarson Ka Saag", "sarson ka saag, palak saag, mustard greens", "1 katori", 150.0, 98.0, 3.4, 8.2, 5.8, 3.6, "veg"),
    ("Jeera Aloo", "jeera aloo, cumin potato dry", "1 katori", 150.0, 134.0, 2.2, 20.5, 4.8, 2.1, "veg"),
    ("Tinda / Tori Sabzi", "tori sabzi, ridge gourd, tinda sabzi", "1 katori", 150.0, 58.0, 1.2, 7.2, 2.6, 1.8, "veg"),

    # --- Eggs (Eggetarian) ---
    ("Boiled Egg (Ubla Anda)", "boiled egg, ubla anda, whole egg, hard boiled egg", "1 large egg", 50.0, 155.0, 12.6, 1.1, 10.6, 0.0, "egg"),
    ("Egg White (Boiled)", "egg white, safed anda, egg albumen", "1 egg white", 33.0, 52.0, 10.9, 0.7, 0.2, 0.0, "egg"),
    ("Masala Omelette (2 Eggs)", "omelette, masala omelet, anda omelette", "1 omelette (2 eggs)", 120.0, 188.0, 11.4, 2.5, 14.5, 0.4, "egg"),
    ("Egg Bhurji (Anda Bhurji)", "egg bhurji, anda bhurji, scrambled eggs indian", "1 katori", 130.0, 176.0, 11.2, 3.2, 13.0, 0.6, "egg"),
    ("Egg Curry (2 Eggs)", "egg curry, anda curry, egg masala", "1 bowl", 220.0, 145.0, 8.4, 5.8, 9.8, 0.9, "egg"),
    ("Half Fry / Fried Egg", "fried egg, half fry anda, sunny side up", "1 egg", 48.0, 196.0, 12.5, 1.0, 15.3, 0.0, "egg"),

    # --- Non-Veg (Chicken, Fish, Mutton) ---
    ("Chicken Breast (Grilled / Boiled)", "chicken breast, grilled chicken, boiled chicken", "150g", 150.0, 165.0, 31.0, 0.0, 3.6, 0.0, "non_veg"),
    ("Tandoori Chicken (Bone-in)", "tandoori chicken, roasted chicken leg, chicken tikka", "150g", 150.0, 178.0, 24.5, 2.4, 7.5, 0.3, "non_veg"),
    ("Chicken Curry (Home Style)", "chicken curry, murgh curry, chicken masala", "1 katori", 180.0, 162.0, 16.5, 4.8, 8.4, 0.9, "non_veg"),
    ("Butter Chicken (Murgh Makhani)", "butter chicken, murgh makhani", "1 katori", 180.0, 212.0, 14.2, 6.8, 14.2, 0.8, "non_veg"),
    ("Chicken Biryani", "chicken biryani, hyderabadi chicken biryani", "1 bowl", 250.0, 182.0, 10.5, 21.0, 6.2, 1.1, "non_veg"),
    ("Chicken Keema", "chicken keema, minced chicken curry", "1 katori", 150.0, 174.0, 18.4, 3.5, 9.6, 0.6, "non_veg"),
    ("Fish Curry (Rohu / Pomfret)", "fish curry, machli curry, bengali fish curry", "1 katori", 180.0, 138.0, 15.2, 4.2, 6.6, 0.6, "non_veg"),
    ("Grilled Fish Fillet", "grilled fish, baked fish, salmon, surmai", "150g", 150.0, 145.0, 22.0, 0.5, 5.8, 0.0, "non_veg"),
    ("Mutton Curry (Home Style)", "mutton curry, goat curry, lamb curry", "1 katori", 180.0, 205.0, 16.8, 4.0, 13.5, 0.7, "non_veg"),

    # --- Dairy, Shakes & Beverages ---
    ("Curd / Dahi (Plain Whole Milk)", "curd, dahi, yogurt, plain curd", "1 katori", 150.0, 68.0, 3.6, 4.8, 3.8, 0.0, "veg"),
    ("Low-Fat Curd / Dahi", "low fat curd, toned dahi, skim yogurt", "1 katori", 150.0, 52.0, 4.1, 5.1, 1.6, 0.0, "veg"),
    ("Greek Yogurt / Hung Curd", "greek yogurt, hung curd, chakka dahi", "1 katori", 120.0, 88.0, 9.2, 4.0, 3.5, 0.0, "veg"),
    ("Chaas / Buttermilk (Salted)", "chaas, buttermilk, mattha, spiced lassi", "1 glass", 250.0, 28.0, 1.5, 2.4, 1.3, 0.0, "veg"),
    ("Toned Milk (Boiled)", "milk, toned milk, doodh, cow milk", "1 glass", 250.0, 60.0, 3.1, 4.9, 3.0, 0.0, "veg"),
    ("Full Cream Milk", "full cream milk, buffalo milk, malai doodh", "1 glass", 250.0, 88.0, 3.4, 4.8, 6.0, 0.0, "veg"),
    ("Whey Protein (1 Scoop in Water)", "whey protein, protein shake, isolate scoop", "1 scoop (30g)", 30.0, 395.0, 78.0, 8.0, 5.0, 1.0, "veg"),
    ("Masala Chai (With Milk & Sugar)", "chai, masala chai, tea, garam chai", "1 tea cup", 150.0, 48.0, 1.4, 6.8, 1.6, 0.0, "veg"),
    ("Black Coffee / Filter Coffee (Unsweetened)", "black coffee, americano, espresso", "1 cup", 200.0, 2.0, 0.2, 0.3, 0.0, 0.0, "veg"),
    ("Coconut Water (Nariyal Pani)", "coconut water, nariyal pani", "1 glass", 250.0, 19.0, 0.7, 3.7, 0.2, 0.4, "veg"),

    # --- Indian Snacks, Chaat & Fruits ---
    ("Bhel Puri", "bhel puri, bhelpuri, puffed rice chaat", "1 plate", 150.0, 174.0, 4.2, 27.5, 5.2, 2.4, "veg"),
    ("Pani Puri / Golgappa (6 pcs)", "pani puri, golgappa, puchka", "1 plate (6 pcs)", 140.0, 155.0, 3.2, 24.5, 4.8, 1.8, "veg"),
    ("Aloo Samosa", "samosa, punjabi samosa, aloo samosa", "1 medium samosa", 75.0, 268.0, 4.8, 32.0, 13.5, 2.4, "veg"),
    ("Dhokla (Khaman Dhokla)", "dhokla, khaman dhokla, gujarati dhokla", "2 pieces", 80.0, 158.0, 5.6, 24.5, 4.1, 2.1, "veg"),
    ("Aloo Tikki Chaat", "aloo tikki, tikki chaat", "1 plate", 150.0, 185.0, 3.6, 26.0, 7.2, 2.2, "veg"),
    ("Banana (Kela)", "banana, kela, ripe banana", "1 medium banana", 110.0, 89.0, 1.1, 22.8, 0.3, 2.6, "veg"),
    ("Apple (Seb)", "apple, seb", "1 medium apple", 150.0, 52.0, 0.3, 13.8, 0.2, 2.4, "veg"),
    ("Papaya (Papita)", "papaya, papita, ripe papaya", "1 bowl", 150.0, 43.0, 0.5, 10.8, 0.3, 1.7, "veg"),
    ("Almonds (Badam)", "almonds, badam, soaked almonds", "10 almonds (12g)", 12.0, 579.0, 21.2, 21.6, 49.9, 12.5, "veg"),
    ("Peanuts (Roasted Moongfali)", "peanuts, moongfali, singdana, roasted groundnuts", "1 handful (30g)", 30.0, 567.0, 25.8, 16.1, 49.2, 8.5, "veg"),
    ("Desi Ghee", "ghee, desi ghee, cow ghee, clarified butter", "1 tsp (5g)", 5.0, 898.0, 0.0, 0.0, 99.8, 0.0, "veg"),
]


def is_corrupt_outlier(name: str, kcal_100g: float, fat_100g: float) -> bool:
    if kcal_100g <= 550 and fat_100g <= 45:
        return False
    is_pure_fat_or_nut = bool(HIGH_FAT_ALLOWLIST.search(name)) and not bool(
        COOKED_DISH_EXCLUSION.search(name)
    )
    return not is_pure_fat_or_nut


def parse_float(value: str, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    try:
        num = float(value)
        if num != num:  # NaN check
            return default
        return num
    except ValueError:
        return default


def infer_diet_type(name: str) -> str:
    if NON_VEG_PATTERN.search(name):
        return "non_veg"
    if EGG_PATTERN.search(name):
        return "egg"
    return "veg"


def read_xlsx_rows(xlsx_path: str) -> list[dict[str, str]]:
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("m:si", NS):
                text = "".join(t.text or "" for t in si.iter(f"{{{NS_URI}}}t"))
                shared_strings.append(text)

        sheet_root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
        xml_rows = sheet_root.findall(".//m:sheetData/m:row", NS)
        if not xml_rows:
            return []

        col_headers: dict[str, str] = {}
        records: list[dict[str, str]] = []

        for idx, row_el in enumerate(xml_rows):
            row_map: dict[str, str] = {}
            for cell_el in row_el.findall("m:c", NS):
                cell_ref = cell_el.attrib.get("r", "")
                col_letters = "".join(ch for ch in cell_ref if ch.isalpha())
                cell_type = cell_el.attrib.get("t", "")

                if cell_type == "inlineStr":
                    is_el = cell_el.find("m:is", NS)
                    val = (
                        "".join(t.text or "" for t in is_el.iter(f"{{{NS_URI}}}t"))
                        if is_el is not None
                        else ""
                    )
                else:
                    v_el = cell_el.find("m:v", NS)
                    raw_val = v_el.text if v_el is not None and v_el.text is not None else ""
                    if cell_type == "s" and raw_val != "":
                        val = shared_strings[int(raw_val)]
                    else:
                        val = raw_val

                if idx == 0:
                    col_headers[col_letters] = val.strip()
                else:
                    header = col_headers.get(col_letters)
                    if header:
                        row_map[header] = val

            if idx > 0 and row_map:
                records.append(row_map)

        return records


def build_csv(input_xlsx: str = "INDB.xlsx", output_csv: str = "indian_foods.csv") -> None:
    fieldnames = [
        "name",
        "local_names",
        "serving_label",
        "serving_grams",
        "kcal_100g",
        "protein_100g",
        "carbs_100g",
        "fat_100g",
        "fiber_100g",
        "diet_type",
        "source",
    ]

    all_rows: list[dict[str, object]] = []
    seen_names: set[str] = set()
    diet_counts = {"veg": 0, "egg": 0, "non_veg": 0}

    # 1. Insert Curated Everyday Indian Staples first
    for item in CURATED_STAPLES:
        (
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
        ) = item
        seen_names.add(name.lower())
        diet_counts[diet_type] += 1
        all_rows.append(
            {
                "name": name,
                "local_names": local_names,
                "serving_label": serving_label,
                "serving_grams": serving_grams,
                "kcal_100g": kcal_100g,
                "protein_100g": protein_100g,
                "carbs_100g": carbs_100g,
                "fat_100g": fat_100g,
                "fiber_100g": fiber_100g,
                "diet_type": diet_type,
                "source": "Curated+INDB",
            }
        )

    # 2. Append sanitized INDB rows
    removed_outliers = 0
    if os.path.exists(input_xlsx):
        rows = read_xlsx_rows(input_xlsx)
        for r in rows:
            name = (r.get("food_name") or "").strip()
            if not name or name.lower() in seen_names:
                continue

            kcal_100g = round(parse_float(r.get("energy_kcal", ""), 0.0), 2)
            protein_100g = round(parse_float(r.get("protein_g", ""), 0.0), 2)
            carbs_100g = round(parse_float(r.get("carb_g", ""), 0.0), 2)
            fat_100g = round(parse_float(r.get("fat_g", ""), 0.0), 2)
            fiber_100g = round(parse_float(r.get("fibre_g", ""), 0.0), 2)

            if is_corrupt_outlier(name, kcal_100g, fat_100g):
                removed_outliers += 1
                continue

            unit_label = (r.get("servings_unit") or "").strip()
            serving_label = f"1 {unit_label}" if unit_label else "1 serving"

            unit_kcal = parse_float(r.get("unit_serving_energy_kcal", ""), 0.0)
            if kcal_100g > 0 and unit_kcal > 0:
                serving_grams = round((unit_kcal / kcal_100g) * 100.0, 1)
                if serving_grams <= 0 or serving_grams > 2000:
                    serving_grams = 150.0
            else:
                serving_grams = 150.0

            diet_type = infer_diet_type(name)
            diet_counts[diet_type] += 1
            seen_names.add(name.lower())

            all_rows.append(
                {
                    "name": name,
                    "local_names": name,
                    "serving_label": serving_label,
                    "serving_grams": serving_grams,
                    "kcal_100g": kcal_100g,
                    "protein_100g": protein_100g,
                    "carbs_100g": carbs_100g,
                    "fat_100g": fat_100g,
                    "fiber_100g": fiber_100g,
                    "diet_type": diet_type,
                    "source": "INDB",
                }
            )

    with open(output_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row_obj in all_rows:
            writer.writerow(row_obj)

    json_records = [
        {"id": idx + 1, **row_obj} for idx, row_obj in enumerate(all_rows)
    ]
    os.makedirs("public/data", exist_ok=True)
    with open("public/data/indian_foods.json", "w", encoding="utf-8") as jf:
        json.dump(json_records, jf, separators=(",", ":"))

    print(
        f"Generated {output_csv} with {len(all_rows)} foods "
        f"({len(CURATED_STAPLES)} curated staples + {len(all_rows) - len(CURATED_STAPLES)} INDB; "
        f"removed {removed_outliers} corrupt outlier rows; "
        f"veg={diet_counts['veg']}, egg={diet_counts['egg']}, non_veg={diet_counts['non_veg']})."
    )


if __name__ == "__main__":
    build_csv()
