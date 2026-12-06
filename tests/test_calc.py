"""benchcraft/calc.py must match web/lib/calc.js: the same answers, steps and errors for the cases in
web/test/calc_cases.json, which web/test/calc.test.mjs checks against the JavaScript.

Run: .venv/bin/python -m unittest discover -s tests   (pytest collects it too)
"""

import json
import unittest
from pathlib import Path

from benchcraft import calc

CASES = json.loads((Path(__file__).resolve().parent.parent / "web" / "test" / "calc_cases.json").read_text())


def _result(kind, args):
    try:
        out = calc.run(kind, args)
    except calc.CalcError as e:
        return {"error": str(e)}
    out.pop("kind")
    return out


class SharedCases(unittest.TestCase):
    def test_matches_javascript(self):
        self.assertGreaterEqual(len(CASES), 40)
        for case in CASES:
            with self.subTest(case["name"]):
                self.assertEqual(_result(case["kind"], case["args"]), case["expect"])

    def test_every_kind_is_covered(self):
        self.assertLessEqual(set(calc.KINDS), {c["kind"] for c in CASES})


class HandChecked(unittest.TestCase):
    def test_values(self):
        # C1 V1 = C2 V2: 0.1 M x 50 mL / 1 M = 5 mL
        r = calc.run("dilution", {"c1": 1, "c1_unit": "M", "c2": 100, "c2_unit": "mM", "v2": 50, "v2_unit": "mL"})
        self.assertEqual(r["answer"], "5 mL of stock, made up to 50 mL")
        # 294.19 g/mol x 0.1 M x 0.05 L = 1.47095 g -> 1.471 g
        r = calc.run("molarity", {"mw": 294.19, "molarity": 100, "m_unit": "mM", "volume": 50, "v_unit": "mL"})
        self.assertEqual(r["answer"], "1.471 g")
        # 2 g per 100 mL x 50 mL = 1 g
        self.assertEqual(calc.run("percent", {"percent": 2, "volume": 50, "v_unit": "mL"})["answer"], "1 g in 50 mL")
        # 1.118e-5 x 9.5 cm x 3000^2 = 955.89 -> 956 x g
        self.assertEqual(calc.run("rcf", {"rpm": 3000, "radius_mm": 95})["answer"], "956 x g")

    def test_tiny_answers_are_not_zero(self):
        # 1e-12 M x 1e-6 L / 1 M = 1e-18 L = 1e-6 pL; 100 x 1e-12 x 1e-6 = 1e-16 g = 1e-4 pg
        r = calc.run("dilution", {"c1": 1, "c1_unit": "M", "c2": 1, "c2_unit": "pM", "v2": 1, "v2_unit": "uL"})
        self.assertEqual(r["answer"], "0.000001 pL of stock, made up to 1 uL")
        r = calc.run("molarity", {"mw": 100, "molarity": 1, "m_unit": "pM", "volume": 1, "v_unit": "uL"})
        self.assertEqual(r["answer"], "0.0001 pg")

    def test_huge_and_infinite_answers_are_refused(self):
        with self.assertRaisesRegex(calc.CalcError, "^Those inputs do not give a finite answer\\.$"):
            calc.run("seeding", {"density": 1e200, "area_or_volume": 1e200, "unit": "cm2"})
        with self.assertRaisesRegex(calc.CalcError, "finite"):
            calc.run("rpm", {"rcf": 1, "radius_mm": 5e-324})  # JavaScript divides by zero to Infinity here
        with self.assertRaisesRegex(calc.CalcError, "^Those inputs give an answer too large to show\\.$"):
            calc.run("seeding", {"density": 1e10, "area_or_volume": 1e6, "unit": "cm2"})


class JavaScriptNumbers(unittest.TestCase):
    def test_js_str(self):
        for x, want in [(1.0, "1"), (2.5, "2.5"), (0.1 + 0.2, "0.30000000000000004"), (1e-6, "0.000001"),
                        (1e-7, "1e-7"), (1.5e-7, "1.5e-7"), (1e21, "1e+21"),
                        (123456789012345680000.0, "123456789012345680000"), (-0.5, "-0.5"), (0.0, "0")]:
            with self.subTest(x=x):
                self.assertEqual(calc.js_str(x), want)

    def test_rounding(self):
        # Math.round rounds halves up, where Python's round gives 2, 0 and -2.
        self.assertEqual([calc.js_round(2.5), calc.js_round(0.5), calc.js_round(-2.5)], [3, 1, -2])
        # toPrecision(6) rounds an exact tie up: 1234565 -> 1234570, not Python's 1234560.
        self.assertEqual(calc._g(1234565), "1234570")


if __name__ == "__main__":
    unittest.main()
