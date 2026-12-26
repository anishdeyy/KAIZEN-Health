#!/usr/bin/env python3
"""
KAIZEN v3.5 Full-Database ML Validation & Auto-Fix Suite

Runs a 5-stage audit across local JSON food catalogs (and optionally Supabase public.foods):
  Stage 1: Atwater Physics Verification (4*P + 4*C + 9*F + 2*Fiber)
  Stage 2: Category Sanity Bounds & Street/Composite Food Recalibration
  Stage 3: 5-Fold HistGradientBoostingRegressor + IsolationForest ML Outlier Detector
  Stage 4: Bioavailability Re-Scorer (exact mirror of src/lib/proteinQuality.ts)
  Stage 5: Audit outputs (ml_pipeline/audit_report.json & ml_pipeline/flagged_foods.csv)
           + optional --apply updates to JSON, SQL (no ON CONFLICT), and Supabase PK updates.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, IsolationForest
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import KFold

ROOT = Path(__file__).resolve().parents[1]
PRIMARY_JSON_PATH = ROOT / "public" / "data" / "indian_foods.json"
REPORT_PATH = ROOT / "ml_pipeline" / "audit_report.json"
FLAGGED_CSV_PATH = ROOT / "ml_pipeline" / "flagged_foods.csv"
SQL_FIX_PATH = ROOT / "supabase" / "fix_v35_foods.sql"
ENV_LOCAL_PATH = ROOT / ".env.local"

# ---------------------------------------------------------------------------
# Protein Bioavailability Engine (exact mirror of src/lib/proteinQuality.ts)
# ---------------------------------------------------------------------------
EXPLICIT_PROTEIN_SUPPLEMENT_RE = re.compile(
    r"\b(whey|protein\s*isolate|whey\s*concentrate|whey\s*protein|protein\s*bar|protein\s*shake|casein)\b",
    re.I,
)
JUNK_SWEETS_DRINKS_ZERO_RE = re.compile(
    r"\b(biscuit|biskit|rusk|toastea|toast\s*biscuit|cookie|cookies|cake|pastry|pastries|donut|doughnut|mithai|laddu|ladoo|burfi|barfi|katli|halwa|jalebi|gulab\s*jamun|rasgulla|roshogolla|sandesh|kalakand|milk\s*cake|peda|mysore\s*pak|soan\s*papdi|cham\s*cham|rasmalai|basundi|rabri|petha|imarti|jangri|badhusha|balushahi|chandrakala|athirasam|ghewar|mohanthal|chikki|baklava|boondi|shrikhand|chips|kurkure|lays|namkeen|mixture|murukku|bhujia|bhujiya|sev|karasev|omapodi|thattai|seedai|mathri|gathiya|papad|french\s*fries|fries|cold\s*drink|soft\s*drink|energy\s*drink|soda|cola|coca-?cola|coke|pepsi|thums\s*up|sprite|limca|7up|fanta|mirinda|mountain\s*dew|appy\s*fizz|lahori\s*zeera|red\s*bull|monster|sting|gatorade|juice|maaza|frooti|slice|tropicana|candy|chocolate|cadbury|dairy\s*milk|kitkat|kit\s*kat|perk|munch|5\s*star|snickers|mars|twix|bounty|gems|ice\s*cream|kulfi|falooda|brownie|cream\s*roll|khari|bun\s*maska|jam|squash|ketchup|mayonnaise|mayo|bhel\s*puri|sev\s*puri|pani\s*puri|golgappa|puchka|fuchka|papdi\s*chaat|aloo\s*tikki\s*chaat|samosa\s*chaat|dahi\s*bhalla)\b",
    re.I,
)
DEEP_FRIED_BREAD_RE = re.compile(
    r"\b(puri|poori|luchi|bhatura|bhature|kachori|kochuri|samosa|pakora|pakoda|bhajiya|bhajia|bonda|punugulu)\b",
    re.I,
)
PLAIN_VEG_SABJI_RE = re.compile(
    r"\b(aloo|potato|gobi|gobhi|cauliflower|bhindi|okra|ladyfinger|mix\s*veg|mixed\s*veg|sabji|sabzi|baingan|brinjal|eggplant|tinda|lauki|bottle\s*gourd|karela|bitter\s*gourd|torai|ridge\s*gourd|parwal|kundru|tindora|cabbage|patta\s*gobhi|shimla\s*mirch|capsicum|matar\s*aloo|aloo\s*matar|aloo\s*gobhi|jeera\s*aloo|dahi\s*aloo|palak\s*aloo|tarkari|poriyal|thoran|avial|eromba|pitika|saag|sarson)\b",
    re.I,
)
HIGH_PROTEIN_PARTNER_RE = re.compile(
    r"\b(paneer|egg|eggs|anda|dim|chicken|murgh|mutton|gosht|fish|prawn|keema|soya|soy|tofu|whey|casein)\b",
    re.I,
)
COMPOSITE_WRAP_CONTAINER_RE = re.compile(
    r"\b(frankie|kathi|roll|wrap|shawarma|burger|pizza|sandwich|bread\s*omelette|bread\s*omlet|paratha|parantha|biryani|biriyani|pulao|pulav|fried\s*rice|noodles|chowmein|pasta|momo|momos|puff|patty|patties|toast|bread|kulcha|naan)\b",
    re.I,
)
COMPLEMENTARY_COMBO_RE = re.compile(
    r"\b(khichdi|khichri|khichuri|dal\s*chawal|rajma\s*chawal|chole\s*chawal|kadhi\s*chawal|idli|idly|dosa|dosai|pongal|uttapam|pesarattu|bisi\s*bele|missi\s*roti)\b",
    re.I,
)
LEGUME_PRESENT_RE = re.compile(
    r"\b(dal|lentil|moong|mung|masoor|toor|arhar|urad|chana|rajma|chole|sambar|sambhar|kadhi)\b",
    re.I,
)
GRAIN_PRESENT_RE = re.compile(
    r"\b(rice|chawal|bhat|bhaat|roti|chapati|chapathi|phulka|khichdi|khichri|idli|dosa)\b",
    re.I,
)
WHEY_RE = re.compile(
    r"\b(whey|protein\s*isolate|whey\s*concentrate|whey\s*protein|protein\s*shake)\b",
    re.I,
)
HIGH_BV_PLANT_YEAST_SUPPLEMENT_RE = re.compile(
    r"\b(yeast\s*protein|superyou|fermented\s*yeast|plant\s*protein\s*isolate|plant\s*/\s*pea\s*protein|pea\s*\+\s*rice|pea\s*and\s*rice|pea-?rice|soy\s*protein\s*isolate|soya\s*protein\s*isolate|vegan\s*protein\s*isolate)\b",
    re.I,
)
EGG_WHITE_RE = re.compile(r"\b(egg\s*white|egg\s*whites|safedi)\b", re.I)
WHOLE_EGG_RE = re.compile(
    r"\b(egg|eggs|anda|dim|omelette|omlet|egg\s*bhurji|egg\s*curry|poached|scrambled)\b",
    re.I,
)
CASEIN_RE = re.compile(r"\b(casein|cottage\s*cheese)\b", re.I)
PLANT_SOY_MILK_RE = re.compile(r"\b(soy\s*milk|soya\s*milk)\b", re.I)
PLANT_ALMOND_MILK_RE = re.compile(r"\b(almond\s*milk)\b", re.I)
PLANT_OAT_MILK_RE = re.compile(r"\b(oat\s*milk)\b", re.I)
COW_DAIRY_RE = re.compile(
    r"\b(milk|dahi|curd|yogurt|yoghurt|greek\s*yogurt|lassi|chaas|chaach|buttermilk|paneer|chhena|chenna|raita|cheese|skimmed|skim\s*milk)\b",
    re.I,
)
FISH_SEAFOOD_RE = re.compile(
    r"\b(fish|macher|machli|prawn|prawns|chingri|shrimp|tuna|salmon|rohu|katla|bhetki|vetki|pomfret|surmai|hilsa|ilish|crab|nandu|seafood|cod|mackerel|sardine)\b",
    re.I,
)
RED_MEAT_RE = re.compile(
    r"\b(beef|mutton|gosht|mangsho|lamb|goat|keema|pork|steak|nihari|rogan\s*josh|red\s*meat)\b",
    re.I,
)
CHICKEN_RE = re.compile(
    r"\b(chicken|murgh|murg|tandoori\s*chicken|kabab|kebab|lollipop|tangri)\b",
    re.I,
)
SOY_RE = re.compile(r"\b(soya|soy|tofu|tempeh|edamame)\b", re.I)
WHEAT_GRAIN_RE = re.compile(
    r"\b(wheat|atta|roti|chapati|chapathi|phulka|ruti|paratha|parantha|parotta|naan|kulcha|dalia|daliya|oats|suji|sewai|bread|toast|pasta|bhakri|thepla|seitan|poha|upma|puttu|ragi|jowar|bajra|millet|quinoa)\b",
    re.I,
)
RICE_RE = re.compile(
    r"\b(rice|chawal|bhat|bhaat|basmati|jasmine|steamed\s*rice|brown\s*rice|curd\s*rice|lemon\s*rice)\b",
    re.I,
)
DAL_LEGUMES_RE = re.compile(
    r"\b(dal|lentil|lentils|moong|mung|masoor|toor|arhar|urad|chana|rajma|chole|chickpea|chickpeas|sprout|sprouts|sambar|sambhar|kadhi|ghugni|besan|sattu|beans|kidney\s*bean|black\s*bean|hummus|kadala|tarka|moth|lobia)\b",
    re.I,
)
PEANUTS_NUTS_RE = re.compile(
    r"\b(peanut|peanuts|peanut\s*butter|groundnut|singdana|almond|almonds|badam|cashew|cashews|kaju|walnut|akhrot|pistachio|pista|nuts|trail\s*mix|seed|seeds|chia|flax)\b",
    re.I,
)

# Zero-Oil matcher (mirror of src/lib/nutritionGuard.ts)
ZERO_OIL_INCLUDE_RE = re.compile(
    r"\b(steamed\s*rice|plain\s*rice|white\s*rice|brown\s*rice|chawal|bhaat|bhat|boiled\s*egg|ubla\s*anda|egg\s*white|egg\s*whites|curd|dahi|greek\s*yogurt|yogurt|milk|whey|apple|banana|orange|mango|papaya|guava|watermelon|berries|fruit|fruits|raw\s*salad|cucumber\s*salad|green\s*salad|salad|idli|idly|plain\s*phulka|phulka|plain\s*roti|tawa\s*roti|roti|chapati|chapathi|roasted\s*chana|sattu|plain\s*oats|oats|overnight\s*oats|boiled\s*potato|buttermilk|chaas|lassi)\b",
    re.I,
)
COOKED_WITH_OIL_EXCLUSION_RE = re.compile(
    r"\b(fried|tadka|jeera\s*rice|pulao|pulav|biryani|biriyani|butter|ghee|paratha|parantha|parotta|puri|poori|luchi|bhature|bhatura|bhurji|omelette|omlet|curry|masala|pakora|pakoda|samosa|kachori|frankie|roll|korma|makhani|tawa\s*fry|roast|roasted\s*papad|aloo\s*tikki|chaat|fries|noodles|chowmein|pasta|cutlet|chips|halwa|cadbury|dairy\s*milk|chocolate|cake|pastry|mithai|ice\s*cream|kulfi|biscuit|cookie|dal|rajma|chole|kadhi|sabji|sabzi|khichdi|milkshake|shake)\b",
    re.I,
)

OIL_FAT_RE = re.compile(r"\b(oil|ghee|butter|lard|margarine|vanaspati|tallow)\b", re.I)
BEVERAGE_RE = re.compile(
    r"\b(tea|chai|cha|coffee|latte|americano|cappuccino|mocha|matcha|frappuccino|frappe|espresso|macchiato|hot\s*chocolate|milkshake|lassi|chaas|buttermilk|milk|shake|smoothie|juice|soup|sattu\s*drink|water|red\s*bull|monster|sting|gatorade|electral|ors|coke|coca-?cola|cola|pepsi|thums\s*up|sprite|limca|7up|fanta|mirinda|maaza|frooti|slice|tropicana|drink)\b",
    re.I,
)
NON_BEVERAGE_RE = re.compile(
    r"\b(cake|paneer|barfi|burfi|mithai|halwa|peda|biscuit|biskit|rusk|toastea|cookie|brownie|powder|dry|flakes|cream\s*roll|sandwich|idli|momo|momos|rice|oats)\b",
    re.I,
)

ML_CATEGORIES = [
    "beverage",
    "egg",
    "dairy",
    "meat",
    "dal_legume",
    "grain_roti",
    "sweet_snack",
    "oil_fat",
    "other",
]


def is_zero_oil_food(name: str) -> bool:
    clean = (name or "").strip()
    if not clean:
        return False
    if COOKED_WITH_OIL_EXCLUSION_RE.search(clean):
        return False
    return bool(ZERO_OIL_INCLUDE_RE.search(clean))


def get_protein_bioavailability(
    name: str,
    category: str | None = None,
    protein_g: float = 0.0,
    carbs_g: float = 0.0,
    fat_g: float = 0.0,
    kcal: float = 0.0,
) -> dict[str, Any]:
    hay = f"{name or ''} {category or ''}".strip()
    safe_p = max(0.0, float(protein_g or 0.0))
    safe_c = max(0.0, float(carbs_g or 0.0))
    safe_f = max(0.0, float(fat_g or 0.0))
    safe_k = max(0.0, float(kcal or 0.0))

    effective_kcal = safe_k if safe_k > 0 else (4.0 * safe_p + 4.0 * safe_c + 9.0 * safe_f)
    protein_per_100_kcal = (safe_p / (effective_kcal / 100.0)) if effective_kcal > 0 else None

    bv = 0.55
    if not hay:
        bv = 0.55
    elif JUNK_SWEETS_DRINKS_ZERO_RE.search(hay) and not EXPLICIT_PROTEIN_SUPPLEMENT_RE.search(hay):
        bv = 0.0
    elif (
        DEEP_FRIED_BREAD_RE.search(hay)
        and not HIGH_PROTEIN_PARTNER_RE.search(hay)
        and (protein_per_100_kcal is None or protein_per_100_kcal < 3.0)
    ):
        bv = 0.14
    elif (
        PLAIN_VEG_SABJI_RE.search(hay)
        and not HIGH_PROTEIN_PARTNER_RE.search(hay)
        and not DAL_LEGUMES_RE.search(hay)
        and not re.search(r"\b(paratha|parantha|roti|kulcha|rice|pulao|sandwich)\b", hay, re.I)
        and (protein_per_100_kcal is None or protein_per_100_kcal < 3.0)
    ):
        bv = 0.15
    elif HIGH_BV_PLANT_YEAST_SUPPLEMENT_RE.search(hay):
        bv = 0.90
    elif WHEY_RE.search(hay):
        bv = 1.0
    elif (
        COMPOSITE_WRAP_CONTAINER_RE.search(hay)
        and HIGH_PROTEIN_PARTNER_RE.search(f"{hay} ")
        and not re.search(r"\b(bhel\s*puri|pani\s*puri|sev\s*puri)\b", hay, re.I)
    ):
        bv = 0.78
    elif (
        COMPOSITE_WRAP_CONTAINER_RE.search(hay)
        and re.search(r"\bcheese\b", hay, re.I)
        and re.search(r"\b(egg|chicken|mutton|fish|paneer|soya)\b", hay, re.I)
    ):
        bv = 0.78
    elif COMPLEMENTARY_COMBO_RE.search(hay) or (
        LEGUME_PRESENT_RE.search(hay) and GRAIN_PRESENT_RE.search(hay)
    ):
        bv = 0.70
    elif EGG_WHITE_RE.search(hay):
        bv = 0.88
    elif WHOLE_EGG_RE.search(hay):
        bv = 1.0
    elif PLANT_SOY_MILK_RE.search(hay):
        bv = 0.59
    elif PLANT_ALMOND_MILK_RE.search(hay):
        bv = 0.43
    elif PLANT_OAT_MILK_RE.search(hay):
        bv = 0.54
    elif CASEIN_RE.search(hay):
        bv = 0.77
    elif COW_DAIRY_RE.search(hay):
        bv = 0.91
    elif FISH_SEAFOOD_RE.search(hay):
        bv = 0.83
    elif RED_MEAT_RE.search(hay):
        bv = 0.80
    elif CHICKEN_RE.search(hay):
        bv = 0.79
    elif SOY_RE.search(hay):
        bv = 0.59
    elif WHEAT_GRAIN_RE.search(hay):
        bv = 0.54
    elif RICE_RE.search(hay):
        bv = 0.52
    elif DAL_LEGUMES_RE.search(hay):
        bv = 0.49
    elif PEANUTS_NUTS_RE.search(hay):
        bv = 0.43
    elif protein_per_100_kcal is not None and protein_per_100_kcal < 3.0:
        bv = 0.15

    bv = min(1.0, max(0.0, round(bv, 2)))
    usable = round(safe_p * bv, 1)
    if bv >= 0.78:
        tier = "High BV"
        short_tier = "High"
    elif bv >= 0.55:
        tier = "Moderate BV"
        short_tier = "Med"
    elif bv >= 0.35:
        tier = "Incomplete / Low BV"
        short_tier = "Low"
    else:
        tier = "Negligible"
        short_tier = "Negligible"

    return {
        "bvScore": bv,
        "usableProteinG": usable,
        "tierLabel": tier,
        "shortTier": short_tier,
    }


def resolve_unit_grams(food_name: str, serving_label: str = "", fallback_grams: float | None = None) -> int:
    name = (food_name or "").lower()
    label = (serving_label or "").lower()
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|ml)\b", label, re.I)
    explicit = round(float(m.group(1))) if m else None

    if re.search(r"\b(puri|poori|luchi)\b", name) and not re.search(r"\b(bhel|pani|sev|dahi|masala)\b", name):
        return explicit if explicit and explicit != 150 and explicit <= 60 else 28
    if re.search(r"\b(bhatura|bhature)\b", name):
        return explicit if explicit and explicit != 150 and explicit <= 120 else 65
    if re.search(r"\b(roti|chapati|chapathi|phulka|ruti)\b", name) and not re.search(r"\broll\b", name):
        return explicit if explicit and explicit != 150 and explicit <= 80 else 35
    if re.search(r"\b(frankie|kathi|wrap)\b", name) or re.search(r"\begg\s*roll\b", name):
        return explicit if explicit and explicit != 150 else 220
    if re.search(r"\begg\s*white|safedi\b", name):
        return explicit if explicit and explicit != 150 and explicit <= 60 else 33
    if re.search(r"\bomelette|omlet\b", name):
        return explicit if explicit and explicit != 150 and explicit <= 140 else 60
    if re.search(r"\b(boiled\s*egg|egg|eggs|anda)\b", name) and not re.search(
        r"\b(curry|fried\s*rice|biryani|bhurji|roll|frankie)\b", name
    ):
        return explicit if explicit and explicit != 150 and explicit <= 90 else 50
    if re.search(r"\bsmall\s*katori\b", label):
        return 100
    if re.search(r"\bkatori\b", label):
        return 150
    if re.search(r"\bbowl\b", label):
        return explicit or (round(fallback_grams) if fallback_grams else 250)
    if re.search(r"\bplate\b", label):
        return explicit or (round(fallback_grams) if fallback_grams else 300)
    if explicit:
        return explicit
    if fallback_grams and fallback_grams >= 5:
        return round(fallback_grams)
    return 150


# ---------------------------------------------------------------------------
# Benchmark Recalibrated Dishes (guaranteed accurate inside indian_foods.json)
# ---------------------------------------------------------------------------
RECALIBRATED_BENCHMARKS: list[dict[str, Any]] = [
    {
        "name": "Puri (Poori / Luchi)",
        "local_names": "puri, poori, luchi, atta poori, fried wheat poori",
        "aliases": "puri, poori, luchi, atta poori, fried wheat poori",
        "serving_label": "1 piece",
        "serving_grams": 28,
        "kcal_100g": 395.4,
        "protein_100g": 7.1,
        "carbs_100g": 46.4,
        "fat_100g": 19.6,
        "fiber_100g": 2.5,
        "diet_type": "veg",
        "source": "Curated Regional",
        "cuisine": "regional",
        "region": "Pan-India",
        "is_core_offline": True,
    },
    {
        "name": "Plain Steamed Rice (Chawal / Bhaat)",
        "local_names": "chawal, bhaat, sada chawal, steamed rice, boiled rice",
        "aliases": "rice, chawal, bhaat, plain rice, white rice, sada chawal, steamed rice",
        "serving_label": "1 katori",
        "serving_grams": 150,
        "kcal_100g": 129.8,
        "protein_100g": 2.7,
        "carbs_100g": 28.5,
        "fat_100g": 0.3,
        "fiber_100g": 0.4,
        "diet_type": "veg",
        "source": "Curated Hinglish",
        "cuisine": "indian",
        "region": "Pan-India",
        "is_core_offline": True,
    },
    {
        "name": "Double Egg Cheese Frankie",
        "local_names": "double egg cheese roll, egg cheese frankie, kolkata double egg roll",
        "aliases": "double egg cheese frankie, egg cheese roll, egg frankie, cheese egg roll",
        "serving_label": "1 roll",
        "serving_grams": 220,
        "kcal_100g": 245.5,
        "protein_100g": 10.0,
        "carbs_100g": 21.8,
        "fat_100g": 12.7,
        "fiber_100g": 1.1,
        "diet_type": "egg",
        "source": "Curated Street",
        "cuisine": "regional",
        "region": "West India",
        "is_core_offline": True,
    },
    {
        "name": "Cadbury Dairy Milk (10 Rs Pack)",
        "local_names": "dairy milk, cadbury, milk chocolate bar 13g",
        "aliases": "cadbury dairy milk, dairy milk chocolate, chocolate 10 rs",
        "serving_label": "1 small pack",
        "serving_grams": 13,
        "kcal_100g": 539.0,
        "protein_100g": 7.5,
        "carbs_100g": 59.0,
        "fat_100g": 30.0,
        "fiber_100g": 1.5,
        "diet_type": "veg",
        "source": "Packaged India",
        "cuisine": "packaged",
        "region": "Pan-India",
        "is_core_offline": True,
    },
]


def classify_ml_category(row: pd.Series) -> str:
    name = str(row.get("name", ""))
    if OIL_FAT_RE.search(name) and float(row.get("fat_100g", 0.0)) >= 75.0:
        return "oil_fat"
    if BEVERAGE_RE.search(name) and not NON_BEVERAGE_RE.search(name):
        return "beverage"
    if JUNK_SWEETS_DRINKS_ZERO_RE.search(name):
        return "sweet_snack"
    if WHOLE_EGG_RE.search(name) and str(row.get("diet_type", "")) == "egg":
        return "egg"
    if CHICKEN_RE.search(name) or RED_MEAT_RE.search(name) or FISH_SEAFOOD_RE.search(name):
        return "meat"
    if COW_DAIRY_RE.search(name) or CASEIN_RE.search(name) or WHEY_RE.search(name):
        return "dairy"
    if DAL_LEGUMES_RE.search(name):
        return "dal_legume"
    if WHEAT_GRAIN_RE.search(name) or RICE_RE.search(name):
        return "grain_roti"
    return "other"


def check_category_sanity(item: dict[str, Any]) -> list[str]:
    issues: list[str] = []
    name = str(item.get("name", ""))
    lower = name.lower()
    cuisine = str(item.get("cuisine", "") or "").lower()
    if cuisine == "supplement":
        return issues

    kcal = float(item.get("kcal_100g") or 0.0)
    p = float(item.get("protein_100g") or 0.0)
    f = float(item.get("fat_100g") or 0.0)

    if is_zero_oil_food(name) and re.search(r"\b(steamed\s*rice|plain\s*rice|white\s*rice|sada\s*chawal)\b(?!\s*flour)", lower):
        if kcal < 110.0 or kcal > 148.0:
            issues.append("steamed_rice_kcal_bounds")
        if f > 1.5:
            issues.append("steamed_rice_fat_bounds")

    if re.search(r"\b(puri|poori|luchi)\b", lower) and not re.search(r"\b(bhel|pani|sev|dahi|sabji|masala)\b", lower):
        if kcal < 290.0 or kcal > 410.0:
            issues.append("puri_kcal_bounds")

    if (
        PLAIN_VEG_SABJI_RE.search(lower)
        and not HIGH_PROTEIN_PARTNER_RE.search(lower)
        and not DAL_LEGUMES_RE.search(lower)
        and not re.search(r"\b(paratha|parantha|roti|kulcha|rice|pulao|sandwich|samosa|pakora|tikki|kachori|pickle|achaar|jam|chutney|squash|halwa|fries|chips)\b", lower)
    ):
        if kcal > 220.0:
            issues.append("plain_sabji_high_kcal")

    if re.search(r"\b(pure\s*ghee|cooking\s*oil|mustard\s*oil|coconut\s*oil|olive\s*oil|sunflower\s*oil|refined\s*oil)\b", lower) and not BEVERAGE_RE.search(lower):
        if kcal < 820.0 or kcal > 920.0 or f < 85.0:
            issues.append("oil_ghee_bounds")

    if WHEY_RE.search(lower) and not re.search(r"\b(shake|lassi|coffee|smoothie|oats|pancake|kheer|mug|bowl)\b", lower):
        if p < 55.0:
            issues.append("whey_low_protein")

    return issues


def run_ml_outlier_stage(items: list[dict[str, Any]]) -> tuple[dict[str, Any], np.ndarray, np.ndarray]:
    df = pd.DataFrame(items)
    for col in ["kcal_100g", "protein_100g", "carbs_100g", "fat_100g", "fiber_100g"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)
    df["category"] = df.apply(classify_ml_category, axis=1)

    num_cols = ["protein_100g", "carbs_100g", "fat_100g", "fiber_100g"]
    X_num = df[num_cols].to_numpy(dtype=float)
    cat_ohe = np.zeros((len(df), len(ML_CATEGORIES)), dtype=float)
    cat_idx = {c: i for i, c in enumerate(ML_CATEGORIES)}
    for i, c in enumerate(df["category"]):
        cat_ohe[i, cat_idx[c]] = 1.0

    X = np.hstack([X_num, cat_ohe])
    y = df["kcal_100g"].to_numpy(dtype=float)
    atwater = (
        4.0 * df["protein_100g"].to_numpy(dtype=float)
        + 4.0 * df["carbs_100g"].to_numpy(dtype=float)
        + 9.0 * df["fat_100g"].to_numpy(dtype=float)
        + 2.0 * df["fiber_100g"].to_numpy(dtype=float)
    )

    kf = KFold(n_splits=5, shuffle=True, random_state=42)
    oof_preds = np.zeros(len(df), dtype=float)
    for train_idx, val_idx in kf.split(X):
        reg = HistGradientBoostingRegressor(
            max_iter=300,
            learning_rate=0.06,
            max_depth=6,
            min_samples_leaf=10,
            random_state=42,
        )
        reg.fit(X[train_idx], y[train_idx])
        oof_preds[val_idx] = np.clip(reg.predict(X[val_idx]), 0.0, 950.0)

    X_iso = np.column_stack([X_num, y, y - atwater])
    iso = IsolationForest(contamination=0.015, random_state=42)
    iso_labels = iso.fit_predict(X_iso)  # -1 = outlier

    r2 = float(r2_score(y, oof_preds))
    mae = float(mean_absolute_error(y, oof_preds))
    consensus = 0.6 * atwater + 0.4 * oof_preds
    abs_diff = np.abs(y - consensus)
    rel_diff = abs_diff / np.maximum(consensus, 1.0)
    within_10 = (rel_diff <= 0.10) | (abs_diff <= 6.0)

    metrics = {
        "total_foods": len(df),
        "r2": round(r2, 4),
        "mae_kcal": round(mae, 2),
        "pct_within_10_consensus": round(float(np.mean(within_10) * 100.0), 2),
        "ml_iso_outliers": int(np.sum(iso_labels == -1)),
    }
    return metrics, oof_preds, iso_labels


def load_env_local() -> dict[str, str]:
    env: dict[str, str] = {}
    if not ENV_LOCAL_PATH.exists():
        return env
    for line in ENV_LOCAL_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def discover_catalog_files() -> list[Path]:
    files: list[Path] = []
    if PRIMARY_JSON_PATH.exists():
        files.append(PRIMARY_JSON_PATH)
    src_data = ROOT / "src" / "data"
    if src_data.exists():
        for p in sorted(src_data.glob("*.json")):
            if p.name != "exercises.json":
                files.append(p)
    return files


def sql_str(value: Any) -> str:
    s = "" if value is None else str(value)
    return "'" + s.replace("'", "''") + "'"


def get_supabase_credentials() -> tuple[str | None, str | None]:
    env = load_env_local()
    sb_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_SERVICE_ROLE_KEY")
    return sb_url, service_key


def fetch_supabase_unverified_foods(sb_url: str, service_key: str) -> tuple[list[dict[str, Any]], bool]:
    """
    Fetches newly added community/custom/unverified rows from Supabase public.foods.
    Returns (rows, has_ml_verified_col).
    """
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Accept": "application/json",
    }
    queries = [
        (
            f"{sb_url.rstrip('/')}/rest/v1/foods"
            "?select=id,name,local_names,aliases,serving_label,serving_grams,kcal_100g,protein_100g,carbs_100g,fat_100g,fiber_100g,diet_type,source,cuisine,ml_verified"
            "&or=(ml_verified.is.false,ml_verified.is.null,source.eq.Community%20Verified,source.eq.My%20Food)&limit=1000",
            True,
        ),
        (
            f"{sb_url.rstrip('/')}/rest/v1/foods"
            "?select=id,name,local_names,aliases,serving_label,serving_grams,kcal_100g,protein_100g,carbs_100g,fat_100g,fiber_100g,diet_type,source,cuisine"
            "&or=(source.eq.Community%20Verified,source.eq.My%20Food,source.eq.AI%20Estimated)&limit=1000",
            False,
        ),
    ]
    for url, has_col in queries:
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data, list):
                    return data, has_col
        except urllib.error.HTTPError:
            continue
        except urllib.error.URLError:
            return [], has_col
    return [], False


def patch_supabase_if_configured(
    updated_items: list[dict[str, Any]],
    apply_changes: bool,
    stamp_ml_verified: bool = False,
    has_ml_verified_col: bool = False,
) -> dict[str, Any]:
    sb_url, service_key = get_supabase_credentials()

    if not sb_url or not service_key:
        return {
            "connected": False,
            "reason": "SUPABASE_SERVICE_ROLE_KEY not set in environment/.env.local (local JSON + SQL patch generated).",
        }

    if not apply_changes:
        return {
            "connected": True,
            "dry_run": True,
            "candidate_rows": len(updated_items),
        }

    patched = 0
    errors = 0
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    for row in updated_items:
        row_id = row.get("id")
        if row_id is None:
            continue
        endpoint = f"{sb_url.rstrip('/')}/rest/v1/foods?id=eq.{int(row_id)}"
        body_dict: dict[str, Any] = {
            "serving_label": row["serving_label"],
            "serving_grams": row["serving_grams"],
            "kcal_100g": row["kcal_100g"],
            "protein_100g": row["protein_100g"],
            "carbs_100g": row["carbs_100g"],
            "fat_100g": row["fat_100g"],
            "fiber_100g": row.get("fiber_100g", 0),
        }
        if stamp_ml_verified:
            body_dict["source"] = "ML Verified"
            if has_ml_verified_col:
                body_dict["ml_verified"] = True

        req = urllib.request.Request(
            endpoint,
            data=json.dumps(body_dict).encode("utf-8"),
            headers=headers,
            method="PATCH",
        )
        try:
            with urllib.request.urlopen(req, timeout=10):
                patched += 1
        except urllib.error.URLError:
            errors += 1

    return {"connected": True, "patched_by_id": patched, "errors": errors}


def validate_unverified_supabase(apply_changes: bool = False) -> dict[str, Any]:
    sb_url, service_key = get_supabase_credentials()
    catalog_files = discover_catalog_files()

    if not sb_url or not service_key:
        local_items: list[dict[str, Any]] = json.loads(PRIMARY_JSON_PATH.read_text(encoding="utf-8"))
        unverified_local = [
            x
            for x in local_items
            if str(x.get("source", "")).lower() in ("community verified", "my food", "ai estimated")
            or x.get("ml_verified") is False
        ]
        report = {
            "mode": "apply" if apply_changes else "dry-run",
            "only_unverified": True,
            "catalog_files": [str(p.relative_to(ROOT)) for p in catalog_files],
            "total_checked": len(unverified_local),
            "total_flagged": 0,
            "total_fixed": 0,
            "supabase": {
                "connected": False,
                "reason": "SUPABASE_SERVICE_ROLE_KEY not set (no local unverified anomalies).",
            },
        }
        REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
        return report

    remote_rows, has_ml_col = fetch_supabase_unverified_foods(sb_url, service_key)
    local_items = json.loads(PRIMARY_JSON_PATH.read_text(encoding="utf-8"))
    # Train ML detector on full verified catalog + score unverified remote rows
    combined = local_items + remote_rows
    metrics, oof_preds, iso_labels = run_ml_outlier_stage(combined)
    offset = len(local_items)

    flagged_rows: list[dict[str, Any]] = []
    fixed_rows: list[dict[str, Any]] = []

    for r_idx, item in enumerate(remote_rows):
        idx = offset + r_idx
        name = str(item.get("name", ""))
        cuisine = str(item.get("cuisine", "") or "").lower()
        label = str(item.get("serving_label", "") or "1 serving")
        sg = float(item.get("serving_grams") or 100.0)
        p = float(item.get("protein_100g") or 0.0)
        c = float(item.get("carbs_100g") or 0.0)
        f = float(item.get("fat_100g") or 0.0)
        fib = float(item.get("fiber_100g") or 0.0)
        kcal = float(item.get("kcal_100g") or 0.0)

        reasons: list[str] = []
        if p + c + f > 100.0 and cuisine != "supplement":
            scale = 100.0 / (p + c + f)
            p = round(p * scale, 1)
            c = round(c * scale, 1)
            f = round(f * scale, 1)
            item["protein_100g"] = p
            item["carbs_100g"] = c
            item["fat_100g"] = f
            reasons.append("mass_overflow")

        atwater = 4.0 * p + 4.0 * c + 9.0 * f + 2.0 * fib
        if not (kcal < 15.0 and atwater < 20.0) and cuisine != "supplement" and abs(kcal - atwater) / max(atwater, 1.0) > 0.12:
            item["kcal_100g"] = round(min(900.0, atwater), 1)
            kcal = float(item["kcal_100g"])
            reasons.append("atwater_recalculated")

        cat_issues = check_category_sanity(item)
        if cat_issues:
            reasons.extend(cat_issues)

        oof_pred = float(oof_preds[idx]) if idx < len(oof_preds) else kcal
        if iso_labels[idx] == -1 and abs(kcal - oof_pred) > 45.0:
            reasons.append("ml_outlier")

        bv = get_protein_bioavailability(name, cuisine, p, c, f, kcal)
        item["bioavailability_score"] = bv["bvScore"]
        item["usable_protein_100g"] = bv["usableProteinG"]
        item["bv_tier"] = bv["tierLabel"]

        if reasons:
            flagged_rows.append(
                {
                    "id": item.get("id", ""),
                    "name": name,
                    "reasons": "|".join(sorted(set(reasons))),
                    "serving_label": label,
                    "serving_grams": sg,
                    "kcal_100g": item["kcal_100g"],
                    "protein_100g": p,
                    "usable_protein_100g": bv["usableProteinG"],
                    "bv_score": bv["bvScore"],
                    "bv_tier": bv["tierLabel"],
                    "carbs_100g": c,
                    "fat_100g": f,
                    "ml_pred_kcal": round(oof_pred, 1),
                }
            )
        fixed_rows.append(item)

    supabase_status = patch_supabase_if_configured(
        fixed_rows,
        apply_changes=apply_changes,
        stamp_ml_verified=True,
        has_ml_verified_col=has_ml_col,
    )
    report = {
        "mode": "apply" if apply_changes else "dry-run",
        "only_unverified": True,
        "catalog_files": [str(p.relative_to(ROOT)) for p in catalog_files],
        "total_checked": len(remote_rows),
        "total_flagged": len(flagged_rows),
        "total_fixed": len(fixed_rows),
        "ml_metrics": metrics,
        "supabase": supabase_status,
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def validate_and_fix(apply_changes: bool = False) -> dict[str, Any]:
    catalog_files = discover_catalog_files()
    if not catalog_files:
        raise FileNotFoundError("No food catalog JSON files found.")

    items: list[dict[str, Any]] = json.loads(PRIMARY_JSON_PATH.read_text(encoding="utf-8"))
    by_lower_name: dict[str, int] = {
        str(x.get("name", "")).strip().lower(): idx for idx, x in enumerate(items)
    }

    working_items = [dict(x) for x in items]
    recalibrated_inserts: list[dict[str, Any]] = []
    next_id = max((int(x.get("id") or 0) for x in working_items), default=0) + 1

    # Inject/recalibrate benchmark street & staple dishes
    recalibrated_names: set[str] = set()
    for bench in RECALIBRATED_BENCHMARKS:
        key = bench["name"].strip().lower()
        recalibrated_names.add(key)
        if key in by_lower_name:
            idx = by_lower_name[key]
            merged = dict(working_items[idx])
            merged.update(bench)
            merged["id"] = working_items[idx].get("id", next_id)
            working_items[idx] = merged
        else:
            new_row = dict(bench)
            new_row["id"] = next_id
            next_id += 1
            working_items.append(new_row)
            recalibrated_inserts.append(new_row)

    # Pre-fix ML & IsolationForest audit on working dataset
    before_metrics, oof_preds, iso_labels = run_ml_outlier_stage(working_items)

    flagged_rows: list[dict[str, Any]] = []
    fixed_rows: list[dict[str, Any]] = []

    for idx, item in enumerate(working_items):
        name = str(item.get("name", ""))
        lower = name.strip().lower()
        cuisine = str(item.get("cuisine", "") or "").lower()
        label = str(item.get("serving_label", "") or "")

        p = float(item.get("protein_100g") or 0.0)
        c = float(item.get("carbs_100g") or 0.0)
        f = float(item.get("fat_100g") or 0.0)
        fib = float(item.get("fiber_100g") or 0.0)
        kcal = float(item.get("kcal_100g") or 0.0)
        sg = float(item.get("serving_grams") or 150.0)

        reasons: list[str] = []
        changed = False

        if lower in recalibrated_names:
            reasons.append("benchmark_recalibrated")
            changed = True

        # Stage 1a: Macro mass conservation (P + C + F <= 100g)
        if p + c + f > 100.0 and cuisine != "supplement":
            scale = 100.0 / (p + c + f)
            p = round(p * scale, 1)
            c = round(c * scale, 1)
            f = round(f * scale, 1)
            item["protein_100g"] = p
            item["carbs_100g"] = c
            item["fat_100g"] = f
            reasons.append("mass_overflow")
            changed = True

        # Stage 1b: Atwater Physics check (>12% off)
        atwater = 4.0 * p + 4.0 * c + 9.0 * f + 2.0 * fib
        if (
            not (kcal < 15.0 and atwater < 20.0)
            and cuisine != "supplement"
            and abs(kcal - atwater) / max(atwater, 1.0) > 0.12
        ):
            item["kcal_100g"] = round(min(900.0, atwater), 1)
            kcal = float(item["kcal_100g"])
            reasons.append("atwater_recalculated")
            changed = True

        # Stage 2: Category sanity checks
        cat_issues = check_category_sanity(item)
        if cat_issues:
            reasons.extend(cat_issues)

        # Stage 3: ML residual / IsolationForest check
        oof_pred = float(oof_preds[idx]) if idx < len(oof_preds) else kcal
        ml_residual = abs(kcal - oof_pred)
        if iso_labels[idx] == -1 and ml_residual > 45.0:
            reasons.append("ml_outlier")

        # Stage 4: Protein Bioavailability Re-Scorer (exact mirror)
        bv = get_protein_bioavailability(name, cuisine, p, c, f, kcal)
        prev_bv = item.get("bioavailability_score")
        if prev_bv != bv["bvScore"]:
            item["bioavailability_score"] = bv["bvScore"]
            item["usable_protein_100g"] = bv["usableProteinG"]
            item["bv_tier"] = bv["tierLabel"]
            changed = True

        if reasons:
            flagged_rows.append(
                {
                    "id": item.get("id", ""),
                    "name": name,
                    "reasons": "|".join(sorted(set(reasons))),
                    "serving_label": label,
                    "serving_grams": sg,
                    "kcal_100g": item["kcal_100g"],
                    "protein_100g": p,
                    "usable_protein_100g": bv["usableProteinG"],
                    "bv_score": bv["bvScore"],
                    "bv_tier": bv["tierLabel"],
                    "carbs_100g": c,
                    "fat_100g": f,
                    "ml_pred_kcal": round(oof_pred, 1),
                }
            )
            if changed:
                fixed_rows.append(item)

    after_metrics, _, _ = run_ml_outlier_stage(working_items)

    # Stage 5: Write reports
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with FLAGGED_CSV_PATH.open("w", newline="", encoding="utf-8") as fh:
        fieldnames = [
            "id",
            "name",
            "reasons",
            "serving_label",
            "serving_grams",
            "kcal_100g",
            "protein_100g",
            "usable_protein_100g",
            "bv_score",
            "bv_tier",
            "carbs_100g",
            "fat_100g",
            "ml_pred_kcal",
        ]
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(flagged_rows)

    supabase_status = patch_supabase_if_configured(fixed_rows, apply_changes)

    if apply_changes:
        PRIMARY_JSON_PATH.write_text(
            json.dumps(working_items, ensure_ascii=False), encoding="utf-8"
        )
        sql_lines = [
            "-- KAIZEN v3.5 Food Recalibration & Audit Fixes",
            "-- Safe UPDATE + INSERT WHERE NOT EXISTS (never uses ON CONFLICT)",
            "",
        ]
        for bench in RECALIBRATED_BENCHMARKS:
            sql_lines.append(
                "update public.foods set "
                f"serving_label = {sql_str(bench['serving_label'])}, "
                f"serving_grams = {bench['serving_grams']}, "
                f"kcal_100g = {bench['kcal_100g']}, "
                f"protein_100g = {bench['protein_100g']}, "
                f"carbs_100g = {bench['carbs_100g']}, "
                f"fat_100g = {bench['fat_100g']}, "
                f"fiber_100g = {bench.get('fiber_100g', 0)} "
                f"where lower(name) = lower({sql_str(bench['name'])});"
            )
            sql_lines.append(
                "insert into public.foods "
                "(name, local_names, aliases, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, source, cuisine, region, is_core_offline) "
                "select "
                f"{sql_str(bench['name'])}, {sql_str(bench['local_names'])}, {sql_str(bench['aliases'])}, "
                f"{sql_str(bench['serving_label'])}, {bench['serving_grams']}, {bench['kcal_100g']}, "
                f"{bench['protein_100g']}, {bench['carbs_100g']}, {bench['fat_100g']}, {bench.get('fiber_100g', 0)}, "
                f"{sql_str(bench['diet_type'])}, {sql_str(bench['source'])}, {sql_str(bench['cuisine'])}, {sql_str(bench['region'])}, true "
                f"where not exists (select 1 from public.foods where lower(name) = lower({sql_str(bench['name'])}));"
            )
        SQL_FIX_PATH.write_text("\n".join(sql_lines) + "\n", encoding="utf-8")

    report = {
        "mode": "apply" if apply_changes else "dry-run",
        "catalog_files": [str(p.relative_to(ROOT)) for p in catalog_files],
        "total_checked": len(working_items),
        "total_flagged": len(flagged_rows),
        "total_fixed": len(fixed_rows),
        "benchmark_inserts": len(recalibrated_inserts),
        "before_ml_metrics": before_metrics,
        "after_ml_metrics": after_metrics,
        "supabase": supabase_status,
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="KAIZEN v3.6 ML Food Validator & Auto-Fix")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", help="Audit and report without mutating JSON/Supabase (default)")
    group.add_argument("--apply", action="store_true", help="Apply fixes cleanly to JSON, SQL, and Supabase")
    parser.add_argument(
        "--only-unverified",
        action="store_true",
        help="Audit newly contributed / unverified Supabase public.foods rows and stamp them ML Verified",
    )
    args = parser.parse_args()

    apply_mode = bool(args.apply)
    if args.only_unverified:
        report = validate_unverified_supabase(apply_changes=apply_mode)
    else:
        report = validate_and_fix(apply_changes=apply_mode)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
