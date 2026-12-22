"""Paired evaluation and artifact I/O."""

import json
from pathlib import Path

import numpy as np

from .environment import DURATION, SCENARIOS, STEP, Junction, demand
from .networks import Network, decide

ROOT = Path(__file__).resolve().parents[1]
POLICIES = ("dqn", "ppo", "fixed", "actuated", "tree")


def load(directory=ROOT / "artifacts"):
    nets = {}
    for kind in ("dqn", "ppo"):
        model = Network(np.random.default_rng(0), kind)
        with np.load(directory / f"{kind}.npz", allow_pickle=False) as data:
            model.params = dict(data)
        nets[kind] = model
    nets["tree"] = json.loads((directory / "tree.json").read_text())
    return nets


def rollout(policy, traffic, nets):
    env = Junction(traffic)
    for _ in range(len(traffic) // STEP):
        env.step(decide(policy, env, nets))
    return {
        "delay": env.wait / np.maximum(1, traffic.sum((0, 2))),
        "throughput": env.served,
        "peak": env.peak,
        "switches": env.switches,
        "queue": env.wait / len(traffic),
    }


def benchmark(nets, count=32):
    result = {}
    for i, scenario in enumerate(SCENARIOS):
        streams = [
            demand(np.random.default_rng(10000 + j), [i], [4200], DURATION)
            for j in range(count)
        ]
        traffic = np.concatenate(streams, axis=1)
        metrics = {name: rollout(name, traffic, nets) for name in POLICIES}
        result[scenario] = {}
        for policy, values in metrics.items():
            delta = metrics["fixed"]["delay"] - values["delay"]
            boot = np.random.default_rng(33).choice(delta, (5000, count)).mean(1)
            result[scenario][policy] = {
                **{k: v.mean() for k, v in values.items()},
                "interval": np.quantile(boot, [0.025, 0.975]).tolist(),
                "runs": {k: v.tolist() for k, v in values.items()},
            }
    return result


if __name__ == "__main__":
    print(json.dumps(benchmark(load())))
