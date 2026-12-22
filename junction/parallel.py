"""Batched evaluation of distilled policies. Optional Numba dependencies only."""

import numpy as np
from numba import cuda, float64, njit, prange
from numba.extending import register_jitable

from .environment import FEATURES, MAX_GREEN, MIN_GREEN, STEP

BLOCK_SIZE = 128


def pack_tree(root):
    """Each row stores the feature, threshold, left and right child or leaf action."""
    rows = []

    def visit(node):
        i = len(rows)
        rows.append(None)
        if "action" in node:
            rows[i] = (-1, node["action"], 0, 0)
        else:
            feature = node["feature"]
            if not isinstance(feature, int) or not 0 <= feature < FEATURES:
                raise ValueError("Invalid tree feature")
            rows[i] = (
                feature,
                node["threshold"],
                visit(node["left"]),
                visit(node["right"]),
            )
        return i

    visit(root)
    return np.array(rows, dtype=np.float64)


@register_jitable
def _trajectory(i, arrivals, nodes, state, x, out):
    # Physical order N, S, E, W. First four slots are queues, next four are EMAs.
    for d in range(8):
        state[d] = 0.0
    green = age = total = served = peak = switches = 0
    for t in range(0, arrivals.shape[0], STEP):
        change = age >= MAX_GREEN
        if MIN_GREEN <= age < MAX_GREEN:
            for d in range(4):
                k = (green + d) % 4
                x[d] = state[k]
                x[d + 4] = state[k + 4]
            x[8] = age
            x[9] = max(x[0], x[1])
            x[10] = max(x[2], x[3])
            x[11] = x[0] + x[1] - x[2] - x[3]
            node = 0
            while nodes[node, 0] >= 0:
                feature = int(nodes[node, 0])
                edge = 2 if x[feature] <= nodes[node, 1] else 3
                node = int(nodes[node, edge])
            change = nodes[node, 1] == 1

        for s in range(t, t + STEP):
            size = 0
            for d in range(4):
                count = arrivals[s, d, i]
                state[d + 4] += 0.05 * (count - state[d + 4])
                state[d] += count
                if not change and green <= d < green + 2 and state[d] > 0:
                    state[d] -= 1
                    served += 1
                size += int(state[d])
            total += size
            peak = max(peak, size)
        if change:
            switches += 1
            green = 2 - green
            age = 0
        else:
            age += STEP
    out[0, i] = total
    out[1, i] = served
    out[2, i] = peak
    out[3, i] = switches


@njit(parallel=True)
def _cpu(arrivals, nodes, out):
    for i in prange(arrivals.shape[2]):
        state = np.empty(8, np.float64)
        x = np.empty(FEATURES, np.float64)
        _trajectory(i, arrivals, nodes, state, x, out)


@cuda.jit
def _gpu(arrivals, nodes, out):
    i = cuda.grid(1)
    if i < arrivals.shape[2]:
        state = cuda.local.array(8, float64)
        x = cuda.local.array(FEATURES, float64)
        _trajectory(i, arrivals, nodes, state, x, out)


def evaluate(traffic, tree, backend="cpu"):
    """Evaluate [second, episode, direction] integer counts, returning host metrics."""
    if (
        traffic.ndim != 3
        or traffic.shape[2] != 4
        or not traffic.size
        or len(traffic) % STEP
        or traffic.dtype.kind not in "iu"
        or traffic.min() < 0
        or traffic.max() > 32767
    ):
        raise ValueError("Expected nonnegative int16-range counts and complete steps")
    n = traffic.shape[1]
    nodes = pack_tree(tree)
    out = np.empty((4, n), np.int64)
    if backend == "cpu":
        # Store successive seconds of each episode together for the owning worker.
        data = np.ascontiguousarray(traffic.transpose(1, 0, 2), np.int16)
        _cpu(data.transpose(1, 2, 0), nodes, out)
    elif backend == "cuda":
        if not cuda.is_available():
            raise RuntimeError(
                "CUDA unavailable. Use --backend cpu or enable CUDASIM for tests."
            )
        # Adjacent GPU threads read adjacent episodes at the same second.
        data = np.ascontiguousarray(traffic.transpose(0, 2, 1), np.int16)
        device_out = cuda.device_array_like(out)
        blocks = (n + BLOCK_SIZE - 1) // BLOCK_SIZE
        _gpu[blocks, BLOCK_SIZE](
            cuda.to_device(data), cuda.to_device(nodes), device_out
        )
        cuda.synchronize()
        device_out.copy_to_host(out)
    else:
        raise ValueError(f"Unknown backend {backend}")
    wait, served, peak, switches = out
    return {
        "delay": wait / np.maximum(1, traffic.sum((0, 2))),
        "throughput": served,
        "peak": peak,
        "switches": switches,
        "queue": wait / len(traffic),
    }
