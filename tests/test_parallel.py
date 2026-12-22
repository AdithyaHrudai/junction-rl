"""Install requirements-hpc.txt to enable. Set NUMBA_ENABLE_CUDASIM=1 before import for CPU-only CI."""

import importlib.util
import unittest

import numpy as np

from junction.environment import demand
from junction.experiment import load, rollout

HAS_NUMBA = importlib.util.find_spec("numba") is not None
if HAS_NUMBA:
    from junction.parallel import cuda, evaluate


@unittest.skipUnless(HAS_NUMBA, "requires optional Numba dependencies")
class ParallelTests(unittest.TestCase):
    def compare(self, backend):
        nets = load()
        for n, seconds in [(5, 900), (129, 80)]:
            traffic = demand(
                np.random.default_rng(22), np.arange(n) % 4, [4200] * n, seconds
            )
            traffic[:, 0] = 0
            expected = rollout("tree", traffic, nets)
            result = evaluate(traffic, nets["tree"], backend)
            for metric, values in expected.items():
                np.testing.assert_array_equal(result[metric], values, err_msg=metric)

    def test_cpu(self):
        self.compare("cpu")

    def test_cuda(self):
        if not cuda.is_available():
            self.skipTest("requires GPU or NUMBA_ENABLE_CUDASIM=1")
        self.compare("cuda")

    def test_invalid_input(self):
        for shape, count in [((4, 1, 4), 1), ((5, 2, 4), -1), ((5, 2, 4), 32768)]:
            with self.assertRaises(ValueError):
                evaluate(np.full(shape, count), load()["tree"])
