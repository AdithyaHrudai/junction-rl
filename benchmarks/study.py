"""Summarize training variability while holding the evaluation streams fixed."""

import argparse
import json
from pathlib import Path

import numpy as np

from junction.environment import SCENARIOS
from junction.experiment import POLICIES


def summarize(paths):
    rows = []
    runs = {}
    for path in paths:
        report = json.loads(path.read_text())
        if report["epochs"] != 70 or report["seed"] in runs:
            raise ValueError("Use distinct training seeds and 70 epochs per run")
        delay = np.array(
            [
                [report["benchmark"][s][p]["runs"]["delay"] for p in POLICIES]
                for s in SCENARIOS
            ]
        )
        if delay.shape != (4, 5, 32) or not np.isfinite(delay).all():
            raise ValueError(
                "Expected 32 finite delay observations per policy and scenario"
            )
        if rows:
            for name in ("fixed", "actuated"):
                np.testing.assert_array_equal(
                    delay[:, POLICIES.index(name)], rows[0][:, POLICIES.index(name)]
                )
        runs[report["seed"]] = {
            "best_epoch": {p: report[p]["selected"] for p in ("dqn", "ppo")},
            "tree_fidelity": report["tree"]["fidelity"],
            "delay_by_scenario": {
                s: dict(zip(POLICIES, means))
                for s, means in zip(SCENARIOS, delay.mean(axis=2))
            },
        }
        rows.append(delay)

    if 42 not in runs:
        raise ValueError("Include the canonical seed 42 report")
    data = np.stack(rows)
    overall = data.mean(axis=(1, 3))
    summary = {
        p: {"mean": values.mean(), "training_seed_sd": values.std(ddof=1)}
        for p, values in zip(POLICIES, overall.T)
    }
    # Pair on traffic seed, condition on the bundled policy, resample whole episodes.
    morning = data[list(runs).index(42), SCENARIOS.index("morning")]
    delta = morning[POLICIES.index("actuated")] - morning[POLICIES.index("ppo")]
    boot = np.random.default_rng(33).choice(delta, (5000, len(delta))).mean(axis=1)
    return {
        "training": runs,
        "equal_weight_delay_seconds": summary,
        "seed42_morning_actuated_minus_ppo": {
            "mean": delta.mean(),
            "ci95": np.quantile(boot, [0.025, 0.975]).tolist(),
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", nargs="+", type=Path)
    args = parser.parse_args()
    if len(args.reports) < 2:
        parser.error("Include the seed 42 report and at least one other seed")
    print(json.dumps(summarize(args.reports), indent=2))
