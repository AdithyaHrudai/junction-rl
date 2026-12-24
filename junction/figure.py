"""Reproduce the overview figure from the same test streams as the report."""

import numpy as np

from .environment import DURATION, SCENARIOS, STEP, Junction, demand
from .networks import decide


def queue_curves(nets):
    """Pointwise mean and 10th/90th percentiles at five-second decisions."""
    traffic = np.concatenate(
        [
            demand(
                np.random.default_rng(seed),
                [SCENARIOS.index("morning")],
                [4200],
                DURATION,
            )
            for seed in range(10000, 10032)
        ],
        axis=1,
    )
    curves = {}
    for name in ("fixed", "ppo"):
        env = Junction(traffic)
        series = [[0, 0, 0]]
        for _ in range(DURATION // STEP):
            env.step(decide(name, env, nets))
            queue = env.queue.sum(axis=1)
            series.append([queue.mean(), *np.percentile(queue, [10, 90])])
        curves[name] = np.round(series, 3).tolist()
    return curves
