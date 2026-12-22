"""Time the complete, warmed-up tree evaluator against the NumPy reference."""

import argparse
import json
import platform
import statistics
import time
from pathlib import Path

import numba
import numpy as np

from junction.environment import DURATION, demand
from junction.experiment import load, rollout
from junction.parallel import cuda, evaluate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument("--batch", type=int, default=1024)
    parser.add_argument("--repeats", type=int, default=7)
    parser.add_argument("--threads", type=int, nargs="+", default=[1, 2])
    args = parser.parse_args()
    if min(args.repeats, args.batch, *args.threads) < 1:
        parser.error("Choose positive batch, repeat and thread counts")
    if args.backend == "cuda" and (
        numba.config.ENABLE_CUDASIM or not cuda.is_available()
    ):
        parser.error(
            "Timing requires physical CUDA hardware. Use test_parallel.py for simulation."
        )
    if args.backend == "cpu" and max(args.threads) > numba.config.NUMBA_NUM_THREADS:
        parser.error(
            "Choose fewer threads or raise NUMBA_NUM_THREADS within the CPU allocation"
        )
    nets = load()
    traffic = demand(
        np.random.default_rng(12345),
        np.arange(args.batch) % 4,
        [4200] * args.batch,
        DURATION,
    )
    info = Path("/proc/cpuinfo")
    cpu = (
        next(
            (
                line.split(":", 1)[1].strip()
                for line in info.read_text().splitlines()
                if line.startswith("model name")
            ),
            "unknown",
        )
        if info.exists()
        else platform.processor()
    )
    report = {
        "batch": args.batch,
        "seconds": DURATION,
        "seed": 12345,
        "volume": 4200,
        "cpu": cpu,
        "python": platform.python_version(),
        "numpy": np.__version__,
        "numba": numba.__version__,
        "results": {},
    }

    def reference():
        return rollout("tree", traffic, nets)

    expected = reference()

    def measure(label, fn):
        actual = fn()
        for k, values in expected.items():
            np.testing.assert_array_equal(actual[k], values, err_msg=k)
        samples = []
        for _ in range(args.repeats):
            start = time.perf_counter()
            fn()
            samples.append(time.perf_counter() - start)
        median = statistics.median(samples)
        report["results"][label] = {
            "seconds": samples,
            "median_seconds": median,
            "episodes_per_second": args.batch / median,
        }

    def accelerated():
        return evaluate(traffic, nets["tree"], args.backend)

    measure("numpy", reference)
    if args.backend == "cuda":
        report["gpu"] = str(cuda.get_current_device().name)
        measure("cuda", accelerated)
    else:
        for threads in args.threads:
            numba.set_num_threads(threads)
            measure(f"cpu_{threads}", accelerated)
        report["threading_layer"] = numba.threading_layer()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
