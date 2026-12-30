export type BioavailabilityTierLabel =
  | "High BV"
  | "Moderate BV"
  | "Incomplete / Low BV"
  | "Negligible";

export type CompactBvLabel = "High" | "Med" | "Low" | "Negligible";

export interface ProteinBioavailabilityResult {
  bvScore: number;
  usableProteinG: number;
  tierLabel: BioavailabilityTierLabel;
  shortTier: CompactBvLabel;
  friendlyLabel: string;
  tooltipText: string;
}

export function getFriendlyProteinLabel(bvScore: number): string {
  const pct = Math.round(Math.min(1, Math.max(0, bvScore)) * 100);
  if (bvScore >= 0.75) return `Great protein · ${pct}% absorbed`;
  if (bvScore >= 0.55) return `Good protein · ${pct}% absorbed`;
  if (bvScore >= 0.3) return `Low-quality protein · ${pct}% absorbed`;
  return "Mostly carbs & fat";
}

const EXPLICIT_PROTEIN_SUPPLEMENT_REGEX =
  /\b(whey|protein\s*isolate|whey\s*concentrate|whey\s*protein|protein\s*bar|protein\s*shake|casein)\b/i;

const JUNK_SWEETS_DRINKS_ZERO_REGEX =
  /\b(biscuit|biskit|rusk|toastea|toast\s*biscuit|cookie|cookies|cake|pastry|pastries|donut|doughnut|mithai|laddu|ladoo|burfi|barfi|katli|halwa|jalebi|gulab\s*jamun|rasgulla|roshogolla|sandesh|kalakand|milk\s*cake|peda|mysore\s*pak|soan\s*papdi|cham\s*cham|rasmalai|basundi|rabri|petha|imarti|jangri|badhusha|balushahi|chandrakala|athirasam|ghewar|mohanthal|chikki|baklava|boondi|shrikhand|chips|kurkure|lays|namkeen|mixture|murukku|bhujia|bhujiya|sev|karasev|omapodi|thattai|seedai|mathri|gathiya|papad|french\s*fries|fries|cold\s*drink|soft\s*drink|energy\s*drink|soda|cola|coca-?cola|coke|pepsi|thums\s*up|sprite|limca|7up|fanta|mirinda|mountain\s*dew|appy\s*fizz|lahori\s*zeera|red\s*bull|monster|sting|gatorade|juice|maaza|frooti|slice|tropicana|candy|chocolate|cadbury|dairy\s*milk|kitkat|kit\s*kat|perk|munch|5\s*star|snickers|mars|twix|bounty|gems|ice\s*cream|kulfi|falooda|brownie|cream\s*roll|khari|bun\s*maska|jam|squash|ketchup|mayonnaise|mayo|bhel\s*puri|sev\s*puri|pani\s*puri|golgappa|puchka|fuchka|papdi\s*chaat|aloo\s*tikki\s*chaat|samosa\s*chaat|dahi\s*bhalla)\b/i;

const DEEP_FRIED_BREAD_REGEX =
  /\b(puri|poori|luchi|bhatura|bhature|kachori|kochuri|samosa|pakora|pakoda|bhajiya|bhajia|bonda|punugulu)\b/i;

const PLAIN_VEG_SABJI_REGEX =
  /\b(aloo|potato|gobi|gobhi|cauliflower|bhindi|okra|ladyfinger|mix\s*veg|mixed\s*veg|sabji|sabzi|baingan|brinjal|eggplant|tinda|lauki|bottle\s*gourd|karela|bitter\s*gourd|torai|ridge\s*gourd|parwal|kundru|tindora|cabbage|patta\s*gobhi|shimla\s*mirch|capsicum|matar\s*aloo|aloo\s*matar|aloo\s*gobhi|jeera\s*aloo|dahi\s*aloo|palak\s*aloo|tarkari|poriyal|thoran|avial|eromba|pitika|saag|sarson)\b/i;

const HIGH_PROTEIN_PARTNER_REGEX =
  /\b(paneer|egg|eggs|anda|dim|chicken|murgh|mutton|gosht|fish|prawn|keema|soya|soy|tofu|whey|casein)\b/i;

const COMPOSITE_WRAP_CONTAINER_REGEX =
  /\b(frankie|kathi|roll|wrap|shawarma|burger|pizza|sandwich|bread\s*omelette|bread\s*omlet|paratha|parantha|biryani|biriyani|pulao|pulav|fried\s*rice|noodles|chowmein|pasta|momo|momos|puff|patty|patties|toast|bread|kulcha|naan)\b/i;

const COMPLEMENTARY_COMBO_REGEX =
  /\b(khichdi|khichri|khichuri|dal\s*chawal|rajma\s*chawal|chole\s*chawal|kadhi\s*chawal|idli|idly|dosa|dosai|pongal|uttapam|pesarattu|bisi\s*bele|missi\s*roti)\b/i;

const LEGUME_PRESENT_REGEX =
  /\b(dal|lentil|moong|mung|masoor|toor|arhar|urad|chana|rajma|chole|sambar|sambhar|kadhi)\b/i;

const GRAIN_PRESENT_REGEX =
  /\b(rice|chawal|bhat|bhaat|roti|chapati|chapathi|phulka|khichdi|khichri|idli|dosa)\b/i;

const WHEY_REGEX =
  /\b(whey|protein\s*isolate|whey\s*concentrate|whey\s*protein|protein\s*shake)\b/i;

const HIGH_BV_PLANT_YEAST_SUPPLEMENT_REGEX =
  /\b(yeast\s*protein|superyou|fermented\s*yeast|plant\s*protein\s*isolate|plant\s*\/\s*pea\s*protein|pea\s*\+\s*rice|pea\s*and\s*rice|pea-?rice|soy\s*protein\s*isolate|soya\s*protein\s*isolate|vegan\s*protein\s*isolate)\b/i;

const EGG_WHITE_REGEX = /\b(egg\s*white|egg\s*whites|safedi)\b/i;

const WHOLE_EGG_REGEX =
  /\b(egg|eggs|anda|dim|omelette|omlet|egg\s*bhurji|egg\s*curry|poached|scrambled)\b/i;

const CASEIN_REGEX = /\b(casein|cottage\s*cheese)\b/i;

const PLANT_SOY_MILK_REGEX = /\b(soy\s*milk|soya\s*milk)\b/i;
const PLANT_ALMOND_MILK_REGEX = /\b(almond\s*milk)\b/i;
const PLANT_OAT_MILK_REGEX = /\b(oat\s*milk)\b/i;

const COW_DAIRY_REGEX =
  /\b(milk|dahi|curd|yogurt|yoghurt|greek\s*yogurt|lassi|chaas|chaach|buttermilk|paneer|chhena|chenna|raita|cheese|skimmed|skim\s*milk)\b/i;

const FISH_SEAFOOD_REGEX =
  /\b(fish|macher|machli|prawn|prawns|chingri|shrimp|tuna|salmon|rohu|katla|bhetki|vetki|pomfret|surmai|hilsa|ilish|crab|nandu|seafood|cod|mackerel|sardine|seafood)\b/i;

const RED_MEAT_REGEX =
  /\b(beef|mutton|gosht|mangsho|lamb|goat|keema|pork|steak|nihari|rogan\s*josh|red\s*meat)\b/i;

const CHICKEN_REGEX =
  /\b(chicken|murgh|murg|tandoori\s*chicken|kabab|kebab|lollipop|tangri)\b/i;

const SOY_REGEX = /\b(soya|soy|tofu|tempeh|edamame)\b/i;

const WHEAT_GRAIN_REGEX =
  /\b(wheat|atta|roti|chapati|chapathi|phulka|ruti|paratha|parantha|parotta|naan|kulcha|dalia|daliya|oats|suji|sewai|bread|toast|pasta|bhakri|thepla|seitan|poha|upma|puttu|ragi|jowar|bajra|millet|quinoa)\b/i;

const RICE_REGEX =
  /\b(rice|chawal|bhat|bhaat|basmati|jasmine|steamed\s*rice|brown\s*rice|curd\s*rice|lemon\s*rice)\b/i;

const DAL_LEGUMES_REGEX =
  /\b(dal|lentil|lentils|moong|mung|masoor|toor|arhar|urad|chana|rajma|chole|chickpea|chickpeas|sprout|sprouts|sambar|sambhar|kadhi|ghugni|besan|sattu|beans|kidney\s*bean|black\s*bean|hummus|kadala|tarka|moth|lobia)\b/i;

const PEANUTS_NUTS_REGEX =
  /\b(peanut|peanuts|peanut\s*butter|groundnut|singdana|almond|almonds|badam|cashew|cashews|kaju|walnut|akhrot|pistachio|pista|nuts|trail\s*mix|seed|seeds|chia|flax)\b/i;

function tierLabelFromBv(bvScore: number): BioavailabilityTierLabel {
  if (bvScore >= 0.78) return "High BV";
  if (bvScore >= 0.55) return "Moderate BV";
  if (bvScore >= 0.35) return "Incomplete / Low BV";
  return "Negligible";
}

export function getCompactBvLabel(bvScore: number): CompactBvLabel {
  if (bvScore >= 0.78) return "High";
  if (bvScore >= 0.55) return "Med";
  if (bvScore >= 0.35) return "Low";
  return "Negligible";
}

/**
 * Deterministic Protein Bioavailability Engine for all foods.
 * Applies Biological Value (BV) + low-density carb/fat/junk guards capped strictly at 1.00.
 */
export function getProteinBioavailability(
  name: string,
  category?: string | null,
  proteinG = 0,
  carbsG = 0,
  fatG = 0,
  kcal = 0
): ProteinBioavailabilityResult {
  const hay = `${name || ""} ${category || ""}`.trim();
  const safeProtein = Math.max(0, Number(proteinG) || 0);
  const safeCarbs = Math.max(0, Number(carbsG) || 0);
  const safeFat = Math.max(0, Number(fatG) || 0);
  const safeKcal = Math.max(0, Number(kcal) || 0);

  const effectiveKcal =
    safeKcal > 0 ? safeKcal : 4 * safeProtein + 4 * safeCarbs + 9 * safeFat;
  const proteinPer100Kcal =
    effectiveKcal > 0 ? safeProtein / (effectiveKcal / 100) : null;

  let bvScore = 0.55;

  if (!hay) {
    bvScore = 0.55;
  } else if (
    JUNK_SWEETS_DRINKS_ZERO_REGEX.test(hay) &&
    !EXPLICIT_PROTEIN_SUPPLEMENT_REGEX.test(hay)
  ) {
    // 1. Zero-BV guard for sweets, mithai, biscuits, rusks, chocolates, chips, namkeen, sodas
    bvScore = 0.0;
  } else if (
    DEEP_FRIED_BREAD_REGEX.test(hay) &&
    !HIGH_PROTEIN_PARTNER_REGEX.test(hay) &&
    (proteinPer100Kcal === null || proteinPer100Kcal < 3.0)
  ) {
    // 2a. Deep-fried breads & snacks (puri, bhature, kachori, samosa) -> <= 0.15
    bvScore = 0.14;
  } else if (
    PLAIN_VEG_SABJI_REGEX.test(hay) &&
    !HIGH_PROTEIN_PARTNER_REGEX.test(hay) &&
    !DAL_LEGUMES_REGEX.test(hay) &&
    !/\b(paratha|parantha|roti|kulcha|rice|pulao|sandwich)\b/i.test(hay) &&
    (proteinPer100Kcal === null || proteinPer100Kcal < 3.0)
  ) {
    // 2b. Plain vegetable sabjis with minimal protein density (< 3g P / 100 kcal)
    bvScore = 0.15;
  } else if (HIGH_BV_PLANT_YEAST_SUPPLEMENT_REGEX.test(hay)) {
    // Complete fermented yeast, soy/plant isolate, and pea+rice complementary protein supplements
    bvScore = 0.9;
  } else if (WHEY_REGEX.test(hay)) {
    // Capped at 1.00 (never multiply by >100%)
    bvScore = 1.0;
  } else if (
    COMPOSITE_WRAP_CONTAINER_REGEX.test(hay) &&
    HIGH_PROTEIN_PARTNER_REGEX.test(`${hay} `) &&
    !/\b(bhel\s*puri|pani\s*puri|sev\s*puri)\b/i.test(hay)
  ) {
    // 3. Composite egg/chicken/paneer wraps, frankies, rolls, bread omelette, egg fried rice
    bvScore = 0.78;
  } else if (
    COMPOSITE_WRAP_CONTAINER_REGEX.test(hay) &&
    /\bcheese\b/i.test(hay) &&
    /\b(egg|chicken|mutton|fish|paneer|soya)\b/i.test(hay)
  ) {
    bvScore = 0.78;
  } else if (
    COMPLEMENTARY_COMBO_REGEX.test(hay) ||
    (LEGUME_PRESENT_REGEX.test(hay) && GRAIN_PRESENT_REGEX.test(hay))
  ) {
    // 4. Complementary Indian combos (khichdi, dal chawal, rajma chawal, idli/dosa + sambar, missi roti)
    bvScore = 0.7;
  } else if (EGG_WHITE_REGEX.test(hay)) {
    bvScore = 0.88;
  } else if (WHOLE_EGG_REGEX.test(hay)) {
    bvScore = 1.0;
  } else if (PLANT_SOY_MILK_REGEX.test(hay)) {
    bvScore = 0.59;
  } else if (PLANT_ALMOND_MILK_REGEX.test(hay)) {
    bvScore = 0.43;
  } else if (PLANT_OAT_MILK_REGEX.test(hay)) {
    bvScore = 0.54;
  } else if (CASEIN_REGEX.test(hay)) {
    bvScore = 0.77;
  } else if (COW_DAIRY_REGEX.test(hay)) {
    bvScore = 0.91;
  } else if (FISH_SEAFOOD_REGEX.test(hay)) {
    bvScore = 0.83;
  } else if (RED_MEAT_REGEX.test(hay)) {
    bvScore = 0.8;
  } else if (CHICKEN_REGEX.test(hay)) {
    bvScore = 0.79;
  } else if (SOY_REGEX.test(hay)) {
    bvScore = 0.59;
  } else if (WHEAT_GRAIN_REGEX.test(hay)) {
    bvScore = 0.54;
  } else if (RICE_REGEX.test(hay)) {
    bvScore = 0.52;
  } else if (DAL_LEGUMES_REGEX.test(hay)) {
    bvScore = 0.49;
  } else if (PEANUTS_NUTS_REGEX.test(hay)) {
    bvScore = 0.43;
  } else if (proteinPer100Kcal !== null && proteinPer100Kcal < 3.0) {
    bvScore = 0.15;
  }

  const clampedBv = Math.min(1.0, Math.max(0.0, Number(bvScore.toFixed(2))));
  const usableProteinG = Number((safeProtein * clampedBv).toFixed(1));
  const friendlyLabel = getFriendlyProteinLabel(clampedBv);
  const tooltipText = `${Math.round(safeProtein)}g total protein in food → ${Math.round(usableProteinG)}g absorbed by your body`;

  return {
    bvScore: clampedBv,
    usableProteinG,
    tierLabel: tierLabelFromBv(clampedBv),
    shortTier: getCompactBvLabel(clampedBv),
    friendlyLabel,
    tooltipText,
  };
}

/**
 * Returns bioavailability multiplier (0.00 - 1.00) for usable daily protein.
 */
export function getProteinQualityMultiplier(
  foodName: string,
  category?: string | null,
  proteinG = 0,
  carbsG = 0,
  fatG = 0,
  kcal = 0
): number {
  return getProteinBioavailability(
    foodName,
    category,
    proteinG,
    carbsG,
    fatG,
    kcal
  ).bvScore;
}

/**
 * Computes usable (bioavailable) protein grams from raw food label protein grams.
 */
export function getUsableProtein(
  foodName: string,
  rawProteinG: number,
  category?: string | null,
  carbsG = 0,
  fatG = 0,
  kcal = 0
): number {
  return getProteinBioavailability(
    foodName,
    category,
    rawProteinG,
    carbsG,
    fatG,
    kcal
  ).usableProteinG;
}

/**
 * Plain-English protein bioavailability tier label.
 */
export function getProteinQualityTier(
  multiplier: number
): BioavailabilityTierLabel {
  return tierLabelFromBv(multiplier);
}
