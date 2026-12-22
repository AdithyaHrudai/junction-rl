"""Run both experiments on CPU. python -m junction.train"""

import argparse
import json
from collections import deque
from pathlib import Path

import numpy as np

from .distill import distill
from .environment import FEATURES, STEP, Junction, demand
from .experiment import ROOT, benchmark, rollout
from .networks import Network, probabilities

GAMMA, N_STEP, BATCH, WORKERS, HORIZON = 0.96, 3, 128, 48, 90


class Replay:
    """Proportional prioritized replay with importance-sampling correction."""

    def __init__(self, capacity=32768):
        self.pos = 0
        self.p = np.zeros(capacity)
        self.data = {}

    def add(self, **fields):
        idx = (self.pos + np.arange(len(fields["a"]))) % len(self.p)
        for k, v in fields.items():
            if k not in self.data:
                self.data[k] = np.empty((len(self.p), *v.shape[1:]), v.dtype)
            self.data[k][idx] = v
        self.p[idx] = max(1, self.p.max())
        self.pos += len(idx)

    def learn(self, net, target, rng, beta):
        cdf = self.p.cumsum()
        idx = np.searchsorted(cdf, rng.random(BATCH) * cdf[-1], side="right")
        weights = (self.p[idx].min() / self.p[idx]) ** beta
        d = {k: v[idx] for k, v in self.data.items()}
        row = np.arange(BATCH)
        # Online network selects actions, slow target network evaluates them.
        best = np.where(d["mask"], net.forward(d["next_x"]), -np.inf).argmax(1)
        y = d["r"] + d["discount"] * target.forward(d["next_x"])[row, best]
        q = net.forward(d["x"])
        error = q[row, d["a"]] - y
        self.p[idx] = (np.abs(error) + 0.01) ** 0.6
        grad = np.zeros_like(q)
        grad[row, d["a"]] = np.clip(error, -1, 1) * weights
        net.update(grad, 0.001)


def ppo_update(net, trajectory, rng):
    x, mask, act, reward, value, old = [np.array(v) for v in zip(*trajectory)]
    adv = np.zeros_like(value)
    gae = future = 0
    for t in reversed(range(len(value))):
        td = reward[t] + GAMMA * future - value[t]
        gae = td + GAMMA * 0.95 * gae
        adv[t], future = gae, value[t]
    returns = (adv + value).flatten()
    adv = ((adv - adv.mean()) / (adv.std() + 1e-8)).flatten()
    x, mask = x.reshape(-1, FEATURES), mask.reshape(-1, 2)
    act, old = act.flatten(), old.flatten()
    for _ in range(4):
        for idx in np.array_split(rng.permutation(len(x)), 18):
            v, logits = net.forward(x[idx])
            p = probabilities(logits, mask[idx])
            ratio = p[np.arange(len(idx)), act[idx]] / old[idx]
            a = adv[idx]
            clipped = ((ratio > 1.2) & (a > 0)) | ((ratio < 0.8) & (a < 0))
            grad = np.where(clipped, 0, -ratio * a)[:, None] * (np.eye(2)[act[idx]] - p)
            logp = np.log(p + 1e-12)
            grad += 0.01 * p * (logp - (p * logp).sum(1, keepdims=True))
            net.update(
                np.column_stack([0.1 * np.clip(v - returns[idx], -5, 5), grad]), 0.001
            )


def train(kind, epochs, seed):
    rng = np.random.default_rng(seed)
    net, best, target = [Network(rng, kind) for _ in range(3)]
    target.copy_from(net)
    replay, history = Replay(), []
    validation = demand(
        np.random.default_rng(8008),
        np.arange(48) % 4,
        np.tile([2700, 3900, 4800], 16),
        600,
    )
    minimum = np.inf
    for epoch in range(epochs + 1):
        if epoch:
            progress = epoch / epochs
            # Curriculum increases upper bound on demand over first half of training.
            volumes = rng.uniform(1500, 3200 + 2000 * min(1, 2 * progress), WORKERS)
            env = Junction(
                demand(rng, rng.integers(4, size=WORKERS), volumes, HORIZON * STEP)
            )
            trajectory = deque()
            for t in range(HORIZON):
                x, mask = env.observe(), env.mask()
                if kind == "ppo":
                    value, logits = net.forward(x)
                    p = probabilities(logits, mask)
                    act = (rng.random(WORKERS) < p[:, 1]).astype(int)
                    trajectory.append(
                        (x, mask, act, env.step(act), value, p[np.arange(WORKERS), act])
                    )
                else:
                    q = net.forward(x)
                    explore = rng.random((WORKERS, 1)) < max(0.04, 1 - 1.5 * progress)
                    act = np.where(
                        mask, np.where(explore, rng.random(q.shape), q), -np.inf
                    ).argmax(1)
                    trajectory.append((x, act, env.step(act)))
                    done = t == HORIZON - 1
                    while len(trajectory) >= N_STEP or (done and trajectory):
                        ret = sum(v[2] * GAMMA**j for j, v in enumerate(trajectory))
                        discount = np.full(
                            WORKERS, 0.0 if done else GAMMA ** len(trajectory)
                        )
                        obs, action, _ = trajectory.popleft()
                        replay.add(
                            x=obs,
                            a=action,
                            r=ret,
                            next_x=env.observe(),
                            mask=env.mask(),
                            discount=discount,
                        )
                    if replay.pos >= 1024:
                        replay.learn(net, target, rng, 0.4 + 0.6 * progress)
                        if net.steps % 180 == 0:
                            target.copy_from(net)
            if kind == "ppo":
                ppo_update(net, trajectory, rng)
        val = rollout(kind, validation, {kind: net})["delay"].mean()
        history.append({"steps": epoch * HORIZON * WORKERS, "delay": val})
        if val < minimum:
            best.copy_from(net)
            minimum, selected = val, epoch
        if epoch % 5 == 0:
            print(kind, epoch, round(val, 3), "best", round(minimum, 3), flush=True)
    return best, {"history": history, "selected": selected}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=70)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts")
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("epochs must be positive")
    args.output.mkdir(parents=True, exist_ok=True)
    nets, report = {}, {"seed": args.seed, "epochs": args.epochs}
    for kind in ("dqn", "ppo"):
        nets[kind], report[kind] = train(kind, args.epochs, args.seed)
        np.savez(args.output / f"{kind}.npz", **nets[kind].params)
    nets["tree"], report["tree"] = distill(nets["ppo"], args.seed)
    (args.output / "tree.json").write_text(json.dumps(nets["tree"], indent=2))
    report["benchmark"] = benchmark(nets)
    (args.output / "report.json").write_text(json.dumps(report, indent=2))
    for scenario, rows in report["benchmark"].items():
        print(scenario, {k: round(v["delay"], 2) for k, v in rows.items()})


if __name__ == "__main__":
    main()
