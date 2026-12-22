# Junction RL

Can an adaptive signal shorten queues at a four-way junction? Junction RL trains two neural controllers, distills one into a small decision tree, and tests all three against fixed-time and sensor-based signals. A local dashboard replays every decision against identical vehicle arrivals.

![Simulator showing traffic, signal state, policy controls, and a comparison with a fixed timer](docs/dashboard.png)

## Run locally

Use Python 3.12. The repository includes trained weights, the distilled policy, benchmark traces and the Inter font. Inference runs on CPU without external services or a frontend build.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn junction.api:app --host 127.0.0.1 --port 3000
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Open [the simulator](http://127.0.0.1:3000/) or [the API documentation](http://127.0.0.1:3000/docs).

1. The simulator opens paused at 02:00 of a 15-minute morning rush. Reset to see the empty junction. Choose 10× to play a full episode in about 90 seconds.
2. Pause and switch policies. The server reuses the same demand seed and recomputes the full trajectory, keeping the time cursor in place. Scroll to the decision panel to inspect probabilities, Q-values, tree branches or timing rules.
3. Change demand or select **New sample**. The small charts show up to the last 90 seconds. **Export CSV** downloads the full episode including seconds beyond the playback cursor.
4. **Training** shows validation curves from the saved experiment. **Benchmarks** compares controllers on held-out demand. Its CSV contains every policy, scenario and seed.

## Cloudflare Pages

The static build runs the same simulation and trained models in the visitor's browser. It needs no Python host, serverless functions, databases or external APIs. All files in the deployment are public, including the exported neural weights, tree and benchmark report. Train offline and rebuild to update published models.

With Python dependencies installed and Node.js 22 or newer available, run these commands from the project root.

```bash
python -m junction.build_static
node tests/static-benchmark.mjs
npx wrangler@4 pages dev dist --port 8788
```

The browser suite accepts a different test URL through `JUNCTION_URL`. For example, use `JUNCTION_URL=http://127.0.0.1:8788 python tests/browser.py` while the emulator is running. The benchmark check replays all 640 combinations of traffic pattern, test seed and controller. The Python suite also checks individual frames, legal actions, decision paths and network scores against the browser implementation.

For a new Cloudflare Pages **Direct Upload** project, upload a ZIP containing the contents of `dist/` with `index.html` at the root. Alternatively, sign in to your own Cloudflare account with Wrangler and create the project once.

```bash
npx wrangler@4 login
npx wrangler@4 pages project create junction-rl --production-branch main
npx wrangler@4 pages deploy dist --project-name junction-rl --branch main
```

For later deployments, rebuild and run just the deploy command. Verify the intended account and project before uploading. The Pages site provides the simulator, training report, benchmarks and exports. The optional Python API and training CLI remain available in the local project.

## Results

Mean delay in seconds per arrival over 32 matched 15-minute episodes per row at 4,200 vehicles/hour. Lower is better. Each row uses identical arrival streams for all five policies.

| Demand | Fixed-time | Actuated | Dueling Double DQN | PPO | Distilled tree |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | 17.02 | 12.59 | **12.21** | 12.24 | 12.51 |
| Morning rush | 34.54 | 11.48 | 11.48 | **11.21** | 11.28 |
| Evening rush | 36.42 | 11.57 | 11.36 | **11.29** | 11.37 |
| Shifting demand | 24.55 | 11.81 | 11.99 | 11.34 | **11.32** |

The conventional actuated controller closes most of the gap to PPO. In morning rush, PPO saves 23.33 seconds per arrival against fixed time and 0.27 seconds against actuated control. In balanced traffic, Double DQN has the lowest mean. Small differences in the table need additional runs to establish reliable rankings.

The [experiment report](artifacts/report.json) includes per-seed metrics and 95% percentile intervals for differences from fixed time. Each interval resamples paired differences 5,000 times. It captures uncertainty over simulated demand for one set of trained policies. Repeating training with different seeds is necessary to quantify training variability.

## Model and assumptions

* **State.** Four queues ordered relative to the active signal, exponentially smoothed arrival rates, elapsed green time, two maximum queue lengths and the difference in total queues. The neural networks receive twelve transformed features. They see no future arrivals.
* **Actions.** Hold or switch every five seconds. Hard masks enforce 10–55 seconds of green. A switch consumes three seconds of amber and two seconds of all-red. The environment enforces the same rules even if a controller requests an invalid action.
* **Reward.** Each second after service, add the total queue and 0.04 times the sum of squared approach queues. The five-second reward is the negative accumulated cost divided by 100. Squaring penalizes concentrated backlogs.
* **Traffic.** Seeded Poisson arrivals feed four FIFO point queues. Each green approach serves at most one vehicle per second. Morning and evening rush direct 73% of demand to opposite axes. Shifting demand varies the north–south share sinusoidally from 18% to 82%. Opposing flows split each axis between 40/60 and 60/40.
* **Metrics.** Average delay counts queued vehicle-seconds per arrival, including accrued delay for unfinished trips. Queue length is the number currently waiting. Throughput counts departures. Stop rate measures the percentage of arrivals that remain queued for at least one second. Queues can extend off-screen.
* **Limits.** The canvas interpolates traffic for illustration. Two drawn lanes share a single queue per approach. The model omits turning, pedestrians, spillback, driver behavior, neighboring signals and sensor error. Rates above the training range are stress tests. The model has no field calibration or authorization for real signal control.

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

| Component | Implementation |
| --- | --- |
| PPO | Shared actor–critic, generalized advantage estimation with λ = 0.95, clipped probability ratio with ε = 0.2, entropy coefficient 0.01, four passes per rollout |
| Dueling Double DQN | Separate value and centered advantage outputs, online action selection, frozen target evaluation, three-step returns, proportional prioritized replay, annealed importance weights and Huber gradients |
| Policy distillation | Four rounds of dataset aggregation. The first uses PPO states and subsequent rounds query PPO on states visited by the student. A depth-four CART tree matches 93.9% of eligible actions on independent validation trajectories. |
| Baselines | Fixed 30-second green or sensor control that yields to waiting cross traffic when the active queues clear or green reaches 35 seconds |
| Curriculum | 48 parallel simulations with randomized demand. The upper volume bound increases from about 3,200 to 5,200 vehicles/hour. Both agents train for 302,400 decisions with discount 0.96. |
| Selection | At each epoch including initialization, choose the lowest mean delay on 48 ten-minute validation streams generated with seed 8008. Tree fidelity uses seed 8009. The final benchmark uses seeds 10000–10031. |

### Project layout

- [Environment](junction/environment.py) implements traffic generation, observations, rewards and phase transitions.
- [Networks](junction/networks.py), [training](junction/train.py) and [distillation](junction/distill.py) implement the policies and learning algorithms.
- [Experiments](junction/experiment.py) load checkpoints and compute paired benchmarks.
- [FastAPI](junction/api.py) serves the [browser application](web/) and read-only endpoints. A request to `/api/episode?policy=ppo&scenario=morning&volume=4200&seed=41` returns 900 one-second frames and 180 decision records. Frame fields are phase index, light, phase timer, arrivals ×4, departures ×4, queues ×4, cumulative wait and cumulative departures. Directions follow N, S, E, W. Phase 0 is north–south. During clearance the index refers to the outgoing phase.
- [Tests](tests/) cover dynamics, masks, deterministic demand, training, serialization, APIs, full benchmark replay and browser interactions.

### Verify

```bash
python -m pip install -r requirements-dev.txt
OPENBLAS_NUM_THREADS=1 python -m unittest discover -s tests -v

# Optional browser test with the server running on port 3000
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The included GitHub Actions workflow runs the Python suite and JavaScript syntax checks. Browser testing uses locally installed Chromium when available.

## Further reading

[Proximal Policy Optimization](https://arxiv.org/abs/1707.06347) · [Generalized Advantage Estimation](https://arxiv.org/abs/1506.02438) · [Double DQN](https://arxiv.org/abs/1509.06461) · [Dueling architectures](https://arxiv.org/abs/1511.06581) · [Prioritized experience replay](https://arxiv.org/abs/1511.05952) · [Dataset aggregation](https://arxiv.org/abs/1011.0686)

The bundled Inter font is distributed under the [SIL Open Font License](web/Inter-LICENSE.txt).
