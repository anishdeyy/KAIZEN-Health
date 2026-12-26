#!/usr/bin/env python3
"""
KAIZEN v3.5 Automated Food & Bioavailability Regression Test Suite
Tests 26+ benchmark Indian & global foods against:
  1. Atwater Physics (±10% tolerance)
  2. Category Calorie Bounds & Street/Composite Calibration
  3. Zero-Oil Lock on steamed/boiled/raw/dairy staples
  4. Real Unit × Quantity Gram Resolution (never static 150g fallback)
  5. Strict Protein Bioavailability Ordering (Whey/Egg > Milk > Chicken/Fish > Dal > Puri/Sabji > Junk)
"""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml_pipeline"))

from validate_and_fix_foods import (  # noqa: E402
    PRIMARY_JSON_PATH,
    get_protein_bioavailability,
    is_zero_oil_food,
    resolve_unit_grams,
)


def compute_atwater_kcal(protein: float, carbs: float, fat: float, fiber: float = 0.0) -> float:
    return 4.0 * protein + 4.0 * carbs + 9.0 * fat + 2.0 * fiber


class TestKaizenFoodAccuracy(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.catalog = json.loads(PRIMARY_JSON_PATH.read_text(encoding="utf-8"))
        cls.by_lower = {str(x.get("name", "")).strip().lower(): x for x in cls.catalog}

    def assert_atwater_close(self, name: str, p: float, c: float, f: float, fib: float, kcal: float) -> None:
        expected = compute_atwater_kcal(p, c, f, fib)
        if expected < 15 and kcal < 20:
            return
        rel_err = abs(kcal - expected) / max(expected, 1.0)
        self.assertLessEqual(
            rel_err,
            0.10,
            f"{name}: Atwater mismatch (stored {kcal} vs expected {expected:.1f}, err={rel_err*100:.1f}%)",
        )

    def test_26_benchmark_foods_atwater_and_bv(self) -> None:
        # (name, p_100g, c_100g, f_100g, fib_100g, kcal_100g, min_bv, max_bv, expected_zero_oil)
        benchmarks = [
            ("Plain Steamed Rice (Chawal / Bhaat)", 2.7, 28.5, 0.3, 0.4, 129.8, 0.50, 0.55, True),
            ("Puri (Poori / Luchi)", 7.1, 46.4, 19.6, 2.5, 395.4, 0.00, 0.15, False),
            ("Chole / Chana Masala (Chickpea Curry)", 6.5, 19.5, 4.8, 4.8, 148.0, 0.45, 0.52, False),
            ("Double Egg Cheese Frankie", 10.0, 21.8, 12.7, 1.1, 245.5, 0.74, 0.82, False),
            ("Cadbury Dairy Milk (10 Rs Pack)", 7.5, 59.0, 30.0, 1.5, 539.0, 0.00, 0.00, False),
            ("Boiled Egg (Whole)", 12.6, 1.1, 10.6, 0.0, 155.0, 0.99, 1.00, True),
            ("Egg Omelette (1 Egg, Home Style)", 11.0, 1.5, 11.5, 0.2, 158.0, 0.99, 1.00, False),
            ("Boiled Egg White", 10.9, 0.7, 0.2, 0.0, 52.0, 0.85, 0.90, True),
            ("Paneer Bhurji", 14.5, 4.8, 16.8, 0.6, 228.0, 0.89, 0.93, False),
            ("Dahi / Plain Curd", 3.5, 4.7, 3.0, 0.0, 60.0, 0.89, 0.93, True),
            ("Whey Protein Isolate", 85.0, 3.0, 1.5, 0.0, 366.0, 1.00, 1.00, True),
            ("Grilled Chicken Breast", 31.0, 0.0, 3.6, 0.0, 157.0, 0.77, 0.82, False),
            ("Fish Curry (Rohu)", 15.0, 4.0, 6.5, 0.5, 136.0, 0.80, 0.86, False),
            ("Dal Tadka", 5.8, 14.2, 4.2, 3.0, 124.0, 0.46, 0.52, False),
            ("Dal Chawal", 4.5, 22.0, 2.5, 2.0, 132.5, 0.66, 0.74, False),
            ("Rajma Masala", 6.2, 18.0, 3.5, 4.5, 137.0, 0.46, 0.52, False),
            ("Roasted Peanuts", 25.8, 16.1, 49.2, 8.5, 627.0, 0.40, 0.46, False),
            ("Aloo Sabji", 1.8, 12.5, 4.5, 2.0, 102.0, 0.00, 0.15, False),
            ("Plain Tawa Roti", 8.5, 46.0, 1.5, 4.0, 240.0, 0.51, 0.57, True),
            ("Boiled Soya Chunks", 17.5, 11.0, 0.5, 4.2, 127.0, 0.56, 0.62, False),
            ("Mutton Curry", 16.0, 4.0, 11.0, 0.5, 180.0, 0.78, 0.83, False),
            ("Micellar Casein Shake", 78.0, 5.0, 2.0, 0.0, 350.0, 0.74, 0.80, False),
            ("Rajma Chawal", 5.0, 22.5, 2.6, 2.4, 138.0, 0.66, 0.74, False),
            ("Moong Dal Khichdi", 4.8, 20.0, 2.2, 2.0, 123.0, 0.66, 0.74, False),
            ("Gulab Jamun", 3.5, 52.0, 14.0, 0.5, 349.0, 0.00, 0.00, False),
            ("Mix Veg Sabji", 2.0, 9.5, 4.2, 2.4, 89.0, 0.00, 0.15, False),
        ]

        self.assertGreaterEqual(len(benchmarks), 25)
        for name, p, c, f, fib, kcal, min_bv, max_bv, zero_oil in benchmarks:
            with self.subTest(food=name):
                self.assert_atwater_close(name, p, c, f, fib, kcal)
                res = get_protein_bioavailability(name, None, p, c, f, kcal)
                self.assertGreaterEqual(res["bvScore"], min_bv, f"{name} bvScore too low: {res}")
                self.assertLessEqual(res["bvScore"], max_bv, f"{name} bvScore too high: {res}")
                self.assertEqual(is_zero_oil_food(name), zero_oil, f"{name} zero-oil mismatch")

    def test_specific_production_bug_cases(self) -> None:
        # 1. Steamed Rice 150g: zero-oil, ~195 kcal (never 282 kcal), Rice BV 0.52
        rice_row = self.by_lower.get("plain steamed rice (chawal / bhaat)")
        self.assertIsNotNone(rice_row, "Plain Steamed Rice missing from catalog")
        rice_150_kcal = round(float(rice_row["kcal_100g"]) * 1.5)
        self.assertTrue(170 <= rice_150_kcal <= 215, f"Rice 150g kcal out of range: {rice_150_kcal}")
        self.assertLessEqual(float(rice_row["fat_100g"]), 1.5)
        self.assertTrue(is_zero_oil_food("Steamed Rice"))

        # 2. 7 Puris: unit = 28g -> 196g total (never 150g), <= 2g usable protein
        puri_unit = resolve_unit_grams("Puri", "1 piece", 150)
        self.assertEqual(puri_unit, 28)
        self.assertEqual(puri_unit * 7, 196)
        puri_row = self.by_lower.get("puri (poori / luchi)")
        self.assertIsNotNone(puri_row, "Puri missing from catalog")
        puri_7_raw_p = float(puri_row["protein_100g"]) * 1.96
        puri_7_kcal = round(float(puri_row["kcal_100g"]) * 1.96)
        puri_bv = get_protein_bioavailability(
            "Puri", None, puri_7_raw_p, float(puri_row["carbs_100g"]) * 1.96, float(puri_row["fat_100g"]) * 1.96, puri_7_kcal
        )
        self.assertLessEqual(puri_bv["usableProteinG"], 2.0, f"7 puris usable protein too high: {puri_bv}")

        # 3. Chana Masala 2 katori: 300g total, Dal/Chana BV = 0.49
        chana_unit = resolve_unit_grams("Chana Masala", "1 katori", None)
        self.assertEqual(chana_unit, 150)
        self.assertEqual(chana_unit * 2, 300)
        chana_bv = get_protein_bioavailability("Chana Masala", None, 19.5, 58.5, 14.4, 444)
        self.assertEqual(chana_bv["bvScore"], 0.49)

        # 4. Double Egg Cheese Frankie (1 roll, 220g) -> ~540 kcal, 22g raw (~17g usable), 48g C, 28g F
        frankie_row = self.by_lower.get("double egg cheese frankie")
        self.assertIsNotNone(frankie_row, "Double Egg Cheese Frankie missing from catalog")
        self.assertEqual(int(frankie_row["serving_grams"]), 220)
        f_kcal = round(float(frankie_row["kcal_100g"]) * 2.2)
        f_raw_p = round(float(frankie_row["protein_100g"]) * 2.2, 1)
        f_bv = get_protein_bioavailability("Double Egg Cheese Frankie", None, f_raw_p, 48.0, 28.0, f_kcal)
        self.assertTrue(510 <= f_kcal <= 570, f"Frankie kcal mismatch: {f_kcal}")
        self.assertAlmostEqual(f_raw_p, 22.0, delta=1.5)
        self.assertEqual(f_bv["bvScore"], 0.78)
        self.assertTrue(16.0 <= f_bv["usableProteinG"] <= 18.0, f"Frankie usable protein: {f_bv}")

        # 5. Cadbury Dairy Milk 13g -> 0g usable protein
        dm_bv = get_protein_bioavailability("Cadbury Dairy Milk (10 Rs Pack)", None, 1.0, 7.7, 3.9, 70)
        self.assertEqual(dm_bv["bvScore"], 0.0)
        self.assertEqual(dm_bv["usableProteinG"], 0.0)

        # 6. Plain Veg Sabji -> <= 1g usable protein
        sabji_bv = get_protein_bioavailability("Aloo Gobi Sabji", None, 2.5, 14.0, 4.5, 108)
        self.assertLessEqual(sabji_bv["usableProteinG"], 1.0)

    def test_strict_bioavailability_hierarchy(self) -> None:
        whey = get_protein_bioavailability("Whey Protein Isolate", None, 25, 1, 0.5, 110)["bvScore"]
        egg = get_protein_bioavailability("Boiled Egg", None, 12.6, 1.1, 10.6, 155)["bvScore"]
        milk = get_protein_bioavailability("Cow's Milk / Dahi", None, 3.5, 4.7, 3.0, 60)["bvScore"]
        egg_white = get_protein_bioavailability("Boiled Egg White", None, 11, 0.7, 0.2, 52)["bvScore"]
        fish = get_protein_bioavailability("Fish Tikka", None, 22, 2, 5, 141)["bvScore"]
        chicken = get_protein_bioavailability("Grilled Chicken Breast", None, 31, 0, 3.6, 157)["bvScore"]
        dal_chawal = get_protein_bioavailability("Dal Chawal", None, 5, 22, 2.5, 130)["bvScore"]
        dal = get_protein_bioavailability("Dal Tadka", None, 6, 14, 4, 116)["bvScore"]
        puri = get_protein_bioavailability("Puri", None, 2, 13, 5.5, 110)["bvScore"]
        sabji = get_protein_bioavailability("Aloo Sabji", None, 2, 12, 4, 92)["bvScore"]
        candy = get_protein_bioavailability("Cadbury Dairy Milk", None, 1, 8, 4, 70)["bvScore"]

        self.assertLessEqual(whey, 1.0)
        self.assertEqual(whey, 1.0)
        self.assertEqual(egg, 1.0)
        self.assertGreater(whey, milk)
        self.assertGreater(milk, egg_white)
        self.assertGreater(egg_white, fish)
        self.assertGreater(fish, chicken)
        self.assertGreater(chicken, dal_chawal)
        self.assertGreater(dal_chawal, dal)
        self.assertGreater(dal, puri)
        self.assertGreater(dal, sabji)
        self.assertGreater(puri, candy)
        self.assertEqual(candy, 0.0)

    def test_protein_supplements_and_compact_tiers(self) -> None:
        yeast = get_protein_bioavailability(
            "Yeast Protein (SuperYou / Nutritional)", "supplement", 24.0, 2.0, 1.5, 119
        )
        self.assertEqual(yeast["bvScore"], 0.9)
        self.assertEqual(yeast["shortTier"], "High")
        self.assertEqual(yeast["usableProteinG"], 21.6)

        soy_iso = get_protein_bioavailability("Soy Protein Isolate", "supplement", 27.0, 1.0, 0.5, 117)
        self.assertEqual(soy_iso["bvScore"], 0.9)
        self.assertEqual(soy_iso["shortTier"], "High")

        pea_rice = get_protein_bioavailability("Plant Protein Isolate (Pea + Rice)", "supplement", 25.0, 2.0, 1.0, 118)
        self.assertEqual(pea_rice["bvScore"], 0.9)
        self.assertEqual(pea_rice["shortTier"], "High")

        dal_short = get_protein_bioavailability("Toor Dal / Arhar Dal", None, 15.6, 40.5, 7.8, 313)
        self.assertEqual(dal_short["shortTier"], "Low")
        self.assertEqual(dal_short["usableProteinG"], 7.6)


if __name__ == "__main__":
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(unittest.defaultTestLoader.loadTestsFromTestCase(TestKaizenFoodAccuracy))
    if not result.wasSuccessful():
        sys.exit(1)
