import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
import numpy as np

from junction.api import app
from junction.distill import distill
from junction.environment import DURATION, MAX_GREEN, MIN_GREEN, STEP, Junction, demand
from junction.experiment import POLICIES, ROOT, benchmark, load
from junction.networks import probabilities
from junction.train import train


class Dynamics(unittest.TestCase):
    def test_clearance_and_minimum(self):
        env = Junction(np.ones((20, 1, 4), dtype=int))
        rows = []
        for _ in range(4):
            env.step([1], rows)
        self.assertEqual(
            [f[1] for f in rows],
            ["green"] * 10 + ["amber"] * 3 + ["red"] * 2 + ["green"] * 5,
        )
        np.testing.assert_array_equal(env.queue, [[10, 10, 15, 15]])
        self.assertTrue(all(sum(row[7:11]) == 0 for row in rows[10:15]))
        with self.assertRaises(ValueError):
            env.step([0])

    def test_maximum(self):
        env = Junction(np.zeros((MAX_GREEN + STEP, 1, 4), dtype=int))
        for _ in range(MAX_GREEN // STEP):
            env.step([0])
        self.assertEqual(env.mask().tolist(), [[False, True]])
        env.step([0])
        self.assertEqual(env.phase[0], 1)
        self.assertEqual(env.age[0], 0)

    def test_seed(self):
        def traffic(seed):
            return demand(np.random.default_rng(seed), np.arange(4), [4200] * 4, 50)

        np.testing.assert_array_equal(traffic(1), traffic(1))
        self.assertFalse(np.array_equal(traffic(1), traffic(2)))

    def test_probability_mask(self):
        p = probabilities(
            np.array([[300, -200], [0, 0], [1, 200]]),
            [[False, True], [True, True], [True, False]],
        )
        np.testing.assert_allclose(p, [[0, 1], [0.5, 0.5], [1, 0]])


class Learning(unittest.TestCase):
    def test_smoke_train(self):
        with TemporaryDirectory() as path:
            out = Path(path)
            for kind in ("ppo", "dqn"):
                model, result = train(kind, 2, 42)
                self.assertTrue(
                    np.isfinite([r["delay"] for r in result["history"]]).all()
                )
                self.assertEqual(
                    result["selected"],
                    np.argmin([r["delay"] for r in result["history"]]),
                )
                np.savez(out / f"{kind}.npz", **model.params)
                if kind == "ppo":
                    tree, _ = distill(model, 42)
                    (out / "tree.json").write_text(json.dumps(tree))
            self.assertEqual(set(load(out)), {"dqn", "ppo", "tree"})

    def test_replay_published_benchmarks(self):
        original = json.loads((ROOT / "artifacts" / "report.json").read_text())
        results = benchmark(load())
        for scenario, rows in results.items():
            for policy, stats in rows.items():
                stored = original["benchmark"][scenario][policy]
                for metric, series in stats["runs"].items():
                    np.testing.assert_allclose(series, stored["runs"][metric])
                    self.assertAlmostEqual(stats[metric], stored[metric])
                np.testing.assert_allclose(stats["interval"], stored["interval"])


class API(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://app"
        )

    async def asyncTearDown(self):
        await self.client.aclose()

    async def test_validation(self):
        for query in ["volume=20000", "seed=-1", "scenario=bad", "policy=unknown"]:
            r = await self.client.get("/api/episode?" + query)
            self.assertEqual(r.status_code, 422)
        for path in ["/", "/api/report", "/app.js", "/city.js"]:
            self.assertEqual((await self.client.get(path)).status_code, 200)

    async def test_all_controllers(self):
        reference = None
        for policy in POLICIES:
            r = await self.client.get(
                "/api/episode", params={"policy": policy, "seed": 3}
            )
            self.assertEqual(r.status_code, 200)
            data = r.json()
            frames = data["frames"]
            self.assertEqual(len(frames), DURATION)
            self.assertEqual(len(data["decisions"]), DURATION // STEP)
            if policy == "tree":
                self.assertTrue(any(d["rules"] for d in data["decisions"]))
            arrivals = [r[3:7] for r in frames]
            if reference is None:
                reference = arrivals
            self.assertEqual(arrivals, reference)
            n = wait = age = 0
            for row in frames:
                n += sum(row[3:7])
                wait += sum(row[11:15])
                self.assertEqual(row[15], wait)
                self.assertEqual(n, row[16] + sum(row[11:15]))
                if row[1] == "green":
                    age += 1
                    self.assertLessEqual(age, MAX_GREEN)
                    self.assertEqual(sum(row[7:9] if row[0] else row[9:11]), 0)
                else:
                    if age:
                        self.assertGreaterEqual(age, MIN_GREEN)
                        age = 0
                    self.assertEqual(sum(row[7:11]), 0)
