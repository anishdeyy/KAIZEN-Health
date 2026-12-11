import type { DietType } from "@/lib/nutrition";

export interface BudgetProteinItem {
  keyword: string;
  label: string;
  rupeesPer10gProtein: number;
  dietTypes: DietType[];
}

export const INDIAN_BUDGET_PROTEIN_LIST: BudgetProteinItem[] = [
  {
    keyword: "soya",
    label: "Soya Chunks",
    rupeesPer10gProtein: 4,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "egg",
    label: "Boiled Eggs / Egg Whites",
    rupeesPer10gProtein: 10,
    dietTypes: ["egg", "non_veg"],
  },
  {
    keyword: "chana",
    label: "Roasted Chana / Sattu",
    rupeesPer10gProtein: 10,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "sattu",
    label: "Sattu Drink",
    rupeesPer10gProtein: 10,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "dal",
    label: "Moong Dal / Sprouts",
    rupeesPer10gProtein: 12,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "sprout",
    label: "Moong Sprouts",
    rupeesPer10gProtein: 12,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "peanut",
    label: "Peanuts",
    rupeesPer10gProtein: 12,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "curd",
    label: "Skim Milk / Curd / Chaas",
    rupeesPer10gProtein: 18,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "milk",
    label: "Skim Milk / Chaas",
    rupeesPer10gProtein: 18,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "chicken",
    label: "Chicken Breast",
    rupeesPer10gProtein: 20,
    dietTypes: ["non_veg"],
  },
  {
    keyword: "whey",
    label: "Whey Protein",
    rupeesPer10gProtein: 25,
    dietTypes: ["veg", "egg", "non_veg"],
  },
  {
    keyword: "paneer",
    label: "Paneer / Low-Fat Paneer",
    rupeesPer10gProtein: 32,
    dietTypes: ["veg", "egg", "non_veg"],
  },
];

export function estimateCostPer10gProtein(dishName: string): number | null {
  const lower = dishName.toLowerCase();
  for (const item of INDIAN_BUDGET_PROTEIN_LIST) {
    if (lower.includes(item.keyword)) {
      return item.rupeesPer10gProtein;
    }
  }
  if (lower.includes("besan") || lower.includes("chilla")) return 13;
  if (lower.includes("tofu")) return 22;
  if (lower.includes("fish")) return 24;
  return null;
}

export function getBudgetPromptGuide(dietType: DietType): string {
  const allowed = INDIAN_BUDGET_PROTEIN_LIST.filter((i) =>
    i.dietTypes.includes(dietType)
  );
  return allowed
    .map((i) => `${i.label} (~₹${i.rupeesPer10gProtein}/10g Protein)`)
    .join(", ");
}
