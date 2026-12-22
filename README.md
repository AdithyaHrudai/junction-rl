# Junction RL

**Reinforcement learning for traffic signals, from policy training to parallel simulation**

[Live simulator](https://junction-rl.pages.dev/) · [PowerPoint](docs/Junction-RL.pptx) · [Architecture](docs/architecture.md) · [Research protocol](docs/research.md) · [CPU and CUDA benchmarks](docs/performance.md)

When should a traffic light give up a busy green phase to serve a growing cross street? Junction RL trains two neural controllers, compresses one into an interpretable decision tree, and replays each policy against the same vehicle arrivals.

**The baseline matters.** Over three training seeds and four simulated demand patterns, PPO reduced mean delay from 28.14 to 11.49 seconds per arrival against a fixed timer. A simple sensor-based controller already reached 11.86 seconds. PPO's additional gain over that stronger baseline was **3.2%**.

[![Junction RL dashboard showing the signal, vehicle queues, playback controls and a comparison with a fixed timer](docs/dashboard.png)](https://junction-rl.pages.dev/)

## Explore a decision

Open the [simulator](https://junction-rl.pages.dev/), pause the morning rush, and switch from PPO to the tree. The demand seed and playback time stay fixed. Compare the actor's probabilities with the tree's decision path, then try actuated control. The **Benchmarks** view exports the individual runs as CSV.

## How the system fits together

```mermaid
flowchart LR
    A["Seeded traffic"] --> B["Vectorized simulator"]
    B --> C["PPO and Double DQN"]
    C --> D["Selected weights"]
    D -->|Distill PPO| E["Decision tree"]
    E --> F["Paired evaluation"]
    D --> F
    B -->|Two baselines| F
    F --> G["Interactive dashboard"]
    E --> H["OpenMP and CUDA rollouts"]
```

| Area | Implementation | Evidence |
| --- | --- | --- |
| Reinforcement learning | NumPy backpropagation, PPO with generalized advantage estimation, Dueling Double DQN with three-step returns and prioritized replay | [Training loop](junction/train.py) · [Networks](junction/networks.py) |
| Interpretable ML | Dataset aggregation and depth-four CART distillation of the greedy PPO policy | [Student training](junction/distill.py) · [Learned rules](artifacts/tree.json) |
| Experimental design | Matched arrival streams, held-out evaluation, paired bootstrap intervals and training-seed variability | [Method](docs/research.md) · [Results](benchmarks/results/study.json) |
| Parallel computing | Fused trajectory evaluation, OpenMP workers, CUDA kernel and backend-specific memory layouts | [Kernel](junction/parallel.py) · [Measurements](docs/performance.md) |
| Deployment | FastAPI for local inference, JavaScript and Canvas for static browser execution on Cloudflare Pages | [Data contracts](docs/architecture.md) · [Build and deploy](docs/operations.md) |

## Results

Each controller faces 32 matched 15-minute episodes per pattern at 4,200 vehicles/hour. Values below are mean seconds of queued time per arrival for the **seed 42 checkpoints** in the demo. Lower is better.

| Demand | Fixed timer | Actuated | Dueling Double DQN | PPO | Distilled tree |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | 17.02 | 12.59 | **12.21** | 12.24 | 12.51 |
| Morning rush | 34.54 | 11.48 | 11.48 | **11.21** | 11.28 |
| Evening rush | 36.42 | 11.57 | 11.36 | **11.29** | 11.37 |
| Shifting demand | 24.55 | 11.81 | 11.99 | 11.34 | **11.32** |

- **Uncertainty.** PPO saved 0.27 seconds per arrival against actuated control in the morning. The paired 95% bootstrap interval was 0.09 to 0.46 seconds for this checkpoint.
- **Distillation.** The tree agreed with PPO on 93.9% of eligible validation decisions. Across all three training seeds, its average delay was 0.10 seconds higher than PPO's.
- **CPU throughput.** The two-thread OpenMP evaluator processed 31,362 tree-controlled episodes per second, 6.90× the NumPy reference on the measured host. The second thread alone provided 1.15×. [Raw timing samples](benchmarks/results/cpu.json)
- **CUDA status.** The kernel compiled offline for NVIDIA `sm_80` and matched the reference in CUDA simulation. Physical GPU performance is unmeasured.

These are synthetic, single-junction results. The model omits turning vehicles, pedestrians, sensor errors and spillback. It has no field calibration and is unsuitable for operating a real signal.

## Run locally

Use Python 3.12. The repository includes trained weights, reports and frontend assets.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn junction.api:app --host 127.0.0.1 --port 3000
```

Open the [dashboard](http://127.0.0.1:3000/) or [API docs](http://127.0.0.1:3000/docs). To train a new pair of agents and distill the PPO teacher, write to a separate directory.

```bash
OPENBLAS_NUM_THREADS=1 python -m junction.train --epochs 70 --seed 42 --output experiments/seed42
```

## Verify the results

Use Node.js 22 for browser replay parity. Install the optional Numba dependencies for the parallel tests. CUDA simulation runs on the CPU.

```bash
python -m pip install -r requirements-dev.txt -r requirements-hpc.txt
OPENBLAS_NUM_THREADS=1 NUMBA_ENABLE_CUDASIM=1 python -m unittest discover -s tests -v
python -m junction.build_static
node tests/static-benchmark.mjs
python -m benchmarks.study artifacts/report.json benchmarks/results/seed7.json benchmarks/results/seed99.json
```

The [CI workflow](.github/workflows/test.yml) checks simulator dynamics, API behavior, model training, browser parity across 640 evaluations and CPU/CUDA simulator parity. See [performance experiments](docs/performance.md) for hardware execution and [operations](docs/operations.md) for a browser smoke test.

## Repository map

```text
junction/       Python simulator, training, distillation, evaluation and API
artifacts/      Seed 42 weights, tree and per-episode benchmark report
benchmarks/     Timing harness, offline CUDA build, study scripts and raw results
web/            Canvas rendering, playback, metrics and exports
cloudflare/     Browser inference, seeded demand and static transport
tests/          Dynamics, learning, API, browser and parallel parity checks
docs/           Architecture, research methods, performance, operations and slides
```

The bundled Inter font is distributed under the [SIL Open Font License](web/Inter-LICENSE.txt).

## Stress comparison report (feature branch)

Generate a descriptive comparison against actuated control directly from the saved three-seed study, without retraining:

```bash
python -m benchmarks.stress_report benchmarks/results/study.json
python -m benchmarks.stress_report benchmarks/results/study.json --format json
python -m unittest discover -s tests -p test_stress_report.py -v
```

The CLI validates complete scenario coverage, finite nonnegative delays, and matched deterministic baselines. It reports gains, wins/ties/losses and worst seed/scenario per policy. In the provided study, PPO and the distilled tree beat the actuated baseline in all 12 seed/scenario summaries; DQN wins five and loses seven. The summaries reuse arrival streams and are not independent significance tests; no simulation or field claim is added by this tool.

This feature and its regression tests were developed with AI assistance. It is isolated on a feature branch for review; no changes to the released simulator or its existing evaluation were made.
