export type VoiceMealSlot = "breakfast" | "lunch" | "snack" | "dinner";

export interface DeterministicVoiceItem {
  name: string;
  quantity_label: string;
  meal_slot: VoiceMealSlot;
  estimated_grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  trust_badge: string;
}

const SPOKEN_NUMBERS: Record<string, number> = {
  half: 0.5,
  aadha: 0.5,
  ek: 1,
  one: 1,
  a: 1,
  an: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  chheh: 6,
  che: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
  dozen: 12,
  twelve: 12,
};

interface StapleDef {
  pattern: RegExp;
  name: string;
  unitSingular: string;
  unitPlural: string;
  gramsPerUnit: number;
  kcalPerUnit: number;
  proteinPerUnit: number;
  carbsPerUnit: number;
  fatPerUnit: number;
}

const VOICE_STAPLES: StapleDef[] = [
  {
    pattern: /\b(egg\s*whites?|whites?)\b/i,
    name: "Boiled Egg White",
    unitSingular: "egg white",
    unitPlural: "egg whites",
    gramsPerUnit: 33,
    kcalPerUnit: 17,
    proteinPerUnit: 3.6,
    carbsPerUnit: 0.2,
    fatPerUnit: 0.1,
  },
  {
    pattern: /\b(omelette|omlet|bhurji)\b/i,
    name: "Egg Omelette (Home Style)",
    unitSingular: "egg omelette",
    unitPlural: "egg omelettes",
    gramsPerUnit: 60,
    kcalPerUnit: 95,
    proteinPerUnit: 6.6,
    carbsPerUnit: 0.9,
    fatPerUnit: 6.9,
  },
  {
    pattern: /\b(eggs?|and[ae]y?)\b/i,
    name: "Boiled Egg (Whole)",
    unitSingular: "egg",
    unitPlural: "eggs",
    gramsPerUnit: 50,
    kcalPerUnit: 78,
    proteinPerUnit: 6.3,
    carbsPerUnit: 0.6,
    fatPerUnit: 5.3,
  },
  {
    pattern: /\b(brown\s*bread|whole\s*wheat\s*bread|breads?|slices?|toast)\b/i,
    name: "Bread Slice",
    unitSingular: "slice",
    unitPlural: "slices",
    gramsPerUnit: 28,
    kcalPerUnit: 74,
    proteinPerUnit: 2.5,
    carbsPerUnit: 13.7,
    fatPerUnit: 0.9,
  },
  {
    pattern: /\b(rotis?|chapatis?|chapathis?|phulkas?|fulkas?|rutis?)\b/i,
    name: "Roti / Chapati (Plain Tawa)",
    unitSingular: "roti",
    unitPlural: "rotis",
    gramsPerUnit: 40,
    kcalPerUnit: 110,
    proteinPerUnit: 3.6,
    carbsPerUnit: 19.2,
    fatPerUnit: 1.5,
  },
  {
    pattern: /\b(parathas?|paranthas?|aloo\s*paratha)\b/i,
    name: "Whole Wheat Paratha",
    unitSingular: "paratha",
    unitPlural: "parathas",
    gramsPerUnit: 80,
    kcalPerUnit: 240,
    proteinPerUnit: 5.2,
    carbsPerUnit: 34,
    fatPerUnit: 8.8,
  },
  {
    pattern: /\b(dal|daal|moong|toor|arhar|masoor|lentils?)\b/i,
    name: "Toor / Moong Dal",
    unitSingular: "katori",
    unitPlural: "katoris",
    gramsPerUnit: 150,
    kcalPerUnit: 155,
    proteinPerUnit: 8.0,
    carbsPerUnit: 20.0,
    fatPerUnit: 3.8,
  },
  {
    pattern: /\b(rice|chawal|bhaat|pulao|biryani)\b/i,
    name: "Plain Steamed Rice (Chawal)",
    unitSingular: "katori",
    unitPlural: "katoris",
    gramsPerUnit: 150,
    kcalPerUnit: 189,
    proteinPerUnit: 4.1,
    carbsPerUnit: 42.0,
    fatPerUnit: 0.5,
  },
  {
    pattern: /\b(paneer|cottage\s*cheese)\b/i,
    name: "Paneer (100g)",
    unitSingular: "serving (100g)",
    unitPlural: "servings (100g)",
    gramsPerUnit: 100,
    kcalPerUnit: 265,
    proteinPerUnit: 18.3,
    carbsPerUnit: 3.2,
    fatPerUnit: 20.8,
  },
  {
    pattern: /\b(chicken|murgh|murg)\b/i,
    name: "Cooked Chicken Breast (100g)",
    unitSingular: "serving (100g)",
    unitPlural: "servings (100g)",
    gramsPerUnit: 100,
    kcalPerUnit: 165,
    proteinPerUnit: 31.0,
    carbsPerUnit: 0,
    fatPerUnit: 3.6,
  },
  {
    pattern: /\b(curd|dahi|yogurt)\b/i,
    name: "Dahi / Plain Curd",
    unitSingular: "katori",
    unitPlural: "katoris",
    gramsPerUnit: 150,
    kcalPerUnit: 97,
    proteinPerUnit: 5.3,
    carbsPerUnit: 6.8,
    fatPerUnit: 5.4,
  },
  {
    pattern: /\b(milk|doodh)\b/i,
    name: "Toned Milk",
    unitSingular: "glass (250ml)",
    unitPlural: "glasses (250ml)",
    gramsPerUnit: 250,
    kcalPerUnit: 150,
    proteinPerUnit: 7.5,
    carbsPerUnit: 12.0,
    fatPerUnit: 7.5,
  },
  {
    pattern: /\b(chai|tea|coffee)\b/i,
    name: "Milk Chai / Coffee",
    unitSingular: "cup (150ml)",
    unitPlural: "cups (150ml)",
    gramsPerUnit: 150,
    kcalPerUnit: 75,
    proteinPerUnit: 2.1,
    carbsPerUnit: 10.5,
    fatPerUnit: 2.6,
  },
  {
    pattern: /\b(bananas?|kela)\b/i,
    name: "Banana",
    unitSingular: "banana",
    unitPlural: "bananas",
    gramsPerUnit: 118,
    kcalPerUnit: 105,
    proteinPerUnit: 1.3,
    carbsPerUnit: 27.0,
    fatPerUnit: 0.4,
  },
  {
    pattern: /\b(apples?|seb)\b/i,
    name: "Apple",
    unitSingular: "apple",
    unitPlural: "apples",
    gramsPerUnit: 180,
    kcalPerUnit: 95,
    proteinPerUnit: 0.5,
    carbsPerUnit: 25.0,
    fatPerUnit: 0.3,
  },
  {
    pattern: /\b(yeast\s*protein|whey|protein\s*scoop)\b/i,
    name: "Protein Scoop",
    unitSingular: "scoop",
    unitPlural: "scoops",
    gramsPerUnit: 33,
    kcalPerUnit: 120,
    proteinPerUnit: 24.0,
    carbsPerUnit: 3.3,
    fatPerUnit: 1.0,
  },
  {
    pattern: /\b(idli|idly)\b/i,
    name: "Steamed Idli",
    unitSingular: "idli",
    unitPlural: "idlis",
    gramsPerUnit: 50,
    kcalPerUnit: 78,
    proteinPerUnit: 2.2,
    carbsPerUnit: 16.5,
    fatPerUnit: 0.4,
  },
  {
    pattern: /\b(dosa|dosai)\b/i,
    name: "Plain Dosa",
    unitSingular: "dosa",
    unitPlural: "dosas",
    gramsPerUnit: 100,
    kcalPerUnit: 168,
    proteinPerUnit: 3.8,
    carbsPerUnit: 28.0,
    fatPerUnit: 4.5,
  },
  {
    pattern: /\b(poha|pohe)\b/i,
    name: "Poha (Kanda / Batata Poha)",
    unitSingular: "plate",
    unitPlural: "plates",
    gramsPerUnit: 180,
    kcalPerUnit: 255,
    proteinPerUnit: 5.2,
    carbsPerUnit: 45.9,
    fatPerUnit: 6.5,
  },
];

function detectSlotFromText(text: string, fallback: VoiceMealSlot): VoiceMealSlot {
  const lower = text.toLowerCase();
  if (/\b(breakfast|subah|nashta|morning)\b/.test(lower)) return "breakfast";
  if (/\b(lunch|dopahar|afternoon)\b/.test(lower)) return "lunch";
  if (/\b(snack|shaam|evening)\b/.test(lower)) return "snack";
  if (/\b(dinner|raat|night)\b/.test(lower)) return "dinner";
  return fallback;
}

function replaceSpokenNumbers(text: string): string {
  return text.replace(
    /\b(half|aadha|ek|one|a|an|do|two|teen|three|char|chaar|four|paanch|panch|five|chhe|chheh|che|six|saat|seven|aath|eight|nau|nine|das|ten|dozen|twelve)\b/gi,
    (tok) => String(SPOKEN_NUMBERS[tok.toLowerCase()] ?? tok)
  );
}

/**
 * Zero-latency deterministic parser for Hindi/Hinglish/English utterances
 * such as "so I eat five eggs with six bread" or "2 roti aur 1 katori dal lunch mein".
 */
export function parseVoiceMealDeterministic(
  transcript: string,
  defaultSlot: VoiceMealSlot = "lunch"
): DeterministicVoiceItem[] {
  const clean = transcript.trim();
  if (!clean) return [];

  const slot = detectSlotFromText(clean, defaultSlot);
  const normalized = replaceSpokenNumbers(
    clean
      .replace(
        /\b(so i eat|i eat|i ate|i had|maine khaya|mein khaya|khaya|please add|add karo|add|breakfast mein|lunch mein|dinner mein|snack mein|in breakfast|in lunch|in dinner|for lunch|for breakfast|for dinner|for snack)\b/gi,
        " "
      )
      .replace(/\s+/g, " ")
      .trim()
  );

  const chunks = normalized
    .split(/\s*(?:,|&|\band\b|\baur\b|\bwith\b|\bplus\b|\bke\s+saath\b|\bsaath\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const results: DeterministicVoiceItem[] = [];

  for (const chunk of chunks) {
    const matchedStaple = VOICE_STAPLES.find((s) => s.pattern.test(chunk));
    if (!matchedStaple) continue;

    const numMatch = chunk.match(/(\d+(?:\.\d+)?)/);
    let qty = numMatch ? Number(numMatch[1]) : 1;
    if (!Number.isFinite(qty) || qty <= 0) qty = 1;
    qty = Math.min(20, qty);

    const isGramUnit = /\b(g|gm|grams?)\b/i.test(chunk);
    let factor = qty;
    let grams = Math.round(matchedStaple.gramsPerUnit * factor);
    let qtyLabel = `${qty} ${qty === 1 ? matchedStaple.unitSingular : matchedStaple.unitPlural}`;

    if (isGramUnit && qty >= 15) {
      grams = Math.round(qty);
      factor = grams / Math.max(1, matchedStaple.gramsPerUnit);
      qtyLabel = `${grams}g`;
    }

    results.push({
      name: matchedStaple.name,
      quantity_label: qtyLabel,
      meal_slot: slot,
      estimated_grams: grams,
      calories: Math.round(matchedStaple.kcalPerUnit * factor),
      protein_g: Number((matchedStaple.proteinPerUnit * factor).toFixed(1)),
      carbs_g: Number((matchedStaple.carbsPerUnit * factor).toFixed(1)),
      fat_g: Number((matchedStaple.fatPerUnit * factor).toFixed(1)),
      trust_badge: "AI Grounded",
    });
  }

  return results;
}
