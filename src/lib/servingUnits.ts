import type { FoodItem } from "@/lib/db";

export interface ServingUnitOption {
  id: string;
  label: string;
  grams: number | null; // null means Custom grams / Custom ml
}

/**
 * Strips trailing or inline technical catalog tags like (IFCT), (INDB), (USDA), (OFF), [IFCT], [INDB]
 * for clean, human-readable UI display while keeping underlying search matching intact.
 */
export function formatFoodDisplayName(name: string): string {
  return String(name || "")
    .replace(/\s*(?:\(|\[)\s*(?:IFCT|INDB|USDA|OFF)\s*(?:\)|\])/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const BEVERAGE_REGEX =
  /\b(tea|chai|cha|coffee|latte|americano|cappuccino|mocha|matcha|frappuccino|frappe|espresso|macchiato|hot\s*chocolate|mcfloat|cooler|falooda|sarbath|payasam|kheer|milkshake|lassi|chaas|buttermilk|milk|shake|smoothie|juice|soup|sattu\s*drink|water|red\s*bull|monster|sting|hell\s*energy|gatorade|electral|ors|coke|coca-?cola|cola|pepsi|thums\s*up|sprite|limca|7up|mountain\s*dew|fanta|mirinda|appy\s*fizz|lahori|zeera|soda|nimbooz|ginger\s*ale|tonic|maaza|frooti|slice|tropicana|aamras|jaljeera|aam\s*panna|amul\s*kool|daab|ganne\s*ka\s*ras|ras|drink)\b/i;

const NON_BEVERAGE_EXCLUSION_REGEX =
  /\b(cake|paneer|barfi|burfi|mithai|halwa|peda|biscuit|biskit|rusk|toastea|cookie|brownie|powder|dry|flakes|cream\s*roll|sandwich|idli|momo|momos|rice|oats|burger|wrap|mcwrap|muffin|sundae|mcflurry|mcswirl|cone|croissant|cheesecake|pizza|breadsticks)\b/i;

const LIQUID_CHOCOLATE_REGEX =
  /\b(hot\s*chocolate|chocolate\s*shake|chocolate\s*milkshake|chocolate\s*frappe|dark\s*chocolate\s*frappe|mocha)\b/i;

const PLATE_BOWL_OVERRIDE_REGEX =
  /\b(pav\s*bhaji|bhaji\s*pav|misal\s*pav|usal\s*pav|chowmein|noodles|chopsuey|pasta|biryani|biriyani|fried\s*rice|pulao|pulav|khichdi|khichadi|khichri|dal\s*tadka|egg\s*tadka|dal\s*fry|dal\s*palak|dal\s*kolhapuri|dal\s*makhani|tadka|curry|butter\s*masala|kadai|karahi|shahi|do-piyaza|do\s*pyaza|pyaza|korma|vindaloo|rogan\s*josh|saagwala|chettinad|dhansak|jalfrezi|musallam|kalimirch|hyderabadi|mughlai|afghani|adraki|manchurian|chilli\s*mushroom|chilli\s*paneer|chilli\s*sauce|garlic\s*sauce|hunan\s*sauce|bean\s*sauce|pepper\s*sauce|thai\s*red|thai\s*green|mixed\s*veg|chana\s*masala|chole\s*bhature|bhel\s*puri|chaat|raita|curd|halwa|basundi|boondi|mixture|omapodi|karasev|sev|kara\s*pori|french\s*fries|kadhi)\b/i;

const COUNTABLE_REGEX =
  /\b(biscuit|biskit|rusk|toastea|cookie|brownie|khari|bun|cream\s*roll|momo|momos|samosa|vada|vadai|pav|pao|patties|puff|kulcha|naan|roti|phulka|chapati|chapathi|paratha|parantha|parotta|luchi|kochuri|kachori|dalpuri|radhaballavi|idli|idly|dosa|dosai|uttapam|egg|eggs|anda|omelette|omelet|kabab|kebab|tikka|lollipop|fish\s*finger|tandoori\s*chicken|dragon\s*chicken|chicken\s*65|paneer\s*65|appam|puttu|idiyappam|pesarattu|dhokla|bhatura|bhature|puri|poori|bhakri|thepla|cheela|chilla|pakora|pakoda|vada\s*pav|samosa\s*pav|bread|toast|sandwich|laddu|ladoo|mysore\s*pak|burfi|barfi|katli|peda|cham\s*cham|rasgulla|golla|gulab\s*jamun|petha|soan\s*papdi|jalebi|imarti|jangri|badhusha|balushahi|chandrakala|athirasam|ghewar|mohanthal|chikki|baklava|papad|murukku|thattai|seedai|mathri|papdi|gathiya|garlic\s*bread|sev\s*puri|pani\s*puri|golgappa|cutlet|tikki|scoop|banana|apple|orange|mango|guava|almonds|peanuts|bhaji|slice|burger|wrap|mcwrap|muffin|pizza|breadsticks|zingy\s*parcel|taco|mcflurry|sundae|cone|mcswirl|croissant|cheesecake|hot\s*cake|hash\s*brown|strips|wings|popcorn|fish\s*fry|pomfret|kabiraji|meatball|nuggets|bonda|punugulu|bajji|paniyaram)\b/i;

const MULTI_PIECE_SNACK_REGEX =
  /\b(momo|momos|kabab|kebab|lollipop|fish\s*finger|dragon\s*chicken|chicken\s*65|paneer\s*65|malai\s*tikka|pakoda|pakora|puri|golgappa)\b/i;

export function isBeverageFood(
  food: Pick<FoodItem, "name" | "serving_label">
): boolean {
  const name = food.name || "";
  if (NON_BEVERAGE_EXCLUSION_REGEX.test(name)) return false;
  if (/\bchocolate\b/i.test(name) && !LIQUID_CHOCOLATE_REGEX.test(name)) {
    return false;
  }
  if (/\b\d+\s*ml\b/i.test(food.serving_label || "")) return true;
  const hay = `${name} ${food.serving_label || ""}`;
  return BEVERAGE_REGEX.test(hay);
}

export function isCountableFood(
  food: Pick<FoodItem, "name" | "serving_label">
): boolean {
  if (isBeverageFood(food)) return false;
  const name = food.name || "";
  if (
    PLATE_BOWL_OVERRIDE_REGEX.test(name) &&
    !/\b(luchi|kochuri|dalpuri|radhaballavi|paratha|roti|naan|kulcha|tikka\s*kabab|malai\s*tikka|sev\s*puri|pani\s*puri|golgappa|sweet\s*boondi)\b/i.test(
      name
    )
  ) {
    return false;
  }
  const hay = `${name} ${food.serving_label || ""}`;
  return COUNTABLE_REGEX.test(hay);
}

function extractServingPieceCount(servingLabel: string | undefined): number {
  if (!servingLabel) return 1;
  const m = servingLabel.match(
    /\b(\d+)\s*(?:pc|pcs|piece|pieces|poori|pooris|idli|vada|roll|rolls)\b/i
  );
  if (!m) return 1;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 2 && n <= 12 ? n : 1;
}

export function formatServingSubtitle(
  food: Pick<FoodItem, "name" | "serving_label" | "serving_grams">
): string {
  const isDrink = isBeverageFood(food);
  const amount = Math.round(food.serving_grams || 150);
  const unit = isDrink ? "ml" : "g";
  const rawLabel = (
    food.serving_label || (isDrink ? "1 tea cup" : "1 serving")
  ).trim();
  const normalizedLabel = isDrink
    ? rawLabel.replace(/(\d+)\s*g\b/gi, "$1ml")
    : rawLabel;

  const compact = normalizedLabel.toLowerCase().replace(/\s+/g, "");
  if (
    compact === `${amount}${unit}` ||
    compact === `${amount}g` ||
    compact === `${amount}ml` ||
    /\(\s*\d+\s*(?:g|ml)\s*\)/i.test(normalizedLabel)
  ) {
    return normalizedLabel;
  }

  return `${normalizedLabel} (${amount}${unit})`;
}

/**
 * Returns category-aware serving options for a food item:
 * - Beverages: packaged can/bottle/pack (if distinct) + cutting cup (80ml), tea cup (150ml), mug/glass (250ml), tall cup (350ml), Custom ml
 * - Piece / Countable items: 1 piece, 2 pieces, 4 pieces, [1 plate (6 pcs)], Custom grams
 * - Curries / Dal / Rice / Biryani / Chowmein / Pasta / Sabzi / Namkeen: optional small serving (30-75g) + small katori (100g), katori (150g), bowl (250g), [plate], 100g, Custom grams
 */
export function getServingUnitOptions(food: FoodItem): ServingUnitOption[] {
  if (food.cuisine === "supplement") {
    const sg = Math.max(1, Math.round(food.serving_grams || 5));
    return [
      {
        id: "serving",
        label: formatServingSubtitle(food),
        grams: sg,
      },
      { id: "100g", label: "100g", grams: 100 },
      { id: "custom", label: "Custom grams", grams: null },
    ];
  }

  const sg = Math.max(5, Math.round(food.serving_grams || 150));

  if (isBeverageFood(food)) {
    const options: ServingUnitOption[] = [];
    if (![100, 150, 250].includes(sg)) {
      options.push({
        id: "serving",
        label: formatServingSubtitle(food),
        grams: sg,
      });
    } else if (/\b(can|bottle|pack)\b/i.test(food.serving_label || "")) {
      options.push({
        id: "serving",
        label: formatServingSubtitle(food),
        grams: sg,
      });
    }
    options.push(
      { id: "cutting_cup", label: "1 cutting cup (100ml)", grams: 100 },
      { id: "tea_cup", label: "1 tea cup (150ml)", grams: 150 },
      { id: "mug_glass", label: "1 glass (250ml)", grams: 250 }
    );
    if (sg >= 320 && !options.some((o) => o.grams === sg)) {
      options.push({
        id: "tall_cup",
        label: `1 tall cup (${sg}ml)`,
        grams: sg,
      });
    }
    options.push({ id: "custom", label: "Custom ml", grams: null });
    return options;
  }

  if (isCountableFood(food)) {
    const hay = `${food.name} ${food.serving_label || ""}`;
    const multiPiece = MULTI_PIECE_SNACK_REGEX.test(hay);
    const labelCount = extractServingPieceCount(food.serving_label);
    const perPieceGrams =
      labelCount > 1 ? Math.max(5, Math.round(sg / labelCount)) : sg;

    const options: ServingUnitOption[] = [
      { id: "1pc", label: `1 piece (${perPieceGrams}g)`, grams: perPieceGrams },
      {
        id: "2pcs",
        label: `2 pieces (${perPieceGrams * 2}g)`,
        grams: perPieceGrams * 2,
      },
      {
        id: "4pcs",
        label: `4 pieces (${perPieceGrams * 4}g)`,
        grams: perPieceGrams * 4,
      },
    ];

    if (multiPiece) {
      options.push({
        id: "plate6",
        label: `1 plate (6 pcs) (${perPieceGrams * 6}g)`,
        grams: perPieceGrams * 6,
      });
    }

    options.push({ id: "custom", label: "Custom grams", grams: null });
    return options;
  }

  const labelLower = (food.serving_label || "").toLowerCase();
  const options: ServingUnitOption[] = [];
  if (sg < 90) {
    options.push({
      id: "serving",
      label: formatServingSubtitle(food),
      grams: sg,
    });
  }
  options.push(
    { id: "small_katori", label: "1 small katori (100g)", grams: 100 },
    { id: "katori", label: "1 katori (150g)", grams: 150 },
    { id: "bowl", label: "1 bowl (250g)", grams: 250 }
  );
  if (labelLower.includes("plate") || sg >= 260) {
    const plateG = sg >= 260 ? sg : 300;
    options.push({
      id: "plate",
      label: `1 plate (${plateG}g)`,
      grams: plateG,
    });
  }
  options.push({ id: "100g", label: "100g", grams: 100 });
  options.push({ id: "custom", label: "Custom grams", grams: null });
  return options;
}

export function getDefaultUnitId(food: FoodItem): string {
  if (food.cuisine === "supplement") return "serving";
  const sg = Math.max(5, Math.round(food.serving_grams || 150));
  const labelLower = (food.serving_label || "").toLowerCase();

  if (isBeverageFood(food)) {
    if (
      ![100, 150, 250].includes(sg) ||
      /\b(can|bottle|pack)\b/i.test(food.serving_label || "")
    ) {
      return "serving";
    }
    if (sg <= 115) return "cutting_cup";
    if (sg <= 190) return "tea_cup";
    return "mug_glass";
  }

  if (isCountableFood(food)) {
    const hay = `${food.name} ${food.serving_label || ""}`;
    const multiPiece = MULTI_PIECE_SNACK_REGEX.test(hay);
    const labelCount = extractServingPieceCount(food.serving_label);
    if (multiPiece && (labelCount >= 5 || labelLower.includes("plate"))) {
      return "plate6";
    }
    if (labelCount === 4) return "4pcs";
    if (labelCount === 2 || labelCount === 3) return "2pcs";
    return "1pc";
  }

  if (sg < 90) return "serving";
  if (labelLower.includes("plate") || sg >= 260) return "plate";
  if (labelLower.includes("bowl") || sg >= 190) return "bowl";
  if (sg <= 115) return "small_katori";
  return "katori";
}

export function computePortionMacros(
  food: FoodItem,
  unitOption: ServingUnitOption,
  quantity: number,
  customGramsValue: number
) {
  const safeQty = Math.max(0.25, Math.min(50, quantity || 1));
  const totalGrams =
    unitOption.grams === null
      ? Math.max(1, Math.round(customGramsValue || 100))
      : Math.max(1, Math.round(unitOption.grams * safeQty));

  const isLiquid = isBeverageFood(food);
  const unitSuffix = isLiquid ? "ml" : "g";
  const shortUnit = unitOption.label
    .replace(/\s*\([^)]*\)$/, "")
    .replace(/\s*\([^)]*\)/g, (m) => (m.includes("pcs") ? m : ""))
    .trim();
  const quantityLabel =
    unitOption.grams === null
      ? `${totalGrams}${unitSuffix}`
      : unitOption.id === "100g"
        ? `${totalGrams}g`
        : `${safeQty} × ${shortUnit} (${totalGrams}${unitSuffix})`;

  const factor = totalGrams / 100;
  return {
    totalGrams,
    quantityLabel,
    kcal: Math.round(food.kcal_100g * factor),
    protein_g: Number((food.protein_100g * factor).toFixed(1)),
    carbs_g: Number((food.carbs_100g * factor).toFixed(1)),
    fat_g: Number((food.fat_100g * factor).toFixed(1)),
  };
}

/**
 * Resolves a realistic single-unit weight (in g or ml) from dish name + serving label,
 * preventing bogus static 150g defaults on countables like puris, rotis, eggs, or frankies.
 */
export function resolveUnitGrams(
  foodName: string,
  servingLabel?: string | null,
  fallbackGrams?: number | null
): number {
  const hay = `${foodName || ""} ${servingLabel || ""}`.toLowerCase();
  const label = (servingLabel || "").toLowerCase();
  const rawFallback = Number(fallbackGrams);
  const validFallback =
    Number.isFinite(rawFallback) && rawFallback >= 5 && rawFallback <= 1500
      ? rawFallback
      : null;

  // Explicit weight inside servingLabel e.g. "(28g)" or "(220g)" — trust unless suspiciously 150g for a discrete piece
  const explicitMatch = label.match(/(\d+(?:\.\d+)?)\s*(?:g|ml)\b/i);
  const explicitVal = explicitMatch ? Math.round(Number(explicitMatch[1])) : null;

  if (
    /\b(puri|poori|luchi)\b/i.test(foodName) &&
    !/\b(bhel|pani|sev|dahi|masala)\b/i.test(foodName)
  ) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 60 ? explicitVal : 28;
  }
  if (/\b(bhatura|bhature)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 120 ? explicitVal : 65;
  }
  if (/\b(roti|chapati|chapathi|phulka|ruti)\b/i.test(foodName) && !/\broll\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 80 ? explicitVal : 35;
  }
  if (/\b(paratha|parantha)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 ? explicitVal : 90;
  }
  if (/\b(naan|kulcha)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 ? explicitVal : 95;
  }
  if (/\b(idli|idly)\b/i.test(foodName) && !/\bsambar\b/i.test(hay)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 80 ? explicitVal : 40;
  }
  if (/\b(dosa|dosai)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 ? explicitVal : 90;
  }
  if (/\b(frankie|kathi|wrap)\b/i.test(foodName) || /\begg\s*roll\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 ? explicitVal : 220;
  }
  if (/\b(samosa)\b/i.test(foodName) && !/\bchaat\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 ? explicitVal : 75;
  }
  if (/\b(egg\s*white|safedi)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 60 ? explicitVal : 33;
  }
  if (/\b(omelette|omlet)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 140 ? explicitVal : 60;
  }
  if (/\b(boiled\s*egg|egg|eggs|anda)\b/i.test(foodName) && !/\b(curry|fried\s*rice|biryani|bhurji|roll|frankie)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 90 ? explicitVal : 50;
  }
  if (/\b(biscuit|biskit|cookie)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 35 ? explicitVal : 12;
  }
  if (/\b(rusk|toastea)\b/i.test(foodName)) {
    return explicitVal && explicitVal !== 150 && explicitVal <= 35 ? explicitVal : 15;
  }

  if (/\bsmall\s*katori\b/i.test(label)) return 100;
  if (/\bkatori\b/i.test(label)) return 150;
  if (/\bplate\b/i.test(label)) return explicitVal || validFallback || 300;
  if (/\bbowl\b/i.test(label)) return explicitVal || validFallback || 250;
  if (/\b(glass|mug)\b/i.test(label)) return explicitVal || validFallback || 250;
  if (/\b(cutting\s*cup)\b/i.test(label)) return 100;
  if (/\b(cup|tea\s*cup)\b/i.test(label)) return explicitVal || validFallback || 150;

  if (explicitVal) return explicitVal;
  if (validFallback) return Math.round(validFallback);
  return isBeverageFood({ name: foodName, serving_label: servingLabel || "" }) ? 150 : 150;
}

/**
 * Formats an accurate `qty × unit (totalGrams, optionalOilNote)` label,
 * multiplying unit weight by quantity and stripping stale hardcoded `(150g)` tags.
 */
export function formatRealQuantityLabel(
  foodName: string,
  rawServingLabel: string,
  qty: number,
  unitGrams: number,
  oilNote?: string | null
): { quantityLabel: string; totalGrams: number; effectiveQty: number } {
  const cleanedLabel = (rawServingLabel || "1 serving")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  let effectiveQty = Math.max(0.25, Math.round((Number(qty) || 1) * 10) / 10);
  let singleUnitText = cleanedLabel || "1 serving";

  const leadingMatch = singleUnitText.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
  if (effectiveQty === 1 && leadingMatch) {
    const embeddedCount = Number(leadingMatch[1]);
    if (Number.isFinite(embeddedCount) && embeddedCount > 1 && embeddedCount <= 20) {
      effectiveQty = embeddedCount;
      singleUnitText = `1 ${leadingMatch[2].trim()}`;
    }
  }

  const resolvedSingleGrams = Math.max(
    5,
    Math.round(unitGrams > 0 ? unitGrams : resolveUnitGrams(foodName, singleUnitText))
  );
  const totalGrams = Math.max(5, Math.round(resolvedSingleGrams * effectiveQty));
  const isLiquid = isBeverageFood({ name: foodName, serving_label: singleUnitText });
  const unitSuffix = isLiquid ? "ml" : "g";

  const qtyPrefix = effectiveQty === 1 ? "" : `${effectiveQty} × `;
  const metaParts = [`${totalGrams}${unitSuffix}`];
  if (oilNote && oilNote.trim().length > 0) {
    metaParts.push(oilNote.trim());
  }

  return {
    quantityLabel: `${qtyPrefix}${singleUnitText} (${metaParts.join(", ")})`,
    totalGrams,
    effectiveQty,
  };
}
