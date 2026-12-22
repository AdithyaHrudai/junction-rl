"""Regression tests for the descriptive report (AI-assisted implementation)."""
import unittest

from benchmarks.stress_report import analyze, markdown, POLICIES, SCENARIOS


def fixture():
    row = dict(zip(POLICIES, (20, 10, 11, 8, 10)))
    return {"training": {
        str(seed): {"delay_by_scenario": {s: row.copy() for s in SCENARIOS}}
        for seed in (1, 2)
    }}


class StressReportTest(unittest.TestCase):
    def test_matched_gain_counts(self):
        data = fixture()
        data["training"]["2"]["delay_by_scenario"]["surge"]["ppo"] = 12
        rows = {row["policy"]: row for row in analyze(data)}
        self.assertEqual(rows["ppo"]["wins"], 7)
        self.assertEqual(rows["ppo"]["losses"], 1)
        self.assertEqual(rows["ppo"]["worst_case"], "2/surge")
        self.assertAlmostEqual(rows["ppo"]["mean_gain_s"], 1.5)
        self.assertAlmostEqual(rows["ppo"]["mean_gain_pct"], 15)
        self.assertEqual(rows["actuated"]["ties"], 8)

    def test_invalid_input(self):
        for corrupt in ("baseline", "nan", "scenario", "negative", "policy"):
            with self.subTest(corrupt=corrupt):
                data = fixture()
                run = data["training"]["2"]["delay_by_scenario"]
                if corrupt == "baseline":
                    run["surge"]["actuated"] = 9
                elif corrupt == "nan":
                    run["surge"]["ppo"] = float("nan")
                elif corrupt == "scenario":
                    del run["morning"]
                elif corrupt == "negative":
                    run["surge"]["tree"] = -1
                else:
                    del run["surge"]["fixed"]
                with self.assertRaises(ValueError):
                    analyze(data)

    def test_markdown_limits(self):
        report = markdown(analyze(fixture()))
        self.assertIn("not p-values", report)
        self.assertIn("| ppo | 8.000 | 2.000 | 20.00 | 8/0/0 |", report)

    def test_zero_baseline(self):
        data = fixture()
        for run in data["training"].values():
            for row in run["delay_by_scenario"].values():
                row["actuated"] = 0
        self.assertIsNone(analyze(data)[0]["mean_gain_pct"])


if __name__ == "__main__":
    unittest.main()
