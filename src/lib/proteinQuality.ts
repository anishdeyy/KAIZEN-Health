const JUNK_OR_SWEETS_ZERO_REGEX =
  /\b(biscuit|biskit|rusk|toastea|toast\s*biscuit|cookie|cookies|cake|pastry|donut|mithai|laddu|ladoo|burfi|barfi|katli|halwa|jalebi|gulab\s*jamun|rasgulla|roshogolla|peda|mysore\s*pak|soan\s*papdi|cham\s*cham|basundi|petha|imarti|jangri|badhusha|balushahi|chandrakala|athirasam|ghewar|mohanthal|chikki|baklava|boondi|chips|namkeen|mixture|murukku|bhujia|bhujiya|sev|karasev|omapodi|thattai|seedai|papad|samosa|kachori|kochuri|pakoda|pakora|fries|cold\s*drink|soft\s*drink|energy\s*drink|soda|cola|coca-?cola|pepsi|thums\s*up|sprite|limca|7up|fanta|mirinda|mountain\s*dew|appy\s*fizz|red\s*bull|monster|sting|gatorade|juice|maaza|frooti|slice|tropicana|candy|chocolate|brownie|cream\s*roll|khari|bun\s*maska)\b/i;

const COMPLETE_DAIRY_EGG_WHEY_REGEX =
  /\b(whey|isolate|casein|egg|eggs|anda|dim|omelette|omlet|bhurji|milk|paneer|curd|dahi|yogurt|cheese|lassi|chaas|buttermilk|greek\s*yogurt|chhena|chenna|raita|poached|pouched)\b/i;

const MEAT_FISH_REGEX =
  /\b(chicken|murgh|murg|fish|macher|machli|mutton|gosht|mangsho|prawn|chingri|shrimp|tuna|salmon|rohu|katla|bhetki|meat|keema|tandoori\s*chicken|kabab|kebab|lollipop|tangri)\b/i;

const SOY_REGEX = /\b(soya|soy|tofu|tempeh|edamame)\b/i;

const COMPLEMENTARY_COMBO_REGEX =
  /\b(khichdi|khichri|khichuri|dal\s*chawal|rajma\s*chawal|chole\s*chawal|idli|idly|dosa|dosai|pongal|uttapam|pesarattu|bisi\s*bele)\b/i;

const LEGUME_DAL_REGEX =
  /\b(dal|lentil|moong|mung|masoor|toor|arhar|urad|chana|rajma|chole|chickpea|sprout|sprouts|sambar|sambhar|kadhi|ghugni|besan|sattu|dalpuri|kadala)\b/i;

const GRAIN_NUT_INCOMPLETE_REGEX =
  /\b(roti|chapati|chapathi|phulka|ruti|paratha|parantha|parotta|naan|kulcha|luchi|puri|poori|bhatura|bhature|rice|chawal|bhat|pulao|pulav|biryani|biriyani|oats|poha|upma|bread|pasta|noodles|chowmein|chopsuey|peanut|peanuts|groundnut|almond|almonds|badam|cashew|cashews|kaju|walnut|nuts|daliya|bhakri|thepla|appam|puttu)\b/i;

/**
 * Returns DIAAS-informed bioavailability multiplier for usable daily protein:
 * - 1.00: Whey, eggs, paneer, milk, curd/dahi, cheese, lassi, chaas
 * - 0.95: Chicken, fish, mutton, prawns, meat, kabab
 * - 0.88: Soya, tofu, tempeh
 * - 0.82: Grain + legume combos (khichdi, dal chawal, idli, dosa, pongal)
 * - 0.65: Isolated dals, legumes, rajma, chole, sprouts
 * - 0.52: Grains, rotis, rice, oats, pasta, nuts
 * - 0.00: Biscuits, rusks, sweets, mithai, namkeen, fried snacks, sodas, juices
 * - 0.70: Unclassified whole foods
 */
export function getProteinQualityMultiplier(
  foodName: string,
  category?: string
): number {
  const hay = `${foodName || ""} ${category || ""}`.trim();
  if (!hay) return 0.7;

  if (JUNK_OR_SWEETS_ZERO_REGEX.test(hay)) return 0.0;
  if (COMPLETE_DAIRY_EGG_WHEY_REGEX.test(hay)) return 1.0;
  if (MEAT_FISH_REGEX.test(hay)) return 0.95;
  if (SOY_REGEX.test(hay)) return 0.88;
  if (COMPLEMENTARY_COMBO_REGEX.test(hay)) return 0.82;
  if (LEGUME_DAL_REGEX.test(hay)) return 0.65;
  if (GRAIN_NUT_INCOMPLETE_REGEX.test(hay)) return 0.52;

  return 0.7;
}

/**
 * Computes usable (bioavailable) protein grams from raw food label protein grams.
 */
export function getUsableProtein(
  foodName: string,
  rawProteinG: number,
  category?: string
): number {
  const safeRaw = Math.max(0, Number(rawProteinG) || 0);
  const mult = getProteinQualityMultiplier(foodName, category);
  return Number((safeRaw * mult).toFixed(1));
}

/**
 * Plain-English protein quality label for non-technical users.
 */
export function getProteinQualityTier(multiplier: number): string {
  if (multiplier >= 0.98) return "Complete 100%";
  if (multiplier >= 0.85) return "High 90%+";
  if (multiplier >= 0.6) return "Medium ~65%";
  if (multiplier > 0) return "Incomplete ~50%";
  return "Not counted 0%";
}
