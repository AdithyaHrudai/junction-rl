"""Check parity of Cloudflare and Python replays with Node as the JS runtime."""

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

from junction.api import episode, figure
from junction.build_static import build
from junction.experiment import POLICIES


@unittest.skipUnless(
    shutil.which("node"), "Node.js is required for browser parity tests"
)
class StaticSite(unittest.TestCase):
    def test_cloudflare(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder)
            build(site)
            self.assertTrue((site / "index.html").is_file())
            curves = json.loads((site / "figure.json").read_text())
            self.assertEqual(curves, figure())
            for policy in ("ppo", "fixed"):
                self.assertEqual(len(curves[policy]), 181)
                self.assertEqual(curves[policy][0], [0, 0, 0])
                final = [
                    sum(episode(policy, "morning", 4200, seed)["frames"][-1][11:15])
                    for seed in range(10000, 10032)
                ]
                expected = [np.mean(final), *np.percentile(final, [10, 90])]
                np.testing.assert_allclose(curves[policy][-1], np.round(expected, 3))
            self.assertNotIn("/api/", (site / "transport.js").read_text())
            self.assertNotIn("/api/", (site / "app.js").read_text())
            (site / "package.json").write_text('{"type":"module"}')
            for scenario, volume, seed in [
                ("morning", 4200, 41),
                ("balanced", 1200, 0),
                ("evening", 6000, 99999),
                ("surge", 4300, 42),
            ]:
                with self.subTest(scenario=scenario):
                    output = subprocess.check_output(
                        [
                            "node",
                            "--input-type=module",
                            "-e",
                            """
                    import {simulate} from './simulate.js';
                    import fs from 'node:fs';
                    const models=JSON.parse(fs.readFileSync('models.json'));
                    const [scenario, volume, seed, ...policies]=process.argv.slice(1);
                    console.log(JSON.stringify(policies.map(k =>
                       simulate(models,k,scenario,+volume,+seed))));
                    """,
                            scenario,
                            str(volume),
                            str(seed),
                            *POLICIES,
                        ],
                        cwd=site,
                    )
                    for replay in json.loads(output):
                        reference = episode(replay["policy"], scenario, volume, seed)
                        for actual, expected in zip(
                            replay["decisions"], reference["decisions"], strict=True
                        ):
                            if actual["scores"] is not None:
                                np.testing.assert_allclose(
                                    actual.pop("scores"),
                                    expected["scores"],
                                    atol=1e-12,
                                    rtol=1e-12,
                                )
                                actual["scores"] = expected["scores"]
                            self.assertEqual(actual, expected)
                        self.assertEqual(replay, reference)
