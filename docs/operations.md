# Running and deploying Junction RL

[Overview](../README.md) · [Architecture](architecture.md) · [Research protocol](research.md)

## Run locally

Use Python 3.12. The repository includes trained weights, the distilled policy, benchmark traces and locally hosted fonts. Inference runs on CPU without external services or a frontend build.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn junction.api:app --host 127.0.0.1 --port 3000
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Open [the research overview](http://127.0.0.1:3000/), [the simulator](http://127.0.0.1:3000/#simulator) or [the API documentation](http://127.0.0.1:3000/docs).

1. The simulator opens paused at 02:00 of a 15-minute morning rush. Reset to see the empty junction. Choose 10× to play a full episode in about 90 seconds.
2. Pause and switch policies. The server reuses the same demand seed and recomputes the full trajectory, keeping the time cursor in place. Scroll to the decision panel to inspect probabilities, Q-values, tree branches or timing rules.
3. Change demand or select **New sample**. **Export CSV** downloads the full episode including seconds beyond the playback cursor.
4. **Models** shows validation curves from the saved experiment. **Results** compares controllers on held-out demand. Its CSV contains every policy, scenario and seed.

## Cloudflare Pages

The static build runs the same simulation and trained models in the visitor's browser. It needs no Python host, serverless functions, databases or external APIs. All files in the deployment are public, including the exported neural weights, tree and benchmark report. Train offline and rebuild to update published models.

With Python dependencies installed and Node.js 22 or newer available, run these commands from the project root.

```bash
python -m junction.build_static
node tests/static-benchmark.mjs
npx wrangler@4 pages dev dist --port 8788
```

The browser suite accepts a different test URL through `JUNCTION_URL`. For example, use `JUNCTION_URL=http://127.0.0.1:8788 python tests/browser.py` while the emulator is running. The benchmark check replays all 640 combinations of traffic pattern, test seed and controller. The Python suite also checks individual frames, legal actions, decision paths and network scores against the browser implementation.

For a new Cloudflare Pages **Direct Upload** project, upload a ZIP containing the contents of `dist/` with `index.html` at the root. Alternatively, sign in to your own Cloudflare account with Wrangler and create the project once. Replace YOUR_PROJECT_NAME with an available Pages project name.

```bash
npx wrangler@4 login
npx wrangler@4 pages project create YOUR_PROJECT_NAME --production-branch main
npx wrangler@4 pages deploy dist --project-name YOUR_PROJECT_NAME --branch main
```

For later deployments, rebuild and run just the deploy command. Verify the intended account and project before uploading. The Pages site provides the simulator, training report, benchmarks and exports. The optional Python API and training CLI remain available in the local project.

## Training and evaluation

The implementation uses NumPy with explicit backpropagation, Adam and gradient clipping. Two 64-unit hidden layers support each neural policy. The CLI runs the complete pipeline and writes the models and report to `artifacts/`. Restart the server after replacing those files.

```bash
# Reproduce the bundled experiment on Linux or macOS
OPENBLAS_NUM_THREADS=1 python -m junction.train --seed 42 --epochs 70

# Compare a different seed without replacing the bundled results
OPENBLAS_NUM_THREADS=1 python -m junction.train --seed 7 --epochs 70 --output experiments/seed7

# Run held-out evaluation again using the bundled models
python -m junction.experiment > benchmark.json
```

Single-threaded BLAS reduces overhead for these small matrices. On PowerShell set `$env:OPENBLAS_NUM_THREADS = "1"` before running Python. Floating-point behavior may vary across platforms.

## Verify

```bash
python -m pip install -r requirements-dev.txt
OPENBLAS_NUM_THREADS=1 python -m unittest discover -s tests -v

# Optional browser test with the server running on port 3000
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The included GitHub Actions workflow runs the Python suite, browser benchmark replay, JavaScript syntax checks and accelerated evaluator parity checks. Browser testing uses locally installed Chromium when available.
