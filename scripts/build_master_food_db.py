"""
DesiMacro AI — Master 30,000+ Multi-Cuisine Food ETL & Sanitizer
----------------------------------------------------------------
Merges and strictly sanitizes 5 open food datasets:
  1. INDB (1,014 cooked Indian recipes from INDB.xlsx)
  2. IFCT 2017 (542 ICMR-NIN raw Indian foods)
  3. Curated Pan-India State Dishes & Multi-State Aliases (185+ entries)
  4. USDA FoodData Central SR Legacy (~7,500+ Western & Global foods)
  5. Open Food Facts India (~20,000+ Indian packaged brand items)

Outputs:
  - scripts/master_foods_30k.csv   (Full 30k+ catalog for Supabase public.foods)
  - public/data/indian_foods.json  (Only is_core_offline=true ~2k core cache for Dexie)

Optional chunked upsert to Supabase:
  If NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY
  are set in .env.local or environment variables, pass --upload (or run directly
  with env vars present) to upsert batches of 500 to public.foods?on_conflict=name.

Uses Python standard library only (no openpyxl/pandas/requests needed).
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import io
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

NS_URI = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS = {"m": NS_URI}

CACHE_DIR = os.path.join("scripts", ".cache")
IFCT_URL = "https://unpkg.com/@ifct2017/compositions/index.csv"
USDA_URL = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip"
OFF_SEARCH_URL = "https://search.openfoodfacts.org/search"
USER_AGENT = "DesiMacroAI-ETL/2.0 (https://desimacro.local)"

NON_VEG_PATTERN = re.compile(
    r"\b(chicken|mutton|fish|prawn|prawns|shrimp|meat|keema|lamb|goat|beef|pork|crab|lobster|tuna|salmon|sardine|mackerel|pomfret|rohu|hilsa|anchovy|duck|turkey|bacon|ham|sausage|salami|seafood|mach|macher|chingri|mangsho|jadoh|surmai|katla|bhetki)\b",
    re.IGNORECASE,
)
EGG_PATTERN = re.compile(
    r"\b(egg|eggs|omelette|omelet|bhurji|anda|poached|scrambled|frittata|dim|dimer)\b",
    re.IGNORECASE,
)
HIGH_FAT_ALLOWLIST = re.compile(
    r"\b(oil|ghee|butter|margarine|mayonnaise|almond|almonds|cashew|cashews|walnut|walnuts|pistachio|hazelnut|pecan|flax|chia|sesame|sunflower|pumpkin|seed|seeds|nut|nuts|peanut)\b",
    re.IGNORECASE,
)
COOKED_DISH_EXCLUSION = re.compile(
    r"\b(poori|puri|luchi|bhatura|kofta|curry|sabzi|pakora|pakoda|bonda|samosa|kachori|mathri|cutlet|vada|vadai|toast|burger|cheela|chilla|raita|bhalla|gulab|gunjia|ghujia|mal pua|pulao|uttapam|manchurian|murukku|sev|papdi|chips|fritters|chaat|bhel|kebab|chops|nugget|finger|orly|baghar|tadka|pickle|aachar|burfi|namak|roll|balls|soup|paneer|fish|chicken|mutton|egg)\b",
    re.IGNORECASE,
)

COUNTABLE_PATTERN = re.compile(
    r"\b(luchi|puri|poori|bhatura|bhature|roti|chapati|chapathi|phulka|ruti|paratha|parantha|parotta|naan|kulcha|bhakri|thepla|idli|dosa|pesarattu|uttapam|vada|vadai|vada pav|dabeli|momo|momos|samosa|pakora|pakoda|cheela|chilla|egg|eggs|anda|dim|roll|bread|slice|biscuit|cookie|sandesh|rasgulla|roshogolla|laddu|ladoo|burfi|litti|appam|puttu|poli|puran poli|thekua|beguni|kachori|fafda|khandvi|dhokla|bagel|muffin|pancake|waffle|burger|sandwich|pizza|banana|apple|orange|bar|scoop)\b",
    re.IGNORECASE,
)

WESTERN_CORE_KEYWORDS = re.compile(
    r"\b(oats|oatmeal|yogurt|greek|avocado|chicken breast|salmon|tuna|turkey|whey|protein|pasta|spaghetti|pizza|hamburger|cheeseburger|steak|beef, ground|bagel|peanut butter|almond butter|blueberries|strawberries|raspberries|blackberries|quinoa|chia|cottage cheese|milk, skim|milk, whole|almond milk|soy milk|cheese, cheddar|cheese, mozzarella|broccoli|spinach|sweet potato|olive oil|butter, salted|bread, whole-wheat|egg, whole|bacon|french fries|rice, white, long-grain|rice, brown|banana|apple|broccoli|kale|cauliflower|tofu, raw|edamame|lentils|chickpeas|black beans|kidney beans|hummus|granola|corn flakes|honey|maple syrup|chocolate, dark|coffee, brewed|tea, brewed|mayonnaise|mustard|ketchup|tortilla|croissant|pancakes|waffles|ice cream)\b",
    re.IGNORECASE,
)

TOP_INDIAN_PACKAGED_BRANDS = [
    "amul",
    "muscleblaze",
    "pintola",
    "epigamia",
    "quaker",
    "yoga bar",
    "britannia",
    "maggi",
    "haldiram",
    "mother dairy",
    "nestle",
    "saffola",
    "tata",
    "mtr",
    "parle",
    "dabur",
    "aashirvaad",
    "milky mist",
    "the whole truth",
    "ritebite",
    "patanjali",
    "kissan",
    "itc",
    "sunfeast",
    "bikano",
    "gits",
    "horlicks",
    "bournvita",
    "slurrp farm",
    "disano",
    "bagrry",
    "kellogg",
    "lays",
    "kurkure",
    "paper boat",
    "amulya",
    "gowardhan",
    "britannia",
    "cadbury",
    "ferrero",
    "nutella",
    "heinz",
    "knorr",
    "yippee",
    "top ramen",
    "optimum nutrition",
    "myprotein",
    "nakpro",
    "avvatar",
    "wellversed",
    "superyou",
    "max protein",
    "gnc",
    "isopure",
    "oreo",
    "doritos",
    "snickers",
    "kitkat",
    "oatly",
    "alpro",
    "barilla",
    "del monte",
]

# Format:
# (name, aliases, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, cuisine, region)
CURATED_REGIONAL_AND_STAPLES = [
    # ==================== EAST INDIA (BENGAL / BIHAR / ODISHA) ====================
    ("Luchi (Bengali Fried Flatbread)", "luchi, puri, poori, bengali luchi, ruchi, maida poori", "1 small luchi", 25.0, 320.0, 6.8, 45.0, 12.6, 1.8, "veg", "regional", "East India"),
    ("Puri (Poori / Luchi)", "puri, poori, luchi, atta poori, fried wheat poori", "1 small puri", 25.0, 315.0, 7.5, 44.0, 12.0, 3.2, "veg", "regional", "Pan-India"),
    ("Shukto (Bengali Mixed Veg Stew)", "shukto, sukto, bengali bitter gourd stew", "1 katori", 150.0, 94.0, 2.5, 9.8, 4.9, 2.8, "veg", "regional", "East India"),
    ("Macher Jhol (Bengali Fish Curry)", "macher jhol, bengali fish curry, rohu fish curry, katla curry, machli jhol", "1 katori", 180.0, 134.0, 14.8, 3.9, 6.4, 0.7, "non_veg", "regional", "East India"),
    ("Kosha Mangsho (Bengali Mutton Curry)", "kosha mangsho, bengali mutton curry, goat curry, bhuna mutton", "1 katori", 180.0, 224.0, 17.5, 4.6, 15.0, 0.8, "non_veg", "regional", "East India"),
    ("Chingri Malai Curry (Prawn Coconut Curry)", "chingri malai curry, prawn curry, malai chingri", "1 katori", 180.0, 168.0, 13.8, 4.5, 10.6, 0.6, "non_veg", "regional", "East India"),
    ("Aloo Posto (Potato Poppy Seed)", "aloo posto, bengali potato poppy seed", "1 katori", 150.0, 152.0, 3.4, 16.5, 8.0, 2.5, "veg", "regional", "East India"),
    ("Cholar Dal (Bengali Sweet Chana Dal)", "cholar dal, bengali chana dal, narikel chana dal", "1 katori", 150.0, 145.0, 6.4, 19.5, 4.5, 3.8, "veg", "regional", "East India"),
    ("Beguni (Fried Eggplant Fritter)", "beguni, brinjal bhajji, baingan pakora", "2 pieces", 70.0, 248.0, 4.8, 26.5, 13.5, 2.6, "veg", "regional", "East India"),
    ("Mishti Doi (Sweetened Curd)", "mishti doi, bengali sweet yogurt, lal doi", "1 katori", 100.0, 132.0, 3.8, 19.5, 4.2, 0.0, "veg", "regional", "East India"),
    ("Sandesh (Bengali Chhena Sweet)", "sandesh, sondesh, nolen gur sandesh", "1 piece", 35.0, 268.0, 9.2, 34.0, 10.6, 0.0, "veg", "regional", "East India"),
    ("Rasgulla (Roshogolla)", "rasgulla, roshogolla, rasagulla, chhena rasgulla", "1 piece", 50.0, 186.0, 4.2, 38.0, 1.8, 0.0, "veg", "regional", "East India"),
    ("Ghugni (White/Yellow Peas Curry)", "ghugni, gugni, matar ghugni, bengali street peas", "1 katori", 150.0, 136.0, 7.1, 19.8, 3.1, 4.8, "veg", "regional", "East India"),
    ("Kolkata Egg Roll", "kolkata egg roll, kathi egg roll, anda roll", "1 roll", 180.0, 226.0, 7.8, 25.5, 10.2, 1.5, "egg", "regional", "East India"),
    ("Mughlai Paratha", "mughlai paratha, moglai porota, egg keema stuffed paratha", "1 paratha", 220.0, 278.0, 9.2, 26.8, 14.8, 1.6, "egg", "regional", "East India"),
    ("Panta Bhat (Fermented Cooked Rice)", "panta bhat, pakhala, fermented water rice, poita bhat", "1 bowl", 200.0, 78.0, 1.6, 17.2, 0.2, 0.3, "veg", "regional", "East India"),
    ("Litti Chokha", "litti chokha, bihari litti, sattu litti", "2 pieces + chokha", 200.0, 212.0, 6.2, 31.5, 6.8, 4.0, "veg", "regional", "East India"),
    ("Sattu Paratha", "sattu paratha, bihari makuni, stuffed gram flour paratha", "1 medium paratha", 120.0, 262.0, 8.8, 36.0, 9.2, 4.5, "veg", "regional", "East India"),
    ("Dalma (Odisha Lentil Veg Stew)", "dalma, odia dalma, toor dal with vegetables", "1 katori", 150.0, 98.0, 5.2, 14.0, 2.4, 3.1, "veg", "regional", "East India"),
    ("Pakhala Bhata (Odisha Watered Rice)", "pakhala bhata, dahi pakhala, water rice odisha", "1 bowl", 220.0, 82.0, 1.9, 17.5, 0.5, 0.3, "veg", "regional", "East India"),
    ("Muri / Murmura (Puffed Rice)", "muri, murmura, kurmura, puffed rice, pori, bhel base", "1 bowl", 30.0, 372.0, 7.5, 81.5, 0.8, 1.8, "veg", "regional", "East India"),
    ("Chira / Poha / Aval (Beaten Rice, Dry)", "chira, chiwda, aval, poha dry, flattened rice dry", "1 katori dry", 50.0, 356.0, 6.8, 77.5, 1.4, 2.2, "veg", "regional", "East India"),
    ("Dim Seddho / Boiled Egg / Ubla Anda", "dim seddho, boiled egg, ubla anda, dim, hard boiled egg", "1 large egg", 50.0, 155.0, 12.6, 1.1, 10.6, 0.0, "egg", "regional", "Pan-India"),
    ("Chhena (Fresh Bengali Cottage Cheese)", "chhena, chenna, homemade paneer crumble, cottage cheese", "100g", 100.0, 232.0, 17.2, 3.4, 16.5, 0.0, "veg", "regional", "East India"),

    # ==================== NORTH INDIA (PUNJAB / UP / KASHMIR / RAJASTHAN) ====================
    ("Chole Bhature (Full Plate)", "chole bhature, chana bhatura, punjabi chole bhature", "1 plate (2 bhature + chole)", 320.0, 232.0, 6.9, 32.0, 8.5, 3.6, "veg", "regional", "North India"),
    ("Bhatura", "bhatura, bhature, chole bhature bread, leavened fried bread", "1 small bhatura", 50.0, 325.0, 7.4, 46.0, 12.2, 2.0, "veg", "regional", "North India"),
    ("Rajma Chawal (Bowl)", "rajma chawal, kidney bean curry with rice", "1 bowl", 300.0, 134.0, 4.4, 23.8, 2.1, 2.5, "veg", "regional", "North India"),
    ("Kadhi Pakora", "kadhi, punjabi kadhi pakora, besan dahi kadhi", "1 katori", 150.0, 128.0, 3.8, 11.5, 7.4, 1.4, "veg", "regional", "North India"),
    ("Aloo Paratha", "aloo paratha, potato stuffed paratha, aalu parantha", "1 medium paratha", 120.0, 245.0, 5.6, 36.5, 8.5, 3.8, "veg", "regional", "North India"),
    ("Paneer Paratha", "paneer paratha, cottage cheese stuffed paratha", "1 medium paratha", 130.0, 272.0, 10.4, 31.0, 11.8, 3.4, "veg", "regional", "North India"),
    ("Gobhi Paratha", "gobi paratha, cauliflower stuffed paratha", "1 medium paratha", 120.0, 232.0, 5.8, 34.0, 8.0, 4.0, "veg", "regional", "North India"),
    ("Plain Paratha", "paratha, tawa paratha, triangle paratha, parantha", "1 medium paratha", 65.0, 326.0, 7.2, 46.0, 12.5, 4.8, "veg", "regional", "North India"),
    ("Sarson Ka Saag", "sarson ka saag, punjabi saag, mustard greens", "1 katori", 150.0, 104.0, 3.5, 8.4, 6.2, 3.6, "veg", "regional", "North India"),
    ("Makki Ki Roti", "makki ki roti, cornmeal flatbread, punjabi makke di roti", "1 medium roti", 70.0, 260.0, 5.8, 50.0, 4.2, 5.2, "veg", "regional", "North India"),
    ("Dal Makhani", "dal makhani, black urad dal, makhni dal", "1 katori", 150.0, 158.0, 5.6, 14.2, 8.6, 3.4, "veg", "regional", "North India"),
    ("Paneer Tikka (Grilled)", "paneer tikka, tandoori paneer tikka", "150g", 150.0, 215.0, 14.8, 5.5, 14.8, 1.0, "veg", "regional", "North India"),
    ("Kashmiri Rogan Josh", "rogan josh, kashmiri mutton curry, lamb rogan josh", "1 katori", 180.0, 210.0, 16.5, 4.0, 14.2, 0.6, "non_veg", "regional", "North India"),
    ("Dal Baati Churma", "dal baati churma, rajasthani dal bati", "1 plate", 280.0, 256.0, 6.4, 33.5, 10.6, 3.4, "veg", "regional", "North India"),
    ("Gatte Ki Sabzi", "gatte ki sabzi, besan gatta curry, rajasthani gatta", "1 katori", 150.0, 156.0, 5.8, 15.2, 8.0, 2.5, "veg", "regional", "North India"),
    ("Chaas / Mattha / Buttermilk", "chaas, mattha, buttermilk, spiced lassi, chhachh, majjige", "1 glass", 250.0, 28.0, 1.5, 2.4, 1.3, 0.0, "veg", "regional", "Pan-India"),
    ("Whole Wheat Roti (Phulka / Chapati / Ruti)", "roti, chapati, phulka, ruti, fulka, wheat roti, chapathi", "1 medium roti", 35.0, 297.0, 9.6, 56.0, 3.8, 7.2, "veg", "regional", "Pan-India"),
    ("Ghee Roti / Butter Phulka", "ghee roti, butter chapati, tawa roti with ghee", "1 medium roti", 38.0, 340.0, 8.8, 51.0, 11.0, 6.5, "veg", "regional", "Pan-India"),
    ("Tandoori Roti", "tandoori roti, restaurant wheat roti", "1 medium roti", 55.0, 275.0, 8.5, 52.0, 3.2, 5.5, "veg", "regional", "North India"),
    ("Missi Roti", "missi roti, besan wheat roti", "1 medium roti", 50.0, 285.0, 11.2, 46.0, 6.2, 7.5, "veg", "regional", "North India"),
    ("Plain Naan", "naan, tandoori naan, maida naan", "1 medium naan", 85.0, 290.0, 8.2, 52.0, 5.2, 2.2, "veg", "regional", "North India"),
    ("Butter Naan", "butter naan, garlic butter naan", "1 medium naan", 95.0, 330.0, 7.8, 48.0, 11.5, 2.0, "veg", "regional", "North India"),
    ("Kulcha (Plain / Amritsari)", "kulcha, amritsari kulcha, aloo kulcha", "1 medium kulcha", 90.0, 295.0, 7.6, 49.0, 7.5, 2.8, "veg", "regional", "North India"),
    ("Bedmi Poori with Aloo Sabzi", "bedmi poori, bedai, urad dal puri", "2 pooris", 80.0, 298.0, 7.8, 42.0, 11.0, 3.5, "veg", "regional", "North India"),

    # ==================== WEST INDIA (MAHARASHTRA / GUJARAT / GOA) ====================
    ("Vada Pav", "vada pav, wada pav, batata vada pav, mumbai burger", "1 piece", 110.0, 256.0, 5.2, 37.5, 9.5, 2.4, "veg", "regional", "West India"),
    ("Pav Bhaji", "pav bhaji, pao bhaji, butter pav bhaji", "1 plate", 280.0, 198.0, 4.5, 27.5, 7.8, 2.6, "veg", "regional", "West India"),
    ("Misal Pav", "misal pav, puneri misal, kolhapuri misal", "1 plate", 280.0, 178.0, 6.8, 24.5, 5.8, 3.4, "veg", "regional", "West India"),
    ("Kanda Poha (Flattened Rice)", "poha, kanda poha, batata poha, chivda, avalakki", "1 katori", 150.0, 138.0, 2.9, 24.5, 3.2, 1.8, "veg", "regional", "West India"),
    ("Thalipeeth", "thalipeeth, multigrain bhajani thalipeeth", "1 medium piece", 80.0, 242.0, 7.6, 38.0, 6.5, 5.2, "veg", "regional", "West India"),
    ("Sabudana Khichdi", "sabudana khichdi, sago khichdi, tapioca pearls, vrat khichdi", "1 katori", 150.0, 195.0, 2.1, 35.0, 5.2, 0.8, "veg", "regional", "West India"),
    ("Khaman Dhokla", "dhokla, khaman dhokla, gujarati dhokla, nylon khaman", "2 pieces", 80.0, 158.0, 5.6, 24.5, 4.1, 2.1, "veg", "regional", "West India"),
    ("Methi Thepla", "thepla, gujarati methi thepla, fenugreek flatbread", "1 medium thepla", 40.0, 290.0, 7.8, 43.0, 9.5, 5.0, "veg", "regional", "West India"),
    ("Khandvi", "khandvi, dahivadi, patuli, gujarati besan rolls", "4 rolls", 80.0, 162.0, 6.2, 20.5, 6.1, 2.2, "veg", "regional", "West India"),
    ("Fafda", "fafda, fafda jalebi snack, gujarati besan strip", "1 serving", 60.0, 445.0, 12.5, 46.0, 23.5, 4.8, "veg", "regional", "West India"),
    ("Undhiyu", "undhiyu, gujarati winter mixed veg", "1 katori", 150.0, 148.0, 3.8, 15.6, 7.8, 3.6, "veg", "regional", "West India"),
    ("Goan Fish Curry", "goan fish curry, xitti kodi, kingfish coconut curry", "1 katori", 180.0, 152.0, 14.5, 4.4, 8.4, 0.8, "non_veg", "regional", "West India"),
    ("Puran Poli", "puran poli, obbattu, holige, bobbatlu, sweet lentil flatbread", "1 medium poli", 80.0, 274.0, 6.2, 48.0, 6.4, 3.2, "veg", "regional", "West India"),
    ("Jowar Bhakri", "bhakri, jowar bhakri, sorghum roti, jolada rotti", "1 medium bhakri", 65.0, 255.0, 7.5, 52.0, 1.8, 6.8, "veg", "regional", "West India"),
    ("Bajra Roti / Bhakri", "bajra roti, pearl millet bhakri, bajri rotla", "1 medium roti", 65.0, 268.0, 8.2, 50.0, 3.8, 7.0, "veg", "regional", "West India"),
    ("Kutchi Dabeli", "dabeli, kutchi dabeli, gujarati dabeli", "1 piece", 100.0, 236.0, 4.6, 36.0, 8.2, 2.2, "veg", "regional", "West India"),

    # ==================== SOUTH INDIA (TN / KERALA / KARNATAKA / AP / TELANGANA) ====================
    ("Masala Dosa", "masala dosa, potato masala dosa, mysore masala dosa", "1 medium dosa", 180.0, 168.0, 3.9, 26.5, 5.1, 2.1, "veg", "regional", "South India"),
    ("Plain Dosa", "dosa, sada dosa, crispy rice dosa, dosai", "1 medium dosa", 80.0, 175.0, 4.4, 31.0, 3.6, 1.5, "veg", "regional", "South India"),
    ("Steamed Idli", "idli, rava idli, rice idli, south indian idli, idly", "1 medium idli", 45.0, 135.0, 4.1, 27.5, 0.8, 1.4, "veg", "regional", "South India"),
    ("Medu Vada (Urad Dal Vada)", "medu vada, urad dal vada, sambar vada, ulundu vadai", "1 medium vada", 50.0, 265.0, 7.8, 30.0, 12.5, 3.0, "veg", "regional", "South India"),
    ("Ven Pongal (Ghee Pongal)", "ven pongal, khara pongal, south indian pongal", "1 katori", 160.0, 164.0, 4.5, 22.8, 6.0, 1.6, "veg", "regional", "South India"),
    ("Sambar (South Indian Lentil Stew)", "sambar, sambhar, drumstick sambar, tiffin sambar", "1 katori", 150.0, 68.0, 3.0, 9.5, 1.9, 2.4, "veg", "regional", "South India"),
    ("Rasam", "rasam, tomato rasam, pepper rasam, charu", "1 katori", 150.0, 34.0, 1.0, 5.5, 0.8, 0.9, "veg", "regional", "South India"),
    ("Appam (Kerala Rice Hopper)", "appam, palappam, vellayappam, kerala hopper", "1 medium appam", 55.0, 162.0, 3.1, 32.5, 2.1, 0.9, "veg", "regional", "South India"),
    ("Puttu (Steamed Rice Flour Cylinder)", "puttu, kerala puttu, chiratta puttu, kadala puttu base", "1 piece", 130.0, 188.0, 3.8, 37.5, 2.4, 1.8, "veg", "regional", "South India"),
    ("Avial (Kerala Coconut Veg Curry)", "avial, aviyal, mixed vegetable coconut yogurt curry", "1 katori", 150.0, 112.0, 2.4, 11.2, 6.4, 3.1, "veg", "regional", "South India"),
    ("Kerala Parotta (Malabar Parotta)", "parotta, kerala parotta, malabar parotta, flaky porotta", "1 medium parotta", 85.0, 318.0, 6.8, 46.5, 11.6, 2.1, "veg", "regional", "South India"),
    ("Hyderabadi Chicken Biryani", "chicken biryani, hyderabadi biryani, dum biryani", "1 bowl", 250.0, 182.0, 10.5, 21.0, 6.2, 1.1, "non_veg", "regional", "South India"),
    ("Pesarattu (Moong Dal Dosa)", "pesarattu, green moong dosa, moong dal chilla, pesarattu upma", "1 medium dosa", 95.0, 165.0, 8.6, 23.0, 4.2, 4.0, "veg", "regional", "South India"),
    ("Bisi Bele Bath", "bisi bele bath, karnataka sambar rice, bisi bele bhath", "1 bowl", 220.0, 146.0, 4.4, 23.0, 4.1, 2.6, "veg", "regional", "South India"),
    ("Ragi Mudde (Finger Millet Ball)", "ragi mudde, ragi ball, ragi sangati, finger millet ball", "1 ball", 150.0, 118.0, 2.6, 25.5, 0.5, 3.2, "veg", "regional", "South India"),
    ("Thayir / Perugu / Dahi / Curd", "thayir, perugu, dahi, curd, mosaru, doi, yogurt, plain curd", "1 katori", 150.0, 68.0, 3.6, 4.8, 3.8, 0.0, "veg", "regional", "Pan-India"),
    ("Curd Rice (Thayir Sadam)", "curd rice, thayir sadam, daddojanam, dahi chawal", "1 katori", 160.0, 118.0, 3.4, 19.0, 3.0, 0.5, "veg", "regional", "South India"),
    ("Onion Uttapam", "uttapam, onion tomato uttapam, oothappam", "1 medium uttapam", 140.0, 158.0, 4.2, 27.0, 3.5, 1.9, "veg", "regional", "South India"),
    ("Vegetable Upma (Uppittu)", "upma, suji upma, rava upma, uppittu, upmav", "1 katori", 150.0, 132.0, 3.6, 21.0, 3.8, 2.1, "veg", "regional", "South India"),
    ("Kadala Curry (Kerala Black Chickpea)", "kadala curry, puttu kadala, kerala kala chana coconut curry", "1 katori", 150.0, 148.0, 6.8, 17.5, 5.6, 4.5, "veg", "regional", "South India"),

    # ==================== NORTHEAST INDIA (ASSAM / SIKKIM / MEGHALAYA / MANIPUR) ====================
    ("Steamed Veg Momos", "veg momos, steamed momos, tibetan dumplings, dimsum", "4 pieces", 120.0, 168.0, 5.4, 28.5, 3.6, 2.1, "veg", "regional", "Northeast India"),
    ("Steamed Chicken Momos", "chicken momos, steamed chicken dumplings, chicken dimsum", "4 pieces", 120.0, 186.0, 11.8, 23.0, 5.2, 1.4, "non_veg", "regional", "Northeast India"),
    ("Fried Veg Momos", "fried momos, crispy veg momos, kurkure momos", "4 pieces", 125.0, 248.0, 5.2, 30.0, 11.8, 2.0, "veg", "regional", "Northeast India"),
    ("Chicken Thukpa (Himalayan Noodle Soup)", "chicken thukpa, tibetan noodle soup, chicken noodle bowl", "1 bowl", 300.0, 108.0, 7.6, 13.8, 2.5, 1.2, "non_veg", "regional", "Northeast India"),
    ("Veg Thukpa (Noodle Soup)", "veg thukpa, vegetable thukpa, sikkim noodle soup", "1 bowl", 300.0, 88.0, 3.1, 14.8, 1.8, 1.6, "veg", "regional", "Northeast India"),
    ("Jadoh (Khasi Spiced Meat Rice)", "jadoh, khasi pork rice, meghalaya rice meat", "1 bowl", 220.0, 198.0, 10.2, 23.5, 7.0, 0.9, "non_veg", "regional", "Northeast India"),
    ("Masor Tenga (Assamese Sour Fish Curry)", "masor tenga, assamese fish curry, tomato lemon fish curry", "1 katori", 180.0, 106.0, 13.8, 4.2, 3.8, 0.7, "non_veg", "regional", "Northeast India"),
    ("Khar (Assamese Papaya Dish)", "khar, papaya khar, omita khar, assamese veg", "1 katori", 150.0, 62.0, 1.6, 9.8, 1.8, 2.2, "veg", "regional", "Northeast India"),
    ("Eromba (Manipuri Veg Mash)", "eromba, iramba, manipuri boiled veg mash", "1 katori", 120.0, 74.0, 2.4, 14.2, 0.8, 2.6, "veg", "regional", "Northeast India"),
    ("Aloo Pitika (Assamese Mashed Potato)", "aloo pitika, alu pitika, assamese mashed potato mustard oil", "1 katori", 120.0, 122.0, 2.2, 19.5, 3.8, 1.9, "veg", "regional", "Northeast India"),

    # ==================== PAN-INDIA EVERYDAY STAPLES (PROTEIN / DAL / EGG / MEAT / DAIRY) ====================
    ("Besan Chilla (Savory Chickpea Pancake)", "besan chilla, besan cheela, gram flour pancake, pudla", "1 medium chilla", 80.0, 185.0, 9.2, 22.0, 6.5, 4.5, "veg", "indian", "Pan-India"),
    ("Moong Dal Chilla", "moong dal chilla, yellow moong cheela", "1 medium chilla", 80.0, 172.0, 9.8, 21.5, 5.0, 3.8, "veg", "indian", "Pan-India"),
    ("Daliya (Broken Wheat Porridge)", "daliya, dalia khichdi, cracked wheat porridge", "1 katori", 180.0, 96.0, 3.1, 18.0, 1.2, 2.8, "veg", "indian", "Pan-India"),
    ("Rolled Oats (Cooked with Water)", "oats, masala oats, oatmeal porridge", "1 bowl", 200.0, 71.0, 2.6, 12.0, 1.4, 2.0, "veg", "indian", "Pan-India"),
    ("Brown Bread Toast", "brown bread, whole wheat bread, atta bread slice", "1 slice", 30.0, 248.0, 8.8, 46.0, 3.0, 5.2, "veg", "indian", "Pan-India"),
    ("White Bread Slice", "white bread, sandwich bread slice, pav slice", "1 slice", 28.0, 265.0, 7.8, 50.5, 3.2, 2.4, "veg", "indian", "Pan-India"),
    ("Dal Tadka (Toor / Arhar Dal)", "dal tadka, yellow dal, toor dal, arhar dal, dal fry", "1 katori", 150.0, 118.0, 5.8, 15.5, 3.6, 3.2, "veg", "indian", "Pan-India"),
    ("Moong Dal (Yellow Split Lentil)", "moong dal, mung dal, yellow moong dal, light home dal", "1 katori", 150.0, 102.0, 6.2, 14.5, 2.1, 2.8, "veg", "indian", "Pan-India"),
    ("Masoor Dal (Red Lentil)", "masoor dal, kali masoor, red lentil curry", "1 katori", 150.0, 106.0, 6.4, 15.0, 2.2, 3.0, "veg", "indian", "Pan-India"),
    ("Chana Dal", "chana dal, bengal gram dal, chana dal fry", "1 katori", 150.0, 132.0, 6.8, 17.5, 3.8, 4.1, "veg", "indian", "Pan-India"),
    ("Rajma Masala (Kidney Bean Curry)", "rajma, rajma masala, red kidney beans", "1 katori", 150.0, 136.0, 6.2, 18.8, 3.9, 4.6, "veg", "indian", "Pan-India"),
    ("Chole / Chana Masala (Chickpea Curry)", "chole, chana masala, kabuli chana, pindi chole", "1 katori", 150.0, 148.0, 6.5, 19.5, 4.8, 4.8, "veg", "indian", "Pan-India"),
    ("Kala Chana Curry (Black Chickpeas)", "kala chana, black chana sabzi, sukha kala chana", "1 katori", 150.0, 134.0, 7.2, 18.0, 3.5, 5.2, "veg", "indian", "Pan-India"),
    ("Steamed White Rice (Chawal / Bhat)", "steamed rice, plain chawal, bhat, boiled rice, sadam, annam", "1 katori", 150.0, 130.0, 2.7, 28.2, 0.3, 0.4, "veg", "indian", "Pan-India"),
    ("Jeera Rice", "jeera rice, cumin rice, zeera pulao", "1 katori", 150.0, 162.0, 3.0, 27.5, 4.4, 0.7, "veg", "indian", "Pan-India"),
    ("Brown Rice (Cooked)", "brown rice, boiled brown chawal", "1 katori", 150.0, 123.0, 2.7, 25.6, 1.0, 1.8, "veg", "indian", "Pan-India"),
    ("Moong Dal Khichdi", "khichdi, dal khichdi, moong dal khichri, khichuri", "1 katori", 180.0, 116.0, 4.2, 18.8, 2.6, 1.8, "veg", "indian", "Pan-India"),
    ("Vegetable Pulao", "veg pulao, vegetable pulao, matar pulao", "1 katori", 160.0, 152.0, 3.4, 24.5, 4.5, 1.9, "veg", "indian", "Pan-India"),
    ("Veg Biryani", "veg biryani, vegetable dum biryani", "1 bowl", 220.0, 178.0, 4.1, 26.0, 6.2, 2.0, "veg", "indian", "Pan-India"),
    ("Paneer (Raw / Fresh Cottage Cheese)", "paneer, raw paneer, malai paneer, cottage cheese", "100g", 100.0, 265.0, 18.3, 3.2, 20.8, 0.0, "veg", "indian", "Pan-India"),
    ("Low-Fat Paneer", "low fat paneer, toned milk paneer, protein paneer", "100g", 100.0, 185.0, 21.0, 3.5, 9.5, 0.0, "veg", "indian", "Pan-India"),
    ("Paneer Bhurji", "paneer bhurji, scrambled paneer", "1 katori", 150.0, 228.0, 14.5, 4.8, 16.8, 1.1, "veg", "indian", "Pan-India"),
    ("Palak Paneer", "palak paneer, spinach paneer curry", "1 katori", 150.0, 168.0, 9.2, 6.2, 11.8, 2.1, "veg", "indian", "Pan-India"),
    ("Matar Paneer", "matar paneer, mutter paneer, peas paneer curry", "1 katori", 150.0, 174.0, 8.8, 9.4, 11.2, 2.2, "veg", "indian", "Pan-India"),
    ("Kadai Paneer", "kadai paneer, karahi paneer", "1 katori", 150.0, 196.0, 9.4, 7.6, 14.2, 1.8, "veg", "indian", "Pan-India"),
    ("Soya Chunks (Boiled / Nutrela)", "soya chunks, nutrela, meal maker, boiled soyabean", "1 katori", 100.0, 115.0, 17.5, 10.5, 0.4, 4.2, "veg", "indian", "Pan-India"),
    ("Soya Chunks Curry / Sabzi", "soya curry, soya chunks masala, nutrela sabzi", "1 katori", 150.0, 134.0, 13.8, 9.8, 4.2, 3.5, "veg", "indian", "Pan-India"),
    ("Tofu (Firm Soy Paneer)", "tofu, soy paneer, vegan paneer", "100g", 100.0, 112.0, 12.2, 2.4, 6.1, 0.8, "veg", "indian", "Pan-India"),
    ("Sprouted Moong (Steamed / Salad)", "sprouts, sprouted moong, moong salad, ankoorit moong", "1 katori", 100.0, 86.0, 7.4, 13.5, 0.5, 4.1, "veg", "indian", "Pan-India"),
    ("Roasted Chana (Bhuna Chana)", "roasted chana, bhuna chana, sattu chana", "1 handful", 35.0, 369.0, 20.5, 58.0, 5.2, 12.0, "veg", "indian", "Pan-India"),
    ("Sattu Drink (Unsweetened / Salted)", "sattu, chana sattu sharbat, roasted gram flour drink", "1 glass", 250.0, 72.0, 4.2, 11.5, 1.0, 2.2, "veg", "indian", "Pan-India"),
    ("Aloo Gobhi (Dry)", "aloo gobi, aloo gobhi sabzi, potato cauliflower", "1 katori", 150.0, 108.0, 2.5, 14.2, 4.6, 2.8, "veg", "indian", "Pan-India"),
    ("Bhindi Masala (Okra / Ladyfinger)", "bhindi, bhindi masala, ladyfinger sabzi, dherosh", "1 katori", 150.0, 104.0, 2.4, 10.8, 5.6, 3.4, "veg", "indian", "Pan-India"),
    ("Aloo Matar", "aloo matar, potato peas curry", "1 katori", 150.0, 112.0, 3.1, 15.8, 4.1, 2.7, "veg", "indian", "Pan-India"),
    ("Baingan Bharta", "baingan bharta, roasted eggplant mash, begun bharta", "1 katori", 150.0, 96.0, 1.9, 10.2, 5.2, 3.2, "veg", "indian", "Pan-India"),
    ("Mix Veg Sabzi", "mix veg, mixed vegetable curry", "1 katori", 150.0, 115.0, 2.8, 12.5, 5.9, 3.1, "veg", "indian", "Pan-India"),
    ("Lauki / Ghiya Sabzi (Bottle Gourd)", "lauki sabzi, ghiya, dudhi sabzi", "1 katori", 150.0, 62.0, 1.3, 7.8, 2.9, 1.9, "veg", "indian", "Pan-India"),
    ("Jeera Aloo", "jeera aloo, cumin potato dry", "1 katori", 150.0, 134.0, 2.2, 20.5, 4.8, 2.1, "veg", "indian", "Pan-India"),
    ("Egg White (Boiled)", "egg white, safed anda, egg albumen", "1 egg white", 33.0, 52.0, 10.9, 0.7, 0.2, 0.0, "egg", "indian", "Pan-India"),
    ("Masala Omelette (2 Eggs)", "omelette, masala omelet, anda omelette, dimer omlet", "1 omelette (2 eggs)", 120.0, 188.0, 11.4, 2.5, 14.5, 0.4, "egg", "indian", "Pan-India"),
    ("Egg Bhurji (Anda Bhurji)", "egg bhurji, anda bhurji, scrambled eggs indian", "1 katori", 130.0, 176.0, 11.2, 3.2, 13.0, 0.6, "egg", "indian", "Pan-India"),
    ("Egg Curry (2 Eggs)", "egg curry, anda curry, dimer dalna, egg masala", "1 bowl", 220.0, 145.0, 8.4, 5.8, 9.8, 0.9, "egg", "indian", "Pan-India"),
    ("Half Fry / Fried Egg", "fried egg, half fry anda, sunny side up", "1 egg", 48.0, 196.0, 12.5, 1.0, 15.3, 0.0, "egg", "indian", "Pan-India"),
    ("Chicken Breast (Grilled / Boiled)", "chicken breast, grilled chicken, boiled chicken", "150g", 150.0, 165.0, 31.0, 0.0, 3.6, 0.0, "non_veg", "indian", "Pan-India"),
    ("Tandoori Chicken (Bone-in)", "tandoori chicken, roasted chicken leg, chicken tikka", "150g", 150.0, 178.0, 24.5, 2.4, 7.5, 0.3, "non_veg", "indian", "Pan-India"),
    ("Chicken Curry (Home Style)", "chicken curry, murgh curry, chicken masala, murgir jhol", "1 katori", 180.0, 162.0, 16.5, 4.8, 8.4, 0.9, "non_veg", "indian", "Pan-India"),
    ("Butter Chicken (Murgh Makhani)", "butter chicken, murgh makhani", "1 katori", 180.0, 212.0, 14.2, 6.8, 14.2, 0.8, "non_veg", "indian", "Pan-India"),
    ("Chicken Keema", "chicken keema, minced chicken curry", "1 katori", 150.0, 174.0, 18.4, 3.5, 9.6, 0.6, "non_veg", "indian", "Pan-India"),
    ("Grilled Fish Fillet", "grilled fish, baked fish, salmon, surmai", "150g", 150.0, 145.0, 22.0, 0.5, 5.8, 0.0, "non_veg", "indian", "Pan-India"),
    ("Mutton Curry (Home Style)", "mutton curry, goat curry, lamb curry", "1 katori", 180.0, 205.0, 16.8, 4.0, 13.5, 0.7, "non_veg", "indian", "Pan-India"),
    ("Low-Fat Curd / Dahi", "low fat curd, toned dahi, skim yogurt", "1 katori", 150.0, 52.0, 4.1, 5.1, 1.6, 0.0, "veg", "indian", "Pan-India"),
    ("Greek Yogurt / Hung Curd", "greek yogurt, hung curd, chakka dahi", "1 katori", 120.0, 88.0, 9.2, 4.0, 3.5, 0.0, "veg", "indian", "Pan-India"),
    ("Toned Milk (Boiled)", "milk, toned milk, doodh, dudh, cow milk", "1 glass", 250.0, 60.0, 3.1, 4.9, 3.0, 0.0, "veg", "indian", "Pan-India"),
    ("Full Cream Milk", "full cream milk, buffalo milk, malai doodh", "1 glass", 250.0, 88.0, 3.4, 4.8, 6.0, 0.0, "veg", "indian", "Pan-India"),
    ("Whey Protein (1 Scoop in Water)", "whey protein, protein shake, isolate scoop", "1 scoop (30g)", 30.0, 395.0, 78.0, 8.0, 5.0, 1.0, "veg", "indian", "Pan-India"),
    ("Masala Chai (With Milk & Sugar)", "chai, masala chai, tea, garam chai", "1 tea cup", 150.0, 48.0, 1.4, 6.8, 1.6, 0.0, "veg", "indian", "Pan-India"),
    ("Black Coffee (Unsweetened)", "black coffee, americano, espresso", "1 cup", 200.0, 2.0, 0.2, 0.3, 0.0, 0.0, "veg", "indian", "Pan-India"),
    ("Coconut Water (Nariyal Pani)", "coconut water, nariyal pani, dab jol", "1 glass", 250.0, 19.0, 0.7, 3.7, 0.2, 0.4, "veg", "indian", "Pan-India"),
    ("Bhel Puri", "bhel puri, bhelpuri, puffed rice chaat, jhalmuri", "1 plate", 150.0, 174.0, 4.2, 27.5, 5.2, 2.4, "veg", "regional", "West India"),
    ("Pani Puri / Golgappa / Puchka (6 pcs)", "pani puri, golgappa, puchka, gupchup", "1 plate (6 pcs)", 140.0, 155.0, 3.2, 24.5, 4.8, 1.8, "veg", "regional", "Pan-India"),
    ("Aloo Samosa", "samosa, punjabi samosa, aloo samosa, singara", "1 medium samosa", 75.0, 268.0, 4.8, 32.0, 13.5, 2.4, "veg", "indian", "Pan-India"),
    ("Aloo Tikki Chaat", "aloo tikki, tikki chaat", "1 plate", 150.0, 185.0, 3.6, 26.0, 7.2, 2.2, "veg", "regional", "North India"),
    ("Banana (Kela)", "banana, kela, ripe banana, kola", "1 medium banana", 110.0, 89.0, 1.1, 22.8, 0.3, 2.6, "veg", "indian", "Pan-India"),
    ("Apple (Seb)", "apple, seb", "1 medium apple", 150.0, 52.0, 0.3, 13.8, 0.2, 2.4, "veg", "indian", "Pan-India"),
    ("Papaya (Papita)", "papaya, papita, ripe papaya, pepe", "1 bowl", 150.0, 43.0, 0.5, 10.8, 0.3, 1.7, "veg", "indian", "Pan-India"),
    ("Almonds (Badam)", "almonds, badam, soaked almonds", "10 almonds (12g)", 12.0, 579.0, 21.2, 21.6, 49.9, 12.5, "veg", "indian", "Pan-India"),
    ("Peanuts (Roasted Moongfali)", "peanuts, moongfali, singdana, badam, roasted groundnuts", "1 handful (30g)", 30.0, 567.0, 25.8, 16.1, 49.2, 8.5, "veg", "indian", "Pan-India"),
    ("Desi Ghee", "ghee, desi ghee, cow ghee, clarified butter", "1 tsp (5g)", 5.0, 898.0, 0.0, 0.0, 99.8, 0.0, "veg", "indian", "Pan-India"),
]


def load_env_file(path: str = ".env.local") -> dict[str, str]:
    env_map: dict[str, str] = {}
    if not os.path.exists(path):
        return env_map
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            stripped = line.strip()
            if not stripped or stripped.startswith("#") or "=" not in stripped:
                continue
            k, v = stripped.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k:
                env_map[k] = v
    return env_map


def parse_float(value: object, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    try:
        num = float(str(value).strip())
        if num != num or num in (float("inf"), float("-inf")):
            return default
        return num
    except (ValueError, TypeError):
        return default


def infer_diet_type(name: str, extra_text: str = "") -> str:
    combined = f"{name} {extra_text}"
    if NON_VEG_PATTERN.search(combined):
        return "non_veg"
    if EGG_PATTERN.search(combined):
        return "egg"
    return "veg"


def is_corrupt_indb_outlier(name: str, kcal_100g: float, fat_100g: float) -> bool:
    if kcal_100g <= 550 and fat_100g <= 45:
        return False
    is_pure_fat_or_nut = bool(HIGH_FAT_ALLOWLIST.search(name)) and not bool(
        COOKED_DISH_EXCLUSION.search(name)
    )
    return not is_pure_fat_or_nut


def sanitize_food_row(
    kcal_100g: float,
    protein_100g: float,
    carbs_100g: float,
    fat_100g: float,
    fiber_100g: float,
    allow_zero_kcal: bool = False,
) -> tuple[bool, float, float, float, float, float]:
    """
    Physical-bounds & Atwater consistency check.
    Rejects any row with kcal <= 0 (unless allow_zero_kcal=True for supplements) or > 900,
    macros outside [0, 100], sum > 105g, or |kcal - (4*P + 4*C + 9*F)| > 120.
    """
    if (kcal_100g < 0 if allow_zero_kcal else kcal_100g <= 0) or kcal_100g > 900:
        return (False, 0, 0, 0, 0, 0)
    if protein_100g < 0 or protein_100g > 100:
        return (False, 0, 0, 0, 0, 0)
    if carbs_100g < 0 or carbs_100g > 100:
        return (False, 0, 0, 0, 0, 0)
    if fat_100g < 0 or fat_100g > 100:
        return (False, 0, 0, 0, 0, 0)
    if fiber_100g < 0 or fiber_100g > 100:
        fiber_100g = max(0.0, min(fiber_100g, 100.0))

    if protein_100g + carbs_100g + fat_100g > 105.0:
        return (False, 0, 0, 0, 0, 0)

    atwater = 4.0 * protein_100g + 4.0 * carbs_100g + 9.0 * fat_100g
    if abs(kcal_100g - atwater) > 120.0:
        return (False, 0, 0, 0, 0, 0)

    return (
        True,
        round(kcal_100g, 2),
        round(protein_100g, 2),
        round(carbs_100g, 2),
        round(fat_100g, 2),
        round(fiber_100g, 2),
    )


def smart_serving_defaults(name: str, raw_label: str = "", raw_grams: float = 0.0) -> tuple[str, float]:
    lower = name.lower()
    grams = raw_grams if 5.0 <= raw_grams <= 1200.0 else 0.0

    if COUNTABLE_PATTERN.search(lower):
        if any(k in lower for k in ["puri", "poori", "luchi"]):
            return ("1 small piece", grams or 25.0)
        if "bhatura" in lower:
            return ("1 small bhatura", grams or 50.0)
        if any(k in lower for k in ["roti", "chapati", "phulka", "ruti"]):
            return ("1 medium roti", grams or 35.0)
        if any(k in lower for k in ["paratha", "parotta", "naan", "kulcha"]):
            return ("1 medium piece", grams or 80.0)
        if "idli" in lower:
            return ("1 medium idli", grams or 45.0)
        if any(k in lower for k in ["dosa", "cheela", "chilla"]):
            return ("1 medium piece", grams or 90.0)
        if any(k in lower for k in ["egg", "anda", "dim"]):
            return ("1 large egg", grams or 50.0)
        if "momo" in lower:
            return ("4 pieces", grams or 120.0)
        label = raw_label.strip() if raw_label.strip() and "katori" not in raw_label.lower() else "1 piece"
        return (label, grams or 60.0)

    label = raw_label.strip() or "1 serving"
    if not grams:
        grams = 150.0 if any(w in lower for w in ["dal", "curry", "rice", "sabzi", "khichdi", "soup", "curd", "dahi", "raita"]) else 100.0
    return (label, round(grams, 1))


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


def download_cached(url: str, cache_name: str, timeout: int = 60) -> str:
    os.makedirs(CACHE_DIR, exist_ok=True)
    target = os.path.join(CACHE_DIR, cache_name)
    if os.path.exists(target) and os.path.getsize(target) > 1024:
        return target
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(target, "wb") as out:
        while True:
            chunk = resp.read(65536)
            if not chunk:
                break
            out.write(chunk)
    return target


def fetch_off_slice(query: str, max_pages: int = 50, page_size: int = 200) -> list[dict]:
    products: list[dict] = []
    for page in range(1, max_pages + 1):
        params = urllib.parse.urlencode(
            {
                "q": query,
                "page": page,
                "page_size": page_size,
                "fields": "code,product_name,product_name_en,brands,serving_size,serving_quantity,nutriments,categories",
            }
        )
        url = f"{OFF_SEARCH_URL}?{params}"
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=20) as resp:
                    payload = json.loads(resp.read().decode("utf-8", errors="ignore"))
                hits = payload.get("hits") or []
                if not hits:
                    return products
                products.extend(hits)
                page_count = int(payload.get("page_count") or 1)
                if page >= page_count:
                    return products
                break
            except Exception:
                time.sleep(0.5 * (attempt + 1))
    return products


def load_openfoodfacts_india() -> list[dict]:
    cache_path = os.path.join(CACHE_DIR, "off_india_hits.jsonl")
    os.makedirs(CACHE_DIR, exist_ok=True)
    seen_codes: set[str] = set()
    collected: list[dict] = []

    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 100_000:
        with open(cache_path, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    try:
                        obj = json.loads(line)
                        code = str(obj.get("code") or obj.get("product_name") or "").strip()
                        if code and code not in seen_codes:
                            seen_codes.add(code)
                            collected.append(obj)
                    except json.JSONDecodeError:
                        continue
        if len(collected) >= 35_000:
            print(f"[OFF] Loaded {len(collected)} raw products from cache.")
            return collected

    queries: list[tuple[str, int]] = [
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"a"', 5),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"b"', 5),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"c"', 6),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"d"', 6),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"e"', 15),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"unknown"', 35),
        ('countries:"en:india" AND states_tags:"en:nutrition-facts-completed" AND nutrition_grades:"not-applicable"', 15),
        ('countries:"en:india" AND NOT states_tags:"en:nutrition-facts-completed"', 50),
        ('states_tags:"en:nutrition-facts-completed" AND lang:"en" AND nutrition_grades:"a"', 45),
        ('states_tags:"en:nutrition-facts-completed" AND lang:"en" AND nutrition_grades:"b"', 45),
        ('states_tags:"en:nutrition-facts-completed" AND lang:"en" AND nutrition_grades:"c"', 25),
    ]
    for brand in TOP_INDIAN_PACKAGED_BRANDS:
        queries.append((f'states_tags:"en:nutrition-facts-completed" AND brands:"{brand}"', 8))

    print(f"[OFF] Fetching additional packaged products (starting from {len(collected)} cached)...")
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(fetch_off_slice, q, mp, 200): q for q, mp in queries}
        for fut in as_completed(futures):
            try:
                hits = fut.result()
                for h in hits:
                    code = str(h.get("code") or h.get("product_name") or "").strip()
                    if not code or code in seen_codes:
                        continue
                    seen_codes.add(code)
                    collected.append(h)
            except Exception:
                continue

    with open(cache_path, "w", encoding="utf-8") as out:
        for item in collected:
            out.write(json.dumps(item, separators=(",", ":")) + "\n")

    print(f"[OFF] Fetched {len(collected)} raw OFF products.")
    return collected


def upsert_to_supabase(rows: list[dict[str, object]], supabase_url: str, service_key: str) -> None:
    endpoint = f"{supabase_url.rstrip('/')}/rest/v1/foods?on_conflict=name"
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    batch_size = 500
    total = len(rows)
    for start in range(0, total, batch_size):
        chunk = rows[start : start + batch_size]
        payload = json.dumps(chunk).encode("utf-8")
        req = urllib.request.Request(endpoint, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                if resp.status not in (200, 201, 204):
                    print(f"[Supabase] Warning batch {start}: HTTP {resp.status}")
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"[Supabase] Error batch {start}: {e.code} {err_body[:250]}")
            break
        if (start // batch_size) % 10 == 0 or start + batch_size >= total:
            print(f"[Supabase] Upserted {min(start + batch_size, total)}/{total} rows...")


def build_master_catalog(upload: bool = False) -> None:
    fieldnames = [
        "name",
        "local_names",
        "aliases",
        "serving_label",
        "serving_grams",
        "kcal_100g",
        "protein_100g",
        "carbs_100g",
        "fat_100g",
        "fiber_100g",
        "diet_type",
        "source",
        "cuisine",
        "region",
        "is_core_offline",
    ]

    all_rows: list[dict[str, object]] = []
    seen_names: set[str] = set()
    counts_by_source: dict[str, int] = {}
    rejected_count = 0

    def add_row(row: dict[str, object]) -> bool:
        nonlocal rejected_count
        name = re.sub(r"\s+", " ", str(row["name"] or "")).strip()
        if len(name) < 2 or len(name) > 140:
            rejected_count += 1
            return False
        norm_key = name.lower()
        if norm_key in seen_names:
            return False

        cuisine_val = str(row.get("cuisine") or "indian").lower()
        ok, kcal, prot, carbs, fat, fiber = sanitize_food_row(
            parse_float(row["kcal_100g"]),
            parse_float(row["protein_100g"]),
            parse_float(row["carbs_100g"]),
            parse_float(row["fat_100g"]),
            parse_float(row["fiber_100g"]),
            allow_zero_kcal=(cuisine_val == "supplement"),
        )
        if not ok:
            rejected_count += 1
            return False

        seen_names.add(norm_key)
        src = str(row["source"])
        counts_by_source[src] = counts_by_source.get(src, 0) + 1
        all_rows.append(
            {
                "name": name,
                "local_names": str(row.get("local_names") or name)[:300],
                "aliases": str(row.get("aliases") or "")[:300],
                "serving_label": str(row.get("serving_label") or "1 serving")[:60],
                "serving_grams": round(max(1.0, min(parse_float(row.get("serving_grams"), 100.0), 1500.0)), 1),
                "kcal_100g": kcal,
                "protein_100g": prot,
                "carbs_100g": carbs,
                "fat_100g": fat,
                "fiber_100g": fiber,
                "diet_type": str(row.get("diet_type") or infer_diet_type(name)),
                "source": src,
                "cuisine": str(row.get("cuisine") or "indian"),
                "region": str(row.get("region") or "Pan-India"),
                "is_core_offline": bool(row.get("is_core_offline", False)),
            }
        )
        return True

    # ------------------------------------------------------------------
    # 1. Curated Pan-India State Dishes & Multi-State Aliases (is_core_offline=true)
    # ------------------------------------------------------------------
    for item in CURATED_REGIONAL_AND_STAPLES:
        name, aliases, s_label, s_grams, kcal, prot, carbs, fat, fiber, diet, cuisine, region = item
        add_row(
            {
                "name": name,
                "local_names": aliases,
                "aliases": aliases,
                "serving_label": s_label,
                "serving_grams": s_grams,
                "kcal_100g": kcal,
                "protein_100g": prot,
                "carbs_100g": carbs,
                "fat_100g": fat,
                "fiber_100g": fiber,
                "diet_type": diet,
                "source": "Curated Regional" if cuisine == "regional" else "Curated Indian",
                "cuisine": cuisine,
                "region": region,
                "is_core_offline": True,
            }
        )

    # ------------------------------------------------------------------
    # 1b. Verified Supplements (26 everyday fitness & Indian health supplements)
    # ------------------------------------------------------------------
    curated_supplements = [
        ("Creatine Monohydrate (3g Scoop)", "creatine, micronized creatine", "1 scoop (3g)", 3, 0, 0, 0, 0, 0, "veg"),
        ("Creatine Monohydrate (5g Scoop)", "creatine, creatine monohydrate 5g", "1 scoop (5g)", 5, 0, 0, 0, 0, 0, "veg"),
        ("Omega-3 Fish Oil (1000mg)", "fish oil, omega 3, epa dha softgel", "1 softgel (2g)", 2, 500, 0, 0, 50, 0, "non_veg"),
        ("Vegan Algae Omega-3", "vegan omega 3, algae oil capsule", "1 capsule (2g)", 2, 500, 0, 0, 50, 0, "veg"),
        ("Daily Multivitamin Tablet", "multivitamin, mv, daily vitamin", "1 tablet (2g)", 2, 0, 0, 0, 0, 0, "veg"),
        ("Vitamin D3 (2000 IU / 60,000 IU)", "vitamin d3, cholecalciferol, d3", "1 capsule (1g)", 1, 500, 0, 0, 50, 0, "veg"),
        ("Vitamin B12 (Methylcobalamin)", "vitamin b12, methylcobalamin, b12", "1 tablet (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Vitamin C + Zinc (Limcee / Celin)", "vitamin c, limcee, celin, zinc", "1 tablet (2g)", 2, 250, 0, 50, 0, 0, "veg"),
        ("Magnesium Glycinate / ZMA", "magnesium, zma, magnesium glycinate", "1 capsule (2g)", 2, 0, 0, 0, 0, 0, "veg"),
        ("Ashwagandha KSM-66", "ashwagandha, ksm66, adaptogen", "1 capsule (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Whey Protein Concentrate", "whey, whey concentrate, protein powder", "1 scoop (30g)", 30, 400, 80, 10, 5, 0, "veg"),
        ("Whey Protein Isolate", "whey isolate, iso whey, protein scoop", "1 scoop (30g)", 30, 373.3, 86.7, 3.3, 1.7, 0, "veg"),
        ("Plant / Pea Protein", "plant protein, pea protein, vegan protein", "1 scoop (35g)", 35, 371.4, 68.6, 11.4, 5.7, 2, "veg"),
        ("Casein Protein", "casein, micellar casein, slow protein", "1 scoop (33g)", 33, 363.6, 72.7, 9.1, 3.0, 0, "veg"),
        ("Mass Gainer", "mass gainer, weight gainer", "1 scoop (75g)", 75, 380, 20, 69.3, 2.7, 2, "veg"),
        ("Pre-Workout / Caffeine (200mg)", "preworkout, pre workout, caffeine", "1 scoop (7g)", 7, 71.4, 0, 14.3, 0, 0, "veg"),
        ("Electrolytes / ORS / Electral", "ors, electral, electrolytes, hydration", "1 sachet (21g)", 21, 285.7, 0, 71.4, 0, 0, "veg"),
        ("Zero-Sugar Electrolytes", "sugar free electrolytes, fast&up reload", "1 tablet (4g)", 4, 125, 0, 25, 0, 0, "veg"),
        ("BCAA / EAA", "bcaa, eaa, amino acids", "1 scoop (7g)", 7, 142.9, 28.6, 0, 0, 0, "veg"),
        ("L-Carnitine", "l carnitine, carnitine liquid", "1 serving (15g)", 15, 0, 0, 0, 0, 0, "veg"),
        ("Biotin (10,000 mcg)", "biotin, hair vitamin", "1 tablet (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Iron + Folic Acid", "iron, folic acid, autrin, haemoglobin", "1 tablet (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Calcium + Vitamin D3", "calcium, shelcal, calcium d3", "1 tablet (2g)", 2, 0, 0, 0, 0, 0, "veg"),
        ("Probiotic Capsule", "probiotic, gut health, prebiotic", "1 capsule (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Shilajit Resin", "shilajit, pure shilajit", "1 serving (1g)", 1, 0, 0, 0, 0, 0, "veg"),
        ("Collagen Peptides", "collagen, marine collagen, collagen peptides", "1 scoop (10g)", 10, 360, 90, 0, 0, 0, "non_veg"),
    ]
    for name, aliases, s_label, s_grams, kcal, prot, carbs, fat, fiber, diet in curated_supplements:
        add_row(
            {
                "name": name,
                "local_names": aliases,
                "aliases": aliases,
                "serving_label": s_label,
                "serving_grams": s_grams,
                "kcal_100g": kcal,
                "protein_100g": prot,
                "carbs_100g": carbs,
                "fat_100g": fat,
                "fiber_100g": fiber,
                "diet_type": diet,
                "source": "Verified Supplement",
                "cuisine": "supplement",
                "region": "Global / India",
                "is_core_offline": True,
            }
        )

    # ------------------------------------------------------------------
    # 2. INDB (1,014 cooked Indian recipes from INDB.xlsx -> is_core_offline=true)
    # ------------------------------------------------------------------
    if os.path.exists("INDB.xlsx"):
        indb_rows = read_xlsx_rows("INDB.xlsx")
        for r in indb_rows:
            name = (r.get("food_name") or "").strip()
            if not name:
                continue
            kcal = parse_float(r.get("energy_kcal"), 0.0)
            fat = parse_float(r.get("fat_g"), 0.0)
            if is_corrupt_indb_outlier(name, kcal, fat):
                rejected_count += 1
                continue
            unit_label = (r.get("servings_unit") or "").strip()
            raw_label = f"1 {unit_label}" if unit_label else "1 serving"
            unit_kcal = parse_float(r.get("unit_serving_energy_kcal"), 0.0)
            raw_grams = (unit_kcal / kcal) * 100.0 if kcal > 0 and unit_kcal > 0 else 150.0
            s_label, s_grams = smart_serving_defaults(name, raw_label, raw_grams)
            add_row(
                {
                    "name": name,
                    "local_names": name,
                    "aliases": name.lower(),
                    "serving_label": s_label,
                    "serving_grams": s_grams,
                    "kcal_100g": kcal,
                    "protein_100g": parse_float(r.get("protein_g"), 0.0),
                    "carbs_100g": parse_float(r.get("carb_g"), 0.0),
                    "fat_100g": fat,
                    "fiber_100g": parse_float(r.get("fibre_g"), 0.0),
                    "diet_type": infer_diet_type(name),
                    "source": "INDB",
                    "cuisine": "indian",
                    "region": "Pan-India",
                    "is_core_offline": True,
                }
            )

    # ------------------------------------------------------------------
    # 3. IFCT 2017 (542 ICMR-NIN Indian raw foods -> is_core_offline=true)
    #    Note: IFCT `Energy; enerc` is in kJ -> convert via / 4.184
    # ------------------------------------------------------------------
    try:
        ifct_path = download_cached(IFCT_URL, "ifct2017.csv", timeout=30)
        with open(ifct_path, "r", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                name = (r.get("Food Name; name") or "").strip()
                if not name:
                    continue
                enerc_kj = parse_float(r.get("Energy; enerc"), 0.0)
                kcal = enerc_kj / 4.184
                local_raw = (r.get("Local Name; lang") or "").strip()
                clean_aliases = re.sub(r"\b[A-Za-z]+\.\s*", "", local_raw).replace(";", ",")
                tags = (r.get("Tags; tags") or "").lower()
                if NON_VEG_PATTERN.search(name) or "fish" in name.lower():
                    diet = "non_veg"
                elif EGG_PATTERN.search(name) or ("eggetarian" in tags and "vegetarian" not in tags):
                    diet = "egg"
                else:
                    diet = infer_diet_type(name)
                s_label, s_grams = smart_serving_defaults(name, "100g", 100.0)
                add_row(
                    {
                        "name": f"{name} (IFCT)",
                        "local_names": clean_aliases or name,
                        "aliases": clean_aliases or name,
                        "serving_label": s_label,
                        "serving_grams": s_grams,
                        "kcal_100g": kcal,
                        "protein_100g": parse_float(r.get("Protein; protcnt"), 0.0),
                        "carbs_100g": parse_float(r.get("Carbohydrate; choavldf"), 0.0),
                        "fat_100g": parse_float(r.get("Total Fat; fatce"), 0.0),
                        "fiber_100g": parse_float(r.get("Dietary Fiber; fibtg"), 0.0),
                        "diet_type": diet,
                        "source": "IFCT",
                        "cuisine": "indian",
                        "region": "Pan-India",
                        "is_core_offline": True,
                    }
                )
    except Exception as exc:
        print(f"[IFCT] Failed: {exc}")

    # ------------------------------------------------------------------
    # 4. USDA SR Legacy (~7,500+ Western & Global -> top 250 is_core_offline=true)
    # ------------------------------------------------------------------
    try:
        usda_zip = download_cached(USDA_URL, "usda_sr_legacy.zip", timeout=60)
        with zipfile.ZipFile(usda_zip, "r") as zf:
            json_name = zf.namelist()[0]
            usda_payload = json.loads(zf.read(json_name).decode("utf-8"))
        top_key = next(iter(usda_payload.keys()))
        usda_foods = usda_payload[top_key]

        parsed_usda: list[tuple[bool, int, dict[str, object]]] = []
        for item in usda_foods:
            desc = (item.get("description") or "").strip()
            if not desc:
                continue
            kcal = 0.0
            kj = 0.0
            prot = carbs = fat = fiber = 0.0
            for fn in item.get("foodNutrients") or []:
                nut = fn.get("nutrient") or {}
                n_name = (nut.get("name") or "").lower()
                unit = (nut.get("unitName") or "").lower()
                amt = parse_float(fn.get("amount"), 0.0)
                if n_name == "energy":
                    if unit == "kcal":
                        kcal = amt
                    elif unit == "kj":
                        kj = amt
                elif n_name == "protein":
                    prot = amt
                elif n_name.startswith("carbohydrate, by difference"):
                    carbs = amt
                elif n_name.startswith("total lipid"):
                    fat = amt
                elif n_name.startswith("fiber, total dietary"):
                    fiber = amt
            if kcal <= 0 and kj > 0:
                kcal = kj / 4.184

            s_label = "100g"
            s_grams = 100.0
            for p in item.get("foodPortions") or []:
                gw = parse_float(p.get("gramWeight"), 0.0)
                if 5.0 <= gw <= 800.0:
                    mod = (p.get("modifier") or (p.get("measureUnit") or {}).get("name") or "serving").strip()
                    amt = parse_float(p.get("amount"), 1.0)
                    amt_txt = f"{int(amt)}" if amt == int(amt) else f"{amt:.1f}"
                    s_label = f"{amt_txt} {mod}"[:50]
                    s_grams = gw
                    break

            s_label, s_grams = smart_serving_defaults(desc, s_label, s_grams)
            is_staple = bool(WESTERN_CORE_KEYWORDS.search(desc))
            parsed_usda.append(
                (
                    is_staple,
                    len(desc),
                    {
                        "name": desc,
                        "local_names": desc,
                        "aliases": desc.lower(),
                        "serving_label": s_label,
                        "serving_grams": s_grams,
                        "kcal_100g": kcal,
                        "protein_100g": prot,
                        "carbs_100g": carbs,
                        "fat_100g": fat,
                        "fiber_100g": fiber,
                        "diet_type": infer_diet_type(desc),
                        "source": "USDA",
                        "cuisine": "western",
                        "region": "Western / Global",
                        "is_core_offline": False,
                    },
                )
            )

        # Mark top 250 everyday Western staples as is_core_offline=True
        parsed_usda.sort(key=lambda x: (not x[0], x[1]))
        core_western_budget = 250
        for is_staple, _, row in parsed_usda:
            if core_western_budget > 0 and is_staple:
                row["is_core_offline"] = True
                if add_row(row):
                    core_western_budget -= 1
            else:
                add_row(row)
    except Exception as exc:
        print(f"[USDA] Failed: {exc}")

    # ------------------------------------------------------------------
    # 5. Open Food Facts India (20,000+ sanitized Indian packaged items)
    # ------------------------------------------------------------------
    try:
        off_hits = load_openfoodfacts_india()
        def as_str(v: object) -> str:
            if isinstance(v, list):
                return ", ".join(str(x) for x in v if x)
            if isinstance(v, dict):
                return str(next(iter(v.values()), ""))
            return str(v or "")

        for h in off_hits:
            p_name = as_str(h.get("product_name_en") or h.get("product_name")).strip()
            if not p_name:
                continue
            raw_brands = as_str(h.get("brands"))
            brands = raw_brands.split(",")[0].strip()
            display_name = (
                f"{brands} {p_name}"
                if brands and brands.lower() not in p_name.lower()
                else p_name
            )
            nut = h.get("nutriments") or {}
            kcal = parse_float(nut.get("energy-kcal_100g"), 0.0)
            if kcal <= 0:
                kj = parse_float(nut.get("energy-kj_100g") or nut.get("energy_100g"), 0.0)
                if kj > 0:
                    kcal = kj / 4.184
            prot = parse_float(nut.get("proteins_100g"), 0.0)
            carbs = parse_float(nut.get("carbohydrates_100g"), 0.0)
            fat = parse_float(nut.get("fat_100g"), 0.0)
            fiber = parse_float(nut.get("fiber_100g"), 0.0)

            srv_qty = parse_float(h.get("serving_quantity"), 0.0)
            srv_size = as_str(h.get("serving_size")).strip()
            s_label, s_grams = smart_serving_defaults(
                display_name,
                srv_size[:40] if srv_size else "1 serving",
                srv_qty if srv_qty > 0 else 100.0,
            )
            cats = as_str(h.get("categories"))
            add_row(
                {
                    "name": display_name,
                    "local_names": f"{brands}, {p_name}".strip(", "),
                    "aliases": f"{brands} {p_name} {cats}".strip(),
                    "serving_label": s_label,
                    "serving_grams": s_grams,
                    "kcal_100g": kcal,
                    "protein_100g": prot,
                    "carbs_100g": carbs,
                    "fat_100g": fat,
                    "fiber_100g": fiber,
                    "diet_type": infer_diet_type(display_name, cats),
                    "source": "OpenFoodFacts",
                    "cuisine": "packaged",
                    "region": "India Packaged",
                    "is_core_offline": False,
                }
            )
    except Exception as exc:
        print(f"[OFF] Failed: {exc}")

    # ------------------------------------------------------------------
    # Write outputs
    # ------------------------------------------------------------------
    out_csv = os.path.join("scripts", "master_foods_30k.csv")
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row_obj in all_rows:
            writer.writerow(row_obj)

    core_rows = [
        {"id": idx + 1, **row_obj}
        for idx, row_obj in enumerate(all_rows)
        if row_obj["is_core_offline"]
    ]
    os.makedirs("public/data", exist_ok=True)
    out_json = os.path.join("public", "data", "indian_foods.json")
    with open(out_json, "w", encoding="utf-8") as jf:
        json.dump(core_rows, jf, separators=(",", ":"))

    print("\n=== DesiMacro Master Food Catalog Summary ===")
    print(f"Total sanitized rows written to {out_csv}: {len(all_rows)}")
    print(f"Core offline cache rows written to {out_json}: {len(core_rows)}")
    print(f"Rejected corrupt/invalid rows: {rejected_count}")
    for src, cnt in sorted(counts_by_source.items()):
        print(f"  - {src}: {cnt}")

    if upload:
        env_map = load_env_file(".env.local")
        supa_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL") or env_map.get("NEXT_PUBLIC_SUPABASE_URL") or env_map.get("SUPABASE_URL")
        service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or env_map.get("SUPABASE_SERVICE_ROLE_KEY")
        if supa_url and service_key:
            upsert_to_supabase(all_rows, supa_url, service_key)
        else:
            print(
                "\n[Supabase] Skipped remote upsert: set SUPABASE_SERVICE_ROLE_KEY in .env.local "
                "and re-run with `--upload`, OR import scripts/master_foods_30k.csv in Supabase."
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--upload", action="store_true", help="Upsert catalog in chunks of 500 to Supabase public.foods")
    args = parser.parse_args()
    build_master_catalog(upload=args.upload)
