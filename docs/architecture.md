# Architecture and data contracts

[Overview](../README.md) · [Experiment design](research.md) · [Parallel evaluation](performance.md)

The simulator is the source of truth for phase timing, arrivals, and service. Training, interactive playback, and high-throughput evaluation share the same control problem. Each has a different output contract.

```mermaid
flowchart TB
  subgraph Offline
    A["Poisson demand generator"] --> B["NumPy simulator"]
    B --> C["PPO actor and critic"]
    B --> D["Dueling Double DQN"]
    C --> E["Validation and checkpoint selection"]
    D --> E
    E -->|PPO teacher| F["Dataset aggregation and CART"]
    E --> G["NPZ weights"]
    F --> H["JSON tree"]
    B -->|Held-out streams| I["Five-policy comparison"]
    G --> I
    H --> I
    I --> J["Metrics and bootstrap intervals"]
  end
  subgraph Inference
    G --> K["FastAPI"]
    H --> K
    J --> K
    G --> L["Static export"]
    H --> L
    J --> L
    L --> M["Browser simulation on Cloudflare Pages"]
    M --> N["Playback, explanations and CSV"]
    K --> N
  end
  H --> O["OpenMP or CUDA batch evaluation"]
  O --> P["Check against NumPy metrics"]
  I --> P
```

## A single decision

1. Sample one array of arrivals for the entire episode. This keeps future demand independent of control choices. Only the simulator reads future rows.
2. Rotate the observation so the active approaches appear first. Normalize features for the networks or recover physical units for the tree.
3. Mask invalid actions. The environment independently enforces the minimum and maximum green times. Every policy sees the same constraints.
4. Advance five one-second ticks. Each tick adds arrivals, updates the flow estimate, serves the green queues, and measures the remaining backlog. A switch suspends all service for five seconds.
5. Record one step of training experience, five replay frames, or four cumulative counters, depending on the caller.

For example, at 30 seconds of green with both active queues empty and a car waiting across the junction, the actuated controller yields. The car waits through three seconds of amber and two of all-red before the new green can serve it. A policy that switches frequently pays this cost on every change.

## Boundaries and schemas

| Boundary | Representation | Invariant |
| --- | --- | --- |
| Demand → simulation | Integer array `[seconds, batch, 4]` | Physical order N, S, E, W. One row per simulated second. |
| Simulation → network | Float64 array `[batch, 12]` and two legal-action flags | Phase-relative features. At least one action is legal. |
| Network → control | One value and two actor logits, or a value and two advantages | Evaluation picks the highest-scoring legal action. |
| Distillation → inference | Nested JSON nodes with feature, threshold and two children, or a binary leaf | Equality follows the left branch. The tree uses physical units. |
| Evaluation → reports | Per-policy metric vectors indexed by traffic seed | Compare the same episode index across policies. |
| Static export → browser | `models.json`, `report.json` and a fixed set of assets | Weights are public. Training and write operations stay offline. |

### Serving paths

The [local service](../junction/api.py) loads weights at startup with pickle disabled. It validates inputs and caches up to 16 complete episode responses per process. Restart it after replacing the model files.

- `GET /figure.json` returns the [overview curves](../junction/figure.py) at five-second intervals. Each observation contains the mean, 10th percentile and 90th percentile of the total queue across the 32 morning test streams. The static build computes the same file offline.
- `GET /api/report` returns the frozen training and benchmark report.
- `GET /api/episode?policy=ppo&scenario=morning&volume=4200&seed=41` returns 900 one-second frames and 180 decisions. Allowed volumes are 1,200 to 6,000 vehicles/hour and seeds are 0 to 99,999.
- Each frame contains the outgoing or active phase, light, timer, four arrivals, four departures, four queues, cumulative wait and cumulative departures. Phase 0 means north–south.
- The [static build](../junction/build_static.py) substitutes a [browser transport](../cloudflare/transport.js) that runs JavaScript inference and simulation locally. The UI can replay an episode without sending vehicle data to a server. The public Pages deployment has no Python endpoints.

### Where to change the system

| Change | Code to review | Verification |
| --- | --- | --- |
| New traffic pattern | [environment.py](../junction/environment.py), [random.js](../cloudflare/random.js), [simulate.js](../cloudflare/simulate.js), API inputs and UI | Compare seeded counts, then full frames. Recompute benchmark assumptions. |
| New feature or action | [networks.py](../junction/networks.py), [distill.py](../junction/distill.py), [parallel.py](../junction/parallel.py) and both simulators | Retrain policies and check masks, thresholds and trajectory parity. |
| New optimizer or target | [train.py](../junction/train.py) | Preserve the validation and held-out splits. Run the seed study again. |
| New display or export | [web](../web/) and [build_static.py](../junction/build_static.py) | Check browser interactions and both transports. |
| New evaluator | [experiment.py](../junction/experiment.py), [benchmarks](../benchmarks/) | Compare per-episode metrics before timing. |

## Failure modes

Changing a phase rule in just one runtime can make an appealing replay scientifically invalid. Python tests compare browser scores, decisions and frames. The Node suite replays all 640 scenario, seed and policy combinations. The accelerated path separately checks final metrics against the reference. That last check alone cannot establish identical intermediate decisions.
