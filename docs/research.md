# Research protocol and results

[Overview](../README.md) · [Seed 42 report](../artifacts/report.json) · [Seed 7](../benchmarks/results/seed7.json) · [Seed 99](../benchmarks/results/seed99.json) · [Combined results](../benchmarks/results/study.json)

**Question.** Does a learned signal reduce mean queued time relative to an actuated controller that already detects empty lanes? A second question is whether a depth-four tree can retain the performance of the learned teacher.

## Evidence across training runs

Each run uses the same 128 held-out arrival streams. Average the 32 delays in each demand pattern, give each pattern equal weight, then compute the mean and sample standard deviation across training seeds 42, 7 and 99. The deterministic baselines are unchanged across training runs.

| Policy | Mean delay (s/arrival) | SD across training seeds (s) |
| --- | ---: | ---: |
| Fixed-time | 28.135 | — |
| Actuated | 11.863 | — |
| Dueling Double DQN | 11.982 | 0.339 |
| PPO | **11.486** | 0.031 |
| Distilled tree | 11.587 | 0.038 |

PPO saved 0.377 seconds per arrival relative to actuated control, about 3.2%. The tree added 0.101 seconds relative to PPO. DQN performed worse on average than the actuated heuristic. Its mean under shifting demand ranged from 11.92 to 13.24 seconds across the three runs. Three seeds give a first look at sensitivity to training randomness. They are too few for precise estimates of the training distribution.

## Reproduce the comparison

Run from the repository root with the Python requirements installed. The first command summarizes the saved reports without retraining.

```bash
python -m benchmarks.study artifacts/report.json benchmarks/results/seed7.json benchmarks/results/seed99.json

export OPENBLAS_NUM_THREADS=1
for seed in 42 7 99; do
  python -m junction.train --seed "$seed" --epochs 70 --output "experiments/seed$seed"
done
python -m benchmarks.study experiments/seed42/report.json experiments/seed7/report.json experiments/seed99/report.json
```

The summary script checks for unique training seeds, equal budgets, correct episode counts and identical baseline delay vectors. The bundled weights, browser demo, and slides use seed 42. The supplemental runs were evaluated without changing that selection.

## Seed 42 results by demand pattern


Mean delay in seconds per arrival over 32 matched 15-minute episodes per row at 4,200 vehicles/hour. Lower is better. Each row uses identical arrival streams for all five policies.

| Demand | Fixed-time | Actuated | Dueling Double DQN | PPO | Distilled tree |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | 17.02 | 12.59 | **12.21** | 12.24 | 12.51 |
| Morning rush | 34.54 | 11.48 | 11.48 | **11.21** | 11.28 |
| Evening rush | 36.42 | 11.57 | 11.36 | **11.29** | 11.37 |
| Shifting demand | 24.55 | 11.81 | 11.99 | 11.34 | **11.32** |

The conventional actuated controller closes most of the gap to PPO. In morning rush, PPO saves 23.33 seconds per arrival against fixed time and 0.27 seconds against actuated control. In balanced traffic, Double DQN has the lowest mean. Small differences in the table need additional runs to establish reliable rankings.

The [experiment report](../artifacts/report.json) includes per-seed metrics and 95% percentile intervals for differences from fixed time. Each interval resamples paired differences 5,000 times. It captures uncertainty over simulated demand for one set of trained policies. The separate three-seed comparison above measures training variability descriptively.

For the morning comparison against actuated control, pair the delays by arrival stream and subtract PPO from actuated. Resample these 32 differences with replacement 5,000 times using seed 33. The 2.5th and 97.5th percentiles of the bootstrap means give **0.088 to 0.457 seconds saved per arrival**. This interval is conditional on one trained model and one scenario. No correction for multiple comparisons was applied.

## Model and assumptions

* **State.** Four queues ordered relative to the active signal, exponentially smoothed arrival rates, elapsed green time, two maximum queue lengths and the difference in total queues. The neural networks receive twelve transformed features. They see no future arrivals.
* **Actions.** Hold or switch every five seconds. Hard masks enforce 10–55 seconds of green. A switch consumes three seconds of amber and two seconds of all-red. The environment enforces the same rules even if a controller requests an invalid action.
* **Reward.** Each second after service, add the total queue and 0.04 times the sum of squared approach queues. The five-second reward is the negative accumulated cost divided by 100. Squaring penalizes concentrated backlogs.
* **Traffic.** Seeded Poisson arrivals feed four FIFO point queues. Each green approach serves at most one vehicle per second. Morning and evening rush direct 73% of demand to opposite axes. Shifting demand varies the north–south share sinusoidally from 18% to 82%. Opposing flows split each axis between 40/60 and 60/40.
* **Metrics.** Average delay counts queued vehicle-seconds per arrival, including accrued delay for unfinished trips. Queue length is the number currently waiting. Throughput counts departures. Stop rate measures the percentage of arrivals that remain queued for at least one second. Queues can extend off-screen.
* **Limits.** The diagram shows up to three waiting vehicles per approach. The numerical counters include the entire queue. The model omits turning, pedestrians, spillback, driver behavior, neighboring signals and sensor error. Rates above the training range are stress tests. The model has no field calibration or authorization for real signal control.

## Learning objective

Let $q_{t,j}$ count vehicles waiting on approach $j$ after service in second $t$. The agent chooses a legal action every five seconds. It maximizes discounted return with $\gamma=0.96$ per decision and receives the following reward.

$$
r_k = -\frac{1}{100}\sum_{t=5k}^{5k+4}\sum_{j=1}^{4}\left(q_{t,j}+0.04q_{t,j}^2\right)
$$

A queue of ten vehicles contributes 14 units of cost. Two queues of five contribute 12. The penalty favors dispersing backlogs. Evaluation uses unpenalized queued vehicle-seconds per arrival, so success on reward alone does not guarantee lower reported delay. The agent observes recent flow estimates and current queues. The hidden demand pattern makes the observation partially informative.

## Optimization and model selection

Both networks have a 12 → 64 → 64 → 3 architecture with tanh hidden layers. NumPy implements the forward pass, backpropagation, global gradient clipping at 0.7 and Adam updates at a learning rate of 0.001.

| Component | Implementation |
| --- | --- |
| PPO | Shared actor–critic, generalized advantage estimation with λ = 0.95, clipped probability ratio with ε = 0.2, entropy coefficient 0.01, four passes per rollout |
| Dueling Double DQN | Separate value and centered advantage outputs, online action selection, frozen target evaluation, three-step returns, proportional prioritized replay, annealed importance weights and Huber gradients |
| Policy distillation | Four rounds of dataset aggregation. The first uses PPO states and subsequent rounds query PPO on states visited by the student. A depth-four CART tree matches 93.9% of eligible actions on independent validation trajectories. |
| Baselines | Fixed 30-second green or sensor control that yields to waiting cross traffic when the active queues clear or green reaches 35 seconds |
| Curriculum | 48 parallel simulations with randomized demand. The upper volume bound increases from about 3,200 to 5,200 vehicles/hour. Both agents train for 302,400 decisions with discount 0.96. |
| Selection | At each epoch including initialization, choose the lowest mean delay on 48 ten-minute validation streams generated with seed 8008. Tree fidelity uses seed 8009. The final benchmark uses seeds 10000–10031. |

### How the two agents learn

**PPO** learns from the current policy's rollouts. The critic estimates state value. Generalized advantage estimation accumulates discounted temporal-difference residuals, which are then normalized. The actor optimizes the smaller of the ordinary and clipped probability-ratio objectives. The code takes four passes of 18 minibatches and uses the gradient of a clipped-error critic loss. An entropy bonus encourages exploration. At evaluation time, the actor chooses greedily.

**Dueling Double DQN** estimates $Q(s,a)=V(s)+A(s,a)-\overline{A}(s)$. After up to three transitions, the online network selects the highest-valued legal next action. The target network evaluates that choice. Terminal transitions have no bootstrap term. The replay buffer holds 32,768 transitions, samples batches of 128, raises absolute TD errors plus 0.01 to the power 0.6, and anneals the importance exponent from 0.4 to 1.0. The target refreshes every 180 updates.

**Distillation** trains a small classifier using actions from the greedy PPO teacher. Excluding decisions with only one legal action prevents artificially high agreement. Student-induced states expose the teacher to mistakes made by the current tree. Agreement measures imitation. Closed-loop delay measures what happens when those decisions change future queues.

## Threats to validity

Streams within a scenario are paired by traffic seed. Reusing the same streams for all training runs does not create additional independent traffic samples. At the horizon, a queued vehicle contributes only the waiting time already accrued. A congested policy can therefore hide future delay in the final queue. Inspect throughput and peak queue alongside delay. Before considering real signal control, evaluate against calibrated traffic data, stronger adaptive baselines, pedestrian constraints, sensor noise, and network spillback.

## Further reading

[Proximal Policy Optimization](https://arxiv.org/abs/1707.06347) · [Generalized Advantage Estimation](https://arxiv.org/abs/1506.02438) · [Double DQN](https://arxiv.org/abs/1509.06461) · [Dueling architectures](https://arxiv.org/abs/1511.06581) · [Prioritized experience replay](https://arxiv.org/abs/1511.05952) · [Dataset aggregation](https://arxiv.org/abs/1011.0686)
