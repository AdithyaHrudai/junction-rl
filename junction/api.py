"""Stateless inference and playback API. No browser access to training writes."""

from functools import lru_cache
from typing import Literal

import numpy as np
from fastapi import FastAPI, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .distill import explain
from .environment import DURATION, SCENARIOS, STEP, Junction, demand
from .experiment import ROOT, load
from .figure import queue_curves
from .networks import decide, scores

app = FastAPI(title="Junction RL")
nets = load()


@app.get("/figure.json")
@lru_cache(maxsize=1)
def figure():
    return queue_curves(nets)


@app.get("/api/report")
def report():
    return FileResponse(ROOT / "artifacts" / "report.json")


@app.get("/api/episode")
@lru_cache(maxsize=16)
def episode(
    policy: Literal["ppo", "dqn", "fixed", "actuated", "tree"] = "ppo",
    scenario: Literal["balanced", "morning", "evening", "surge"] = "morning",
    volume: int = Query(4200, ge=1200, le=6000),
    seed: int = Query(41, ge=0, le=99999),
):
    traffic = demand(
        np.random.default_rng(seed), [SCENARIOS.index(scenario)], [volume], DURATION
    )
    env = Junction(traffic)
    baseline = "fixed" if policy != "fixed" else "actuated"
    reference = Junction(traffic)
    frames, comparison, decisions = [], [], []
    for t in range(0, DURATION, STEP):
        mask = env.mask()[0]
        action = int(decide(policy, env, nets)[0])
        switch = bool((action and mask[1]) or not mask[0])
        decisions.append(
            {
                "time": t,
                "switch": switch,
                "mask": mask.tolist(),
                "queue": env.queue[0].tolist(),
                "rules": explain(nets["tree"], env)
                if policy == "tree" and mask.all()
                else [],
                "scores": scores(nets[policy], env)[0].tolist()
                if policy in ("ppo", "dqn")
                else None,
            }
        )
        env.step([action], frames)
        trace = []
        reference.step(decide(baseline, reference, nets), trace)
        comparison.extend([row[-2] for row in trace])
    return {
        "policy": policy,
        "seed": seed,
        "scenario": scenario,
        "volume": volume,
        "frames": frames,
        "decisions": decisions,
        "comparison": comparison,
        "baseline": baseline,
    }


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
