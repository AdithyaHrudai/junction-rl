import { getEpisode, reportUrl } from "./transport.js";
import { draw, prepare } from "./city.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const paths = {
  map: "M3 4h6v5H3z M15 4h6v5h-6z M3 15h6v5H3z M15 15h6v5h-6z",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  bars: "M4 20V10m7 10V4m7 16v-7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.3 2.7Q12 12.3 12 14m0 3h.01",
  reset: "M3 4v6h6M3.5 10a9 9 0 1 1 2 8",
  play: "M6 4Q6 2 8 3L20 11Q21 12 20 13L8 21Q6 22 6 20Z",
  pause: "M6 4h3v16H6zM15 4h3v16h-3z",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  shrink: "M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4",
  sliders:
    "M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  down: "M6 9l6 6 6-6",
  car: "M3 17v3h3v-3m12 0v3h3v-3M2 16v-4l2-3 2-5h12l2 5 2 3v5H2zM4 9h16M5 13h2m10 0h2",
  brain:
    "M12 5a3 3 0 0 0-6 0 4 4 0 0 0-2 7 4 4 0 0 0 2 7 3 3 0 0 0 6 0V5a3 3 0 0 1 6 0 4 4 0 0 1 2 7 4 4 0 0 1-2 7 3 3 0 0 1-6 0M6 5q0 3 2 3m10-3q0 3-2 3M4 12q2-1 3 0m13 0q-2-1-3 0M8 16q4 0 4-4 0 4 4 4",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  queue: "M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1",
  cross: "M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4",
  stop: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9v6m6-6v6",
  download: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  shuffle:
    "M3 5h3c6 0 6 14 12 14h3m-3-3 3 3-3 3M3 19h3q2 0 4-4m4-6q2-4 4-4h3m-3-3 3 3-3 3",
  close: "M5 5l14 14M5 19 19 5",
};
function icon(name) {
  const solid = ["play", "pause"].includes(name);
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="${solid ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${solid ? 0 : 1.8}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
$$("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
const names = {
  tree: "Distilled tree",
  ppo: "PPO Agent",
  dqn: "Dueling Double DQN",
  fixed: "Fixed-time",
  actuated: "Actuated",
};
const scenarios = {
  morning: "Morning rush",
  balanced: "Balanced flow",
  evening: "Evening rush",
  surge: "Shifting demand",
};
const colors = {
  tree: "#eb8a34",
  ppo: "#345df6",
  dqn: "#8b5cf6",
  fixed: "#8e9db6",
  actuated: "#13ad87",
};
const definitions = [
  ["Avg. wait time", "clock", "s", "#3861fc", "#eaf0ff"],
  ["Queue length", "queue", "veh", "#f58a29", "#fff2e6"],
  ["Throughput", "cross", "veh", "#09b48c", "#e0f8f1"],
  ["Stop rate", "stop", "%", "#9060f8", "#f2edff"],
];
const clock = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const sum = (values) => values.reduce((a, b) => a + b, 0);
const keys = (policies) =>
  policies
    .map(
      (k) => `<span><b style="background:${colors[k]}"></b>${names[k]}</span>`,
    )
    .join("");
const slider = (el) =>
  el.style.setProperty(
    "--pct",
    (100 * (el.value - el.min)) / (el.max - el.min) + "%",
  );
function csv(name, rows) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([rows.map((row) => row.join(",")).join("\n")], {
      type: "text/csv",
    }),
  );
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw Error("Response " + res.status);
  return res.json();
}
function error(err) {
  $("#error").hidden = false;
  $("#error").textContent =
    "Could not load simulation data. Check that the server is running, then reload the page.";
  console.error(err);
}

$("#metrics").innerHTML = definitions
  .map(
    ([name, img, unit, color, tint]) =>
      `<div class="panel metric" style="--color:${color};--tint:${tint}">
    <div class="metric-title"><i>${icon(img)}</i>${name}</div>
    <div class="row"><div class="number"><span>—</span><small>${unit}</small></div><div class="spark"></div></div>
  </div>`,
  )
  .join("");
$("#scenario").innerHTML = Object.entries(scenarios)
  .map(([k, v]) => `<option value="${k}">${v}</option>`)
  .join("");

function sparkline(values, i) {
  const c = definitions[i][3];
  const low = Math.min(...values),
    high = Math.max(...values);
  const points = values.map((v, j) => [
    (j * 100) / Math.max(1, values.length - 1),
    33 - (27 * (v - low)) / (high - low || 1),
  ]);
  const path = points
    .map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
    <defs><linearGradient id="s${i}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".22"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <path fill="url(#s${i})" d="${path}L100 40H0Z"/><path d="${path}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
function plot(series, labels, unit = "s") {
  const max = Math.max(
    5,
    Math.ceil(Math.max(...Object.values(series).flat()) / 4) * 4,
  );
  const compact = window.innerWidth < 680;
  const width = compact ? 276 : 640;
  const x = (v) => 42 + width * v,
    y = (v) => 155 - (143 * v) / max;
  if (compact) labels = [labels[0], labels.at(-1)];
  return `<svg class="chart" viewBox="0 0 ${width + 65} 185" role="img" aria-label="Average delay in seconds">
    ${Array.from(
      { length: 5 },
      (
        _,
        i,
      ) => `<path d="M42 ${y((max * i) / 4)}h${width}" stroke="#e6ebf2" stroke-dasharray="4 3"/>
      <text x="0" y="${y((max * i) / 4) + 4}" fill="#7b879e" font-size="12">${+((max * i) / 4).toFixed(1)}${unit}</text>`,
    ).join("")}
    ${labels.map((v, i) => `<text x="${x(i / (labels.length - 1))}" y="178" fill="#7b879e" font-size="12" text-anchor="middle">${v}</text>`).join("")}
    ${Object.entries(series)
      .map(
        ([k, s]) =>
          `<polyline points="${s.map((v, i) => x(i / (s.length - 1)) + "," + y(v)).join(" ")}" fill="none" stroke="${colors[k]}" stroke-width="2.5" stroke-linejoin="round"/>`,
      )
      .join("")}
    </svg>`;
}
let episode,
  metrics,
  second = -1,
  time = 120,
  playing = false,
  speed = 1,
  seed = 41,
  request = 0,
  last = 0;
function compute(data) {
  let arrivals = 0,
    stopped = 0;
  const rows = [[0, 0, 0, 0, 0]];
  data.frames.forEach((f, i) => {
    for (let d = 0; d < 4; d++) {
      arrivals += f[3 + d];
      const queuedBefore = i > 0 && data.frames[i - 1][11 + d] > 0;
      stopped += f[3 + d] - (queuedBefore ? 0 : f[7 + d]);
    }
    rows.push([
      f[15] / (arrivals || 1),
      sum(f.slice(11, 15)),
      f[16],
      (100 * stopped) / (arrivals || 1),
      data.comparison[i] / (arrivals || 1),
    ]);
  });
  return rows;
}
function decision(t) {
  const d = episode.decisions[Math.floor(Math.max(0, t - 1) / 5)];
  const rule = !d.mask[0]
    ? "Maximum green reached. The safety rule requires a switch."
    : !d.mask[1]
      ? "Minimum green time has not elapsed. The signal must hold."
      : episode.policy === "tree"
        ? "Tree path · " + d.rules.join(" → ")
        : episode.policy === "fixed"
          ? "The timer switches after 30 seconds of green."
          : episode.policy === "actuated"
            ? "Switch if cross traffic is waiting and the green side is clear or has had 35 seconds."
            : episode.policy === "ppo"
              ? "The agent chooses the higher action probability."
              : "The agent chooses the higher estimated discounted return.";
  const format = (v) =>
    episode.policy === "ppo" ? (v * 100).toFixed(1) + "%" : v.toFixed(2);
  $("#decisionTime").textContent = clock(d.time);
  $("#decision").innerHTML =
    `<h3>${d.switch ? "Switch phase" : "Hold green"}</h3>
    <div class="score"><span>North–South queue</span><b>${sum(d.queue.slice(0, 2))} veh</b></div>
    <div class="score"><span>East–West queue</span><b>${sum(d.queue.slice(2))} veh</b></div>
    ${d.scores ? d.scores.map((v, i) => `<div class="score"><span>${i ? "Switch" : "Hold"} ${episode.policy === "ppo" ? "probability" : "Q-value"}</span><b>${d.mask[i] ? format(v) : "Masked"}</b></div>`).join("") : ""}<p>${rule}</p>`;
}
function render() {
  if (!episode) return;
  const t = Math.floor(time),
    f = episode.frames[Math.max(0, t - 1)];
  draw(time, f);
  if (t === second) return;
  second = t;
  $("#seek").value = t;
  slider($("#seek"));
  $("#time").textContent = clock(t);
  $(".lamp").style.setProperty(
    "--light",
    { red: "#fa5c67", amber: "#ffbf4d", green: "#40efb1" }[f[1]],
  );
  $("#phase").textContent =
    f[1] === "red"
      ? "All red"
      : (f[0] ? "East–West" : "North–South") + " " + f[1];
  $$(".metric").forEach((el, i) => {
    el.querySelector(".number span").textContent = metrics[t][i].toFixed(
      i === 0 ? 1 : 0,
    );
    const sample = metrics
      .slice(Math.max(0, t - 90), t + 1)
      .filter((_, j, a) => (a.length - 1 - j) % 3 === 0);
    el.querySelector(".spark").innerHTML = sparkline(
      sample.map((r) => r[i]),
      i,
    );
  });
  const ticks = Array.from({ length: 121 }, (_, i) =>
    Math.floor((i * t) / 120),
  );
  const labels = Array.from({ length: 6 }, (_, i) => clock((i * t) / 5));
  $("#comparison").innerHTML = plot(
    {
      [episode.baseline]: ticks.map((i) => metrics[i][4]),
      [episode.policy]: ticks.map((i) => metrics[i][0]),
    },
    labels,
  );
  decision(t);
}
function tick(now) {
  if (!playing) return;
  time = Math.min(900, time + Math.min(0.25, (now - last) / 1000) * speed);
  last = now;
  render();
  if (time >= 900) play(false);
  else animation = requestAnimationFrame(tick);
}
let animation;
function play(on) {
  cancelAnimationFrame(animation);
  playing = on;
  if (on && time >= 900) time = 0;
  $("#fullscreenPlay").innerHTML = icon(on ? "pause" : "play");
  $("#run").innerHTML = on
    ? icon("pause") + "Pause"
    : icon("play") + (time >= 900 ? "Replay" : "Run simulation");
  $("#status").textContent = on
    ? "Running"
    : time >= 900
      ? "Complete"
      : "Paused";
  $("#status").classList.toggle("live", on);
  if (on) {
    last = performance.now();
    animation = requestAnimationFrame(tick);
  }
}
async function load() {
  const id = ++request;
  play(false);
  $("#run").disabled =
    $("#reset").disabled =
    $("#seek").disabled =
    $("#export").disabled =
      true;
  $("#status").textContent = "Loading";
  const params = new URLSearchParams({
    policy: $("#policy").value,
    scenario: $("#scenario").value,
    volume: $("#volume").value,
    seed,
  });
  try {
    const data = await getEpisode(params);
    if (id !== request) return;
    episode = data;
    metrics = compute(data);
    prepare(data.frames);
    $("#series").innerHTML = keys([data.policy, data.baseline]);
    $("#seed span").textContent = "New sample · Seed " + seed;
    $("#run").disabled =
      $("#reset").disabled =
      $("#seek").disabled =
      $("#export").disabled =
        false;
    $("#error").hidden = true;
    second = -1;
    play(false);
    render();
  } catch (err) {
    if (id === request) {
      error(err);
      $("#status").textContent = "Unavailable";
    }
  }
}
$("#run").onclick = () => play(!playing);
$("#fullscreenPlay").onclick = () => $("#run").click();
$("#reset").onclick = () => {
  time = 0;
  play(false);
  render();
};
$("#seek").oninput = (e) => {
  time = +e.target.value;
  play(false);
  render();
};
$("#volume").oninput = () => {
  const v = $("#volume");
  slider(v);
  $("#rate").textContent = Number(v.value).toLocaleString("en-US") + " veh/h";
};
$("#volume").oninput();
for (const el of $$("#volume,select")) el.onchange = load;
$("#seed").onclick = () => {
  seed = (seed + 1) % 100000;
  load();
};
$$("#speed button").forEach(
  (btn) =>
    (btn.onclick = () => {
      speed = parseInt(btn.textContent);
      $$("#speed button").forEach((b) =>
        b.setAttribute("aria-pressed", btn === b),
      );
    }),
);
$("#guide").onclick = () => {
  play(false);
  $("#help").showModal();
};
$("#close").onclick = () => $("#help").close();
$("#expand").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if ($("#stage").requestFullscreen && document.fullscreenEnabled)
    await $("#stage").requestFullscreen();
  else $("#stage").classList.toggle("expanded");
  updateExpand();
};
function updateExpand() {
  const on =
    document.fullscreenElement || $("#stage").classList.contains("expanded");
  $("#expand").innerHTML = icon(on ? "shrink" : "expand");
  $("#expand").title = on ? "Collapse intersection" : "Expand intersection";
  $("#expand").setAttribute("aria-label", $("#expand").title);
}
document.addEventListener("fullscreenchange", updateExpand);
new ResizeObserver(render).observe($("#stage"));
$("#export").onclick = () => {
  const { policy, scenario, volume, seed, baseline } = episode;
  csv(`junction-${policy}-${scenario}-${volume}-${seed}`, [
    [
      "second",
      "axis",
      "light",
      "avg_wait_s",
      "queue",
      "passed",
      "stop_pct",
      baseline + "_wait_s",
      "queue_N",
      "queue_S",
      "queue_E",
      "queue_W",
    ],
    ...episode.frames.map((f, i) => [
      i + 1,
      f[0] ? "EW" : "NS",
      f[1],
      ...metrics[i + 1],
      ...f.slice(11, 15),
    ]),
  ]);
};

function reports(data) {
  const { ppo, dqn, benchmark } = data;
  const steps = ppo.history.at(-1).steps;
  $("#training").innerHTML = `
    <div class="heading"><div><h1>Training</h1><p class="sub">${steps.toLocaleString("en-US")} environment steps per agent · ${data.epochs} epochs · Seed ${data.seed}</p></div>
    <a href="${reportUrl}" download="junction-results.json"><button>${icon("download")}Results JSON</button></a></div>
    <article class="panel"><h2>Validation delay by epoch</h2>
    <div class="keys">${keys(["ppo", "dqn"])}</div>
    ${plot(
      {
        ppo: ppo.history.map((v) => v.delay),
        dqn: dqn.history.map((v) => v.delay),
      },
      Array.from({ length: 8 }, (_, i) => Math.round((i * data.epochs) / 7)),
    )}
    <p class="hint">Lower is better. The simulator uses the checkpoint with the lowest mean delay across 48 validation episodes.</p></article>
    <div class="pair">${["ppo", "dqn"]
      .map(
        (k) => `<article class="panel">
      <h2>${names[k]}</h2><h3>${data[k].history[data[k].selected].delay.toFixed(2)} s · Epoch ${data[k].selected}</h3>
      <p>${k === "ppo" ? "A shared actor–critic network learns from fresh rollouts with generalized advantage estimation, clipped policy updates and an entropy bonus." : "A dueling network separates state value and action advantages. Double Q-learning uses a target network with three-step returns and prioritized replay."}</p>
    </article>`,
      )
      .join("")}</div>
    <article class="panel"><h2>Policy distillation</h2><p class="sub">A depth-four decision tree learned from ${data.tree.samples.toLocaleString("en-US")} PPO decisions over four rounds of dataset aggregation. It matched PPO on ${(100 * data.tree.fidelity).toFixed(1)}% of unconstrained decisions on separate validation runs. Select Distilled tree in the simulator to inspect its rules. A and B refer to north and south or east and west within each signal group. Flow is measured in vehicles per second.</p></article>
    <article class="panel"><h2>Reproduce this experiment</h2>
    <p class="sub">Run from the project root with dependencies installed. Restart the local server or rebuild the static site to use the new checkpoints.</p>
    <pre>OPENBLAS_NUM_THREADS=1 python -m junction.train --epochs ${data.epochs} --seed ${data.seed}</pre>
    <p class="hint">Training randomizes arrival rates, direction and demand patterns across 48 parallel environments. The curriculum increases demand over the first half of training. Both agents minimize queue time with an additional penalty for long queues.</p></article>`;

  const count = benchmark.morning.ppo.runs.delay.length;
  $("#benchmarks").innerHTML = `
    <div class="heading"><div><h1>Benchmarks</h1><p class="sub">${count} paired test runs per scenario · 4,200 veh/h · 15 minutes each</p></div>
      <button id="results">${icon("download")}Export CSV</button></div>
    <article class="panel">
      <div class="segments">${Object.entries(scenarios)
        .map(([k, v]) => `<button data-scenario="${k}">${v}</button>`)
        .join("")}</div>
      <h2>Average delay per arrival</h2><div id="bars" class="bargrid"></div>
      <div class="table"><table><thead><tr><th>Policy</th><th>Delay</th><th>Mean queue</th><th>Vehicles passed</th><th>Switches</th><th>95% CI for time saved</th></tr></thead>
      <tbody></tbody></table></div>
      <p class="hint">All controllers face identical arrivals for each seed. Values are means. Intervals show seconds saved per arrival against fixed-time control using 5,000 paired bootstrap samples. Negative values indicate more delay.</p></article>
    <div class="pair"><article class="panel"><h2>Traffic patterns</h2>
      <p>Morning rush sends 73% of arrivals north–south. Evening rush sends 73% east–west. Balanced flow divides traffic equally. Shifting demand moves the dominant direction back and forth twice per episode.</p></article>
      <article class="panel"><h2>Scope of results</h2>
      <p>These tests use synthetic arrivals and one training seed. Results describe this simulated junction. Real intersections also need pedestrian phases, turn movements, network effects and field validation.</p></article></div>`;
  function show(scenario) {
    const rows = Object.entries(benchmark[scenario]).sort(
      (a, b) => a[1].delay - b[1].delay,
    );
    $$("#benchmarks .segments button").forEach((el) =>
      el.setAttribute("aria-pressed", el.dataset.scenario === scenario),
    );
    $("#bars").innerHTML = rows
      .map(
        ([k, v]) =>
          `<span>${names[k]}</span><div><b style="width:${(100 * v.delay) / rows.at(-1)[1].delay}%;background:${colors[k]}"></b></div><strong>${v.delay.toFixed(2)} s</strong>`,
      )
      .join("");
    $("tbody").innerHTML = rows
      .map(
        ([k, v], i) =>
          `<tr><td>${names[k]}</td><td class="${i === 0 ? "best" : ""}">${v.delay.toFixed(2)} s</td><td>${v.queue.toFixed(1)}</td><td>${v.throughput.toFixed(1)}</td><td>${v.switches.toFixed(1)}</td><td>${k === "fixed" ? "Reference" : v.interval.map((n) => n.toFixed(2)).join(" to ") + " s"}</td></tr>`,
      )
      .join("");
  }
  $$("#benchmarks .segments button").forEach(
    (el) => (el.onclick = () => show(el.dataset.scenario)),
  );
  show("morning");
  $("#results").onclick = () => {
    const rows = [
      [
        "scenario",
        "policy",
        "seed",
        "delay_s",
        "vehicles_passed",
        "peak_queue",
        "switches",
        "mean_queue",
      ],
    ];
    for (const [scenario, result] of Object.entries(benchmark)) {
      for (const [policy, { runs: r }] of Object.entries(result)) {
        r.delay.forEach((d, i) =>
          rows.push([
            scenario,
            policy,
            10000 + i,
            d,
            r.throughput[i],
            r.peak[i],
            r.switches[i],
            r.queue[i],
          ]),
        );
      }
    }
    csv("junction-benchmarks", rows);
  };
}
function route() {
  const page = ["#training", "#benchmarks"].includes(location.hash)
    ? location.hash
    : "#simulator";
  if (playing) play(false);
  $$("main section").forEach((el) => (el.hidden = "#" + el.id !== page));
  $$("nav a").forEach((el) => el.classList.toggle("active", el.hash === page));
  window.scrollTo(0, 0);
}
window.onhashchange = route;
route();
load();
get(reportUrl)
  .then((data) => {
    reports(data);
    matchMedia("(max-width:679px)").addEventListener("change", () => {
      reports(data);
      second = -1;
      render();
    });
  })
  .catch(error);
