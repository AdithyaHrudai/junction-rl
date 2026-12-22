"""Distill the greedy PPO policy with dataset aggregation and a small CART tree."""

import numpy as np

from .environment import STEP, Junction, demand
from .networks import decide

LABELS = [
    "Green queue A",
    "Green queue B",
    "Red queue A",
    "Red queue B",
    "Green flow A",
    "Green flow B",
    "Red flow A",
    "Red flow B",
    "Green seconds",
    "Largest green queue",
    "Largest red queue",
    "Green minus red queue",
]


def features(env):
    x = env.observe()
    x[:, :4] = np.rint(np.expm1(x[:, :4] * 2))
    x[:, 8:] = np.rint(x[:, 8:] * [55, 12, 12, 12])
    return x


def fit(x, y, depth=4, minimum=30):
    """Greedy reduction in weighted Gini impurity, with a minimum leaf size."""
    leaf = {"action": int(y.mean() > 0.5), "samples": len(y)}
    if not depth or len(y) < 2 * minimum or y.min() == y.max():
        return leaf
    best = None
    left_size = np.arange(1, len(y))
    right_size = len(y) - left_size
    for j in range(x.shape[1]):
        order = x[:, j].argsort()
        vals = x[order, j]
        valid = (
            (vals[:-1] < vals[1:]) & (left_size >= minimum) & (right_size >= minimum)
        )
        if not valid.any():
            continue
        left = np.cumsum(y[order])[:-1]
        right = y.sum() - left
        score = np.where(valid, left**2 / left_size + right**2 / right_size, -np.inf)
        i = score.argmax()
        if best is None or score[i] > best[0]:
            best = (score[i], j, float((vals[i] + vals[i + 1]) / 2))
    if best is None:
        return leaf
    _, j, split = best
    low = x[:, j] <= split
    return {
        "feature": j,
        "threshold": split,
        "left": fit(x[low], y[low], depth - 1, minimum),
        "right": fit(x[~low], y[~low], depth - 1, minimum),
    }


def predict(tree, x):
    if "action" in tree:
        return np.full(len(x), tree["action"])
    low = x[:, tree["feature"]] <= tree["threshold"]
    out = np.zeros(len(x), int)
    for key, rows in [("left", low), ("right", ~low)]:
        if rows.any():
            out[rows] = predict(tree[key], x[rows])
    return out


def explain(tree, env):
    row = features(env)[0]
    rules = []
    while "action" not in tree:
        j, split = tree["feature"], tree["threshold"]
        left = row[j] <= split
        rules.append(f"{LABELS[j]} {('≤' if left else '>')} {split:.4g}")
        tree = tree["left" if left else "right"]
    return rules


def collect(teacher, student, traffic):
    env = Junction(traffic)
    observations, labels = [], []
    for _ in range(len(traffic) // STEP):
        expert = decide("ppo", env, {"ppo": teacher})
        x = features(env)
        free = env.mask().all(1)
        observations.append(x[free])
        labels.append(expert[free])
        env.step(expert if student is None else predict(student, x))
    return np.concatenate(observations), np.concatenate(labels)


def distill(teacher, seed):
    rng = np.random.default_rng(seed + 101)
    tree = None
    samples, labels = [], []
    for _ in range(4):
        traffic = demand(
            rng, rng.integers(4, size=48), rng.uniform(1500, 5200, 48), 450
        )
        x, y = collect(teacher, tree, traffic)
        samples.append(x)
        labels.append(y)
        tree = fit(np.concatenate(samples), np.concatenate(labels))
    validation = demand(
        np.random.default_rng(8009), np.arange(48) % 4, [4200] * 48, 600
    )
    x, y = collect(teacher, tree, validation)
    return tree, {
        "samples": sum(map(len, labels)),
        "fidelity": float((predict(tree, x) == y).mean()),
    }
