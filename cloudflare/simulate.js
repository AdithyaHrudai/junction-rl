// Browser equivalent of the inference-only path in junction/api.py.
import { uniformGenerator } from "./random.js";

function demand(scenario, volume, seed) {
  const uniform = uniformGenerator(seed);
  const a = 0.4 + (0.6 - 0.4) * uniform(),
    b = 0.4 + (0.6 - 0.4) * uniform();
  // All arrival rates in this simulator are below one vehicle/approach/second.
  function poisson(share) {
    const limit = Math.exp((-share * volume) / 3600);
    let n = 0,
      p = uniform();
    while (p > limit) {
      n++;
      p *= uniform();
    }
    return n;
  }
  return Array.from({ length: 900 }, (_, t) => {
    const s =
      scenario === "surge"
        ? 0.5 + 0.32 * Math.sin(4 * Math.PI * (t / 900))
        : { balanced: 0.5, morning: 0.73, evening: 0.27 }[scenario];
    return [s * a, s * (1 - a), (1 - s) * b, (1 - s) * (1 - b)].map(poisson);
  });
}

function forward(net, input) {
  for (let l = 0; l < 3; l++) {
    const weights = net["w" + l],
      result = net["b" + l].slice();
    for (let i = 0; i < input.length; i++) {
      for (let j = 0; j < result.length; j++)
        result[j] += input[i] * weights[i][j];
    }
    input = l < 2 ? result.map(Math.tanh) : result;
  }
  return input;
}

function decide(models, policy, time, queue, flow, phase, age) {
  const order = phase ? [2, 3, 0, 1] : [0, 1, 2, 3];
  const q = order.map((i) => queue[i]),
    rate = order.map((i) => flow[i]);
  const green = Math.max(q[0], q[1]),
    red = Math.max(q[2], q[3]);
  const difference = q[0] + q[1] - q[2] - q[3];
  const mask = [age < 55, age >= 10];
  let change,
    scores = null;
  const rules = [];
  if (policy === "fixed") change = age >= 30;
  else if (policy === "actuated")
    change = red > 0 && (green === 0 || age >= 35);
  else if (policy === "tree") {
    const row = [...q, ...rate, age, green, red, difference];
    let branch = models.tree;
    while (branch.action === undefined) {
      const { feature, threshold } = branch;
      const left = row[feature] <= threshold;
      if (mask.every(Boolean))
        rules.push(
          models.labels[feature] +
            " " +
            (left ? "≤" : ">") +
            " " +
            Number(threshold.toPrecision(4)),
        );
      branch = left ? branch.left : branch.right;
    }
    change = Boolean(branch.action);
  } else {
    const x = [
      ...q.map((n) => Math.log1p(n) / 2),
      ...rate,
      age / 55,
      green / 12,
      red / 12,
      difference / 12,
    ];
    const [value, hold, flip] = forward(models[policy], x);
    if (policy === "ppo") {
      const p = !mask[0] ? 1 : !mask[1] ? 0 : 1 / (1 + Math.exp(hold - flip));
      scores = [1 - p, p];
    } else {
      const mean = (hold + flip) / 2;
      scores = [value + hold - mean, value + flip - mean];
    }
    change = scores[1] > scores[0];
  }
  return {
    time,
    mask,
    queue: queue.slice(),
    rules,
    scores,
    switch: !mask[0] || (mask[1] && change),
  };
}

function rollout(models, policy, traffic) {
  const queue = [0, 0, 0, 0],
    flow = [0, 0, 0, 0],
    frames = [],
    decisions = [];
  let phase = 0,
    age = 0,
    wait = 0,
    served = 0;
  for (let t = 0; t < traffic.length; t += 5) {
    const decision = decide(models, policy, t, queue, flow, phase, age);
    decisions.push(decision);
    const changing = decision.switch;
    for (let i = 0; i < 5; i++) {
      const incoming = traffic[t + i];
      const passed = incoming.map((count, d) => {
        queue[d] += count;
        flow[d] += 0.05 * (count - flow[d]);
        const exit = Number(!changing && d >> 1 === phase && queue[d] > 0);
        queue[d] -= exit;
        served += exit;
        wait += queue[d];
        return exit;
      });
      const light = changing ? (i < 3 ? "amber" : "red") : "green";
      frames.push([
        phase,
        light,
        (changing ? 0 : age) + i + 1,
        ...incoming,
        ...passed,
        ...queue,
        wait,
        served,
      ]);
    }
    if (changing) {
      phase = 1 - phase;
      age = 0;
    } else age += 5;
  }
  return { frames, decisions };
}

export function simulate(models, policy, scenario, volume, seed) {
  const traffic = demand(scenario, volume, seed);
  const baseline = policy === "fixed" ? "actuated" : "fixed";
  const comparison = rollout(models, baseline, traffic).frames.map(
    (f) => f[15],
  );
  return {
    policy,
    scenario,
    volume,
    seed,
    baseline,
    comparison,
    ...rollout(models, policy, traffic),
  };
}
