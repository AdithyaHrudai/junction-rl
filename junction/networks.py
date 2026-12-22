"""Small NumPy MLPs with explicit backward passes, gradient clipping and Adam."""

import numpy as np

from .environment import FEATURES


class Network:
    def __init__(self, rng, kind):
        self.kind = kind
        self.params = {}
        for layer, (a, b) in enumerate([(FEATURES, 64), (64, 64), (64, 3)]):
            self.params[f"w{layer}"] = rng.normal(
                0, (1 if layer < 2 else 0.1) / np.sqrt(a), (a, b)
            )
            self.params[f"b{layer}"] = np.zeros(b)
        self.m, self.v, self.steps = {}, {}, 0

    def forward(self, x):
        p = self.params
        a = np.tanh(x @ p["w0"] + p["b0"])
        b = np.tanh(a @ p["w1"] + p["b1"])
        y = b @ p["w2"] + p["b2"]
        self.layers = x, a, b
        # Dueling Q = state value + centered advantage.
        if self.kind == "dqn":
            return y[:, :1] + y[:, 1:] - y[:, 1:].mean(1, keepdims=True)
        return y[:, 0], y[:, 1:]

    def update(self, delta, lr):
        if self.kind == "dqn":
            delta = np.column_stack(
                [delta.sum(1), delta - delta.mean(1, keepdims=True)]
            )
        grad = {}
        delta = delta / len(delta)
        for i in reversed(range(3)):
            x = self.layers[i]
            grad[f"w{i}"] = x.T @ delta
            grad[f"b{i}"] = delta.sum(0)
            if i:
                delta = (delta @ self.params[f"w{i}"].T) * (1 - x * x)
        norm = np.sqrt(sum((g * g).sum() for g in grad.values()))
        self.steps += 1
        for k, g in grad.items():
            g = g / max(1, norm / 0.7)
            self.m[k] = 0.9 * self.m.get(k, 0) + 0.1 * g
            self.v[k] = 0.999 * self.v.get(k, 0) + 0.001 * g * g
            self.params[k] -= (
                lr
                * (self.m[k] / (1 - 0.9**self.steps))
                / (np.sqrt(self.v[k] / (1 - 0.999**self.steps)) + 1e-8)
            )

    def copy_from(self, other):
        self.params = {k: v.copy() for k, v in other.params.items()}


def probabilities(logits, mask):
    x = np.where(mask, logits, -1e9)
    p = np.exp(x - x.max(1, keepdims=True))
    return p / p.sum(1, keepdims=True)


def scores(net, env):
    if net.kind == "dqn":
        return net.forward(env.observe())
    return probabilities(net.forward(env.observe())[1], env.mask())


def decide(policy, env, nets):
    if policy == "tree":
        from .distill import features, predict

        return predict(nets["tree"], features(env))
    if policy == "fixed":
        return (env.age >= 30).astype(int)
    if policy == "actuated":
        obs = env.observe()
        return ((obs[:, 10] > 0) & ((obs[:, 9] == 0) | (env.age >= 35))).astype(int)
    return np.where(env.mask(), scores(nets[policy], env), -np.inf).argmax(1)
