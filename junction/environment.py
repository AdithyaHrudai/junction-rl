"""Vectorized, seeded point queues. One row per independent intersection."""

import numpy as np

SCENARIOS = ("balanced", "morning", "evening", "surge")
STEP, MIN_GREEN, MAX_GREEN = 5, 10, 55
DURATION = 900
FEATURES = 12


def demand(rng, scenarios, volumes, seconds):
    """Exogenous Poisson streams ordered N, S, E, W. Rates in vehicles/hour."""
    n = len(volumes)
    t = np.arange(seconds)[:, None] / seconds
    share = np.choose(scenarios, [0.5, 0.73, 0.27, 0.5 + 0.32 * np.sin(4 * np.pi * t)])
    share = np.broadcast_to(share, (seconds, n))
    # Opposing directions can have different loads within the same phase.
    skew = rng.uniform(0.4, 0.6, (2, n))
    rates = np.stack(
        [
            share * skew[0],
            share * (1 - skew[0]),
            (1 - share) * skew[1],
            (1 - share) * (1 - skew[1]),
        ],
        axis=2,
    )
    return rng.poisson(rates * np.asarray(volumes)[None, :, None] / 3600)


class Junction:
    def __init__(self, arrivals):
        self.arrivals = arrivals
        self.n = arrivals.shape[1]
        self.t = 0
        self.queue = np.zeros((self.n, 4), np.int64)
        self.flow = np.zeros_like(self.queue, float)
        self.phase = np.zeros(self.n, np.int64)
        self.age = np.zeros(self.n, np.int64)
        self.wait = np.zeros(self.n)
        self.served = np.zeros(self.n)
        self.peak = np.zeros(self.n)
        self.switches = np.zeros(self.n)

    def mask(self):
        # Actions are hold and switch, in that order.
        return np.stack([self.age < MAX_GREEN, self.age >= MIN_GREEN], axis=1)

    def observe(self):
        # Phase-relative representation shares the policy across rotations.
        index = (np.arange(4) + 2 * self.phase[:, None]) % 4
        q = np.take_along_axis(self.queue, index, axis=1)
        flow = np.take_along_axis(self.flow, index, axis=1)
        return np.column_stack(
            [
                np.log1p(q) / 2,
                flow,
                self.age / MAX_GREEN,
                q[:, :2].max(1) / 12,
                q[:, 2:].max(1) / 12,
                (q[:, :2].sum(1) - q[:, 2:].sum(1)) / 12,
            ]
        )

    def step(self, requested, record=None):
        """Clearance occupies a full step. No vehicle passes during clearance."""
        if self.t + STEP > len(self.arrivals):
            raise ValueError("Episode finished")
        change = ((np.asarray(requested) == 1) & (self.age >= MIN_GREEN)) | (
            self.age >= MAX_GREEN
        )
        self.switches += change
        green = (self.phase[:, None] == np.array([0, 0, 1, 1])) & ~change[:, None]
        loss = np.zeros(self.n)
        for i in range(STEP):
            incoming = self.arrivals[self.t]
            self.flow += 0.05 * (incoming - self.flow)
            self.queue += incoming
            passed = (self.queue > 0) & green
            self.queue -= passed
            self.served += passed.sum(1)
            size = self.queue.sum(1)
            self.wait += size
            self.peak = np.maximum(self.peak, size)
            loss += size + 0.04 * (self.queue**2).sum(1)
            self.t += 1
            if record is not None:
                light = ("amber" if i < 3 else "red") if change[0] else "green"
                record.append(
                    [
                        int(self.phase[0]),
                        light,
                        int(self.age[0] + i + 1) if not change[0] else i + 1,
                        *incoming[0].tolist(),
                        *passed[0].astype(int).tolist(),
                        *self.queue[0].tolist(),
                        int(self.wait[0]),
                        int(self.served[0]),
                    ]
                )
        self.phase ^= change.astype(int)
        self.age = np.where(change, 0, self.age + STEP)
        return -loss / 100
