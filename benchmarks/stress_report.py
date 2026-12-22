"""Produce a descriptive stress-comparison report from Junction RL study JSON.

No additional simulation, retraining or statistical significance claims are made.
AI-assisted addition to Junction RL; generated code and tests reviewed by the assistant.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from pathlib import Path

BASELINE = "actuated"
POLICIES = ("fixed", "actuated", "dqn", "ppo", "tree")
SCENARIOS = ("balanced", "morning", "evening", "surge")


def delays(study: dict) -> dict[str, dict[str, dict[str, float]]]:
    """Validate complete, finite, nonnegative, matched case summaries."""
    training = study["training"]
    if not isinstance(training, dict) or len(training) < 2:
        raise ValueError("expected at least two distinct training seeds")
    result = {}
    for seed, run in sorted(training.items()):
        entries = run["delay_by_scenario"]
        if set(entries) != set(SCENARIOS):
            raise ValueError(f"{seed}: unexpected scenario coverage")
        result[seed] = {}
        for scenario in SCENARIOS:
            row = entries[scenario]
            if set(row) != set(POLICIES):
                raise ValueError(f"{seed}/{scenario}: inconsistent policies")
            for policy, value in row.items():
                if (isinstance(value, bool) or not isinstance(value, (float, int))
                        or not math.isfinite(value) or value < 0):
                    raise ValueError(f"{seed}/{scenario}/{policy}: invalid delay")
            result[seed][scenario] = row
    # These two deterministic baselines must be equal between training runs.
    for scenario in SCENARIOS:
        for policy in ("fixed", BASELINE):
            values = [v[scenario][policy] for v in result.values()]
            if max(values) - min(values) > 1e-9:
                raise ValueError(f"{scenario}: unmatched {policy} baseline")
    return result


def analyze(study: dict) -> list[dict]:
    cases = delays(study)
    out = []
    for policy in POLICIES:
        rows = [(seed, scenario, case[policy], case[BASELINE])
                for seed, scenarios in cases.items()
                for scenario, case in scenarios.items()]
        differences = [base - value for _, _, value, base in rows]
        mean_delay = statistics.mean(value for _, _, value, _ in rows)
        mean_base = statistics.mean(base for _, _, _, base in rows)
        worst = min(range(len(rows)), key=differences.__getitem__)
        seed, scenario, _, _ = rows[worst]
        out.append({
            "policy": policy,
            "cases": len(rows),
            "mean_delay": mean_delay,
            "mean_gain_s": statistics.mean(differences),
            "mean_gain_pct": 100 * (mean_base - mean_delay) / mean_base if mean_base else None,
            "wins": sum(d > 1e-9 for d in differences),
            "ties": sum(abs(d) <= 1e-9 for d in differences),
            "losses": sum(d < -1e-9 for d in differences),
            "worst_gain_s": differences[worst],
            "worst_case": f"{seed}/{scenario}",
        })
    return out


def markdown(results: list[dict]) -> str:
    lines = [
        "# Junction RL: matched stress comparison",
        "",
        "Positive gain means less queued delay than the actuated baseline; negative means worse.",
        "",
        "| Policy | Mean delay (s) | Gain (s) | Gain (%) | Wins / ties / losses | Worst gain (s) | Seed/scenario |",
        "| --- | ---: | ---: | ---: | --- | ---: | --- |",
    ]
    for row in results:
        gain = "n/a" if row["mean_gain_pct"] is None else f'{row["mean_gain_pct"]:.2f}'
        lines.append(
            f'| {row["policy"]} | {row["mean_delay"]:.3f} | {row["mean_gain_s"]:.3f} | {gain}'
            f' | {row["wins"]}/{row["ties"]}/{row["losses"]} | {row["worst_gain_s"]:.3f} | {row["worst_case"]} |'
        )
    lines.extend(["", f'{results[0]["cases"]} training-seed/scenario summaries per policy.',
                  "Repeated arrival streams are not independent observations. Counts are descriptive,",
                  "not p-values. Synthetic single-junction simulations are not field-calibrated."])
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", help="Path to study JSON, or - to read stdin")
    parser.add_argument("--format", choices=("markdown", "json"), default="markdown")
    args = parser.parse_args(argv)
    try:
        data = json.loads(sys.stdin.read() if args.study == "-" else Path(args.study).read_text())
        result = analyze(data)
    except (OSError, KeyError, TypeError, ValueError) as exc:
        parser.error(f"invalid study: {exc}")
    print(json.dumps(result, indent=2, allow_nan=False) if args.format == "json" else markdown(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
