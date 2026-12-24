import { getEpisode, reportUrl } from "./transport.js";
import { draw } from "./city.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const paths = {
  github:
    "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.86c-2.78.6-3.37-1.18-3.37-1.18-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85V21c0 .26.18.58.69.48A10 10 0 0 0 12 2Z",
  external: "M5 19 19 5M6 5h13v13",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  slides: "M2 4h20M4 4v13h16V4M12 17v4m-4 1 4-2 4 2M8 12l3-3 3 2 3-3",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.3 2.7Q12 12.3 12 14m0 3h.01",
  reset: "M3 4v6h6M3.5 10a9 9 0 1 1 2 8",
  play: "M6 4Q6 2 8 3L20 11Q21 12 20 13L8 21Q6 22 6 20Z",
  pause: "M6 4h3v16H6zM15 4h3v16h-3z",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  shrink: "M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4",
  download: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  shuffle:
    "M3 5h3c6 0 6 14 12 14h3m-3-3 3 3-3 3M3 19h3q2 0 4-4m4-6q2-4 4-4h3m-3-3 3 3-3 3",
  close: "M5 5l14 14M5 19 19 5",
};
function icon(name) {
  const solid = ["play", "pause", "github"].includes(name);
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="${solid ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${solid ? 0 : 1.8}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
$$("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
const names = {
  tree: "Distilled tree",
  ppo: "PPO",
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
  tree: "#856134",
  ppo: "#a3322c",
  dqn: "#71516f",
  fixed: "#466985",
  actuated: "#306e60",
};
const definitions = [
  ["Average delay", "s"],
  ["Queue length", "veh"],
  ["Throughput", "veh"],
  ["Stop rate", "%"],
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
    ([name, unit]) =>
      `<div class="metric"><div>${name}</div><div class="number"><span>—</span><small>${unit}</small></div></div>`,
  )
  .join("");
$("#scenario").innerHTML = Object.entries(scenarios)
  .map(([k, v]) => `<option value="${k}">${v}</option>`)
  .join("");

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
      ) => `<path d="M42 ${y((max * i) / 4)}h${width}" stroke="#dadbd7" stroke-dasharray="4 3"/>
      <text x="0" y="${y((max * i) / 4) + 4}" fill="#555953" font-size="12">${+((max * i) / 4).toFixed(1)}${unit}</text>`,
    ).join("")}
    ${labels.map((v, i) => `<text x="${x(i / (labels.length - 1))}" y="178" fill="#555953" font-size="12" text-anchor="middle">${v}</text>`).join("")}
    ${Object.entries(series)
      .map(
        ([k, s]) =>
          `<polyline points="${s.map((v, i) => x(i / (s.length - 1)) + "," + y(v)).join(" ")}" fill="none" stroke="${colors[k]}" stroke-width="2" stroke-linejoin="round"/>`,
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
  timer;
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
            ? "If cross traffic is waiting, switch when the green side clears or reaches 35 seconds."
            : episode.policy === "ppo"
              ? "PPO chooses the legal action with the higher probability."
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

  if (t === second) return;
  second = t;
  draw(t, f);
  $("#seek").value = t;

  $("#time").textContent = clock(t);
  $("#phase").textContent =
    f[1] === "red"
      ? "All red"
      : (f[0] ? "East–West" : "North–South") + " " + f[1];
  $$(".metric").forEach((el, i) => {
    el.querySelector(".number span").textContent = metrics[t][i].toFixed(
      i === 0 ? 1 : 0,
    );
  });
  const ticks = Array.from({ length: 121 }, (_, i) =>
    Math.floor((i * t) / 120),
  );
  const labels = Array.from({ length: 6 }, (_, i) =>
    t ? clock((i * t) / 5) : i === 0 ? "00:00" : "",
  );
  $("#comparison").innerHTML = plot(
    {
      [episode.baseline]: ticks.map((i) => metrics[i][4]),
      [episode.policy]: ticks.map((i) => metrics[i][0]),
    },
    labels,
  );
  decision(t);
}
// The solver emits one frame per simulated second. Render only those frames.
function tick() {
  time = Math.min(900, time + 1);
  render();
  if (time === 900) play(false);
}
function play(on) {
  clearInterval(timer);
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

  if (on) {
    render();
    timer = setInterval(tick, 1000 / speed);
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

  $("#rate").textContent = Number(v.value).toLocaleString("en-US") + " veh/h";
};
$("#volume").oninput();
for (const el of $$("#volume,#simulator select")) el.onchange = load;
$("#seed").onclick = () => {
  seed = (seed + 1) % 100000;
  load();
};
$$("#speed button").forEach(
  (btn) =>
    (btn.onclick = () => {
      speed = parseInt(btn.textContent);
      if (playing) play(true);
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

// The figure samples all 32 held-out morning episodes at decision boundaries.
function drawFigure(data) {
  const small = innerWidth < 570;
  const w = small ? 410 : 615,
    h = small ? 280 : 285;
  const left = 52,
    right = w - 15,
    top = 31,
    bottom = h - 41;
  const x = (i) => left + ((right - left) * i) / 180;
  const y = (v) => bottom - ((bottom - top) * v) / 100;
  const paths = ["fixed", "ppo"].map((k) => {
    const line = (index) =>
      data[k].map(
        (point, i) => x(i).toFixed(1) + "," + y(point[index]).toFixed(1),
      );
    return `<polygon points="${line(1).concat(line(2).reverse()).join(" ")}" fill="${colors[k]}" fill-opacity=".145"/>
      <polyline fill="none" stroke="${colors[k]}" stroke-width="2" stroke-linejoin="round" points="${line(0).join(" ")}"/>`;
  });
  $("#curve").innerHTML =
    `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="At minute 15, the mean queue is ${Math.round(data.fixed.at(-1)[0])} vehicles with a fixed timer and ${Math.round(data.ppo.at(-1)[0])} with PPO.">
    ${[0, 20, 40, 60, 80, 100].map((n) => `<line x1="${left}" x2="${right}" y1="${y(n)}" y2="${y(n)}" stroke="#d7d7d1" stroke-dasharray="3 4"/><text x="${left - 9}" y="${y(n) + 4}" text-anchor="end">${n}</text>`).join("")}
    <path d="M${left} ${top}V${bottom}H${right}" fill="none" stroke="#7b7c75"/>
    ${[0, 3, 6, 9, 12, 15].map((n) => `<path d="M${x(12 * n)} ${bottom}v4" stroke="#7b7c75"/><text x="${x(12 * n)}" y="${bottom + 18}" text-anchor="middle">${n}</text>`).join("")}
    <text x="${(left + right) / 2}" y="${h - 3}" text-anchor="middle">Time (minutes)</text>
    <text transform="translate(12 ${(top + bottom) / 2}) rotate(-90)" text-anchor="middle">Vehicles waiting</text>
    ${paths.join("")}
    <g transform="translate(${left + 10} 12)">
      <path d="M0 0h25" stroke="${colors.ppo}" stroke-width="2.5"/><text x="32" y="4">PPO</text>
      <path d="M83 0h25" stroke="${colors.fixed}" stroke-width="2.5"/><text x="115" y="4">Fixed-time</text>
    </g>
  </svg>`;
}
$("#dataLink").href = reportUrl;
get("/figure.json")
  .then((data) => {
    drawFigure(data);
    matchMedia("(max-width:569px)").addEventListener("change", () =>
      drawFigure(data),
    );
  })
  .catch(error);

let selectedScenario = "morning";
function reports(data) {
  const { ppo, dqn, benchmark } = data;
  const steps = ppo.history.at(-1).steps;
  $("#training").innerHTML = `
    <div class="heading"><div><h1>Models and training</h1><p>${steps.toLocaleString("en-US")} decisions per agent · ${data.epochs} epochs · Training seed ${data.seed}</p></div>
    <a class="link" href="${reportUrl}" download="junction-results.json">${icon("download")}Results JSON</a></div>
    <article class="paper method">
      <h2>The control problem</h2>
      <p>Every five seconds the controller decides whether to keep the current green or switch to the other road. Switching costs five seconds of service. A legal green lasts between 10 and 55 seconds. The simulator enforces both limits, even when a model requests an invalid action.</p>
      <p>The model sees 12 features. Four describe queue lengths, four estimate arrival rates, and the rest record time on green, the largest queues on each axis and the difference in queue totals. The active approaches always come first, so the same policy works for either direction.</p>
      <h2>Reward</h2>
      <p>For each second, let <i>q</i><sub>j</sub> be the queue remaining on approach <i>j</i> after service. We add a penalty for concentrated backlogs to the number of vehicles waiting.</p>
      <div class="formula">Cost per second = ∑<sub>j</sub> (q<sub>j</sub> + 0.04 q<sub>j</sub>²)</div>
      <p>Ten vehicles on one approach cost 14 units. Five on each of two approaches cost 12. The reward is the negative sum of five seconds of cost divided by 100. We evaluate the policies using actual delay per arrival.</p>
      <h2>Learning algorithms</h2>
      <p>Both networks have two hidden layers of 64 units. During training, 48 parallel intersections expose each agent to different traffic patterns. The upper demand limit rises to 5,200 vehicles per hour over the first half of training.</p>
      <h3>Proximal Policy Optimization (PPO)</h3>
      <p>An actor estimates the probability of holding or switching. A critic estimates the expected return. Generalized advantage estimation compares outcomes with that expectation. Clipping the policy update limits how much one batch of experience can change the action probabilities.</p>
      <h3>Dueling Double DQN</h3>
      <p>The network learns the value of a traffic state and the relative advantage of each action. One network chooses the next action and a second, periodically updated network estimates its value. Three-step returns combine short-term rewards with that estimate. Prioritized replay samples surprising transitions more often.</p>
      <h3>Distilled decision tree</h3>
      <p>Over four rounds, PPO labeled ${data.tree.samples.toLocaleString("en-US")} decisions, including situations the tree reached on its own. The depth-four tree agreed with PPO on ${(100 * data.tree.fidelity).toFixed(1)}% of validation decisions where both choices were legal. Inspect the tree in the <a href="#simulator">simulator</a>. A and B refer to the two approaches sharing a signal.</p>
      <h2>Checkpoint selection</h2>
      <p>After each epoch we measured delay over 48 validation episodes. We kept the lowest-delay checkpoint for each agent, then evaluated those checkpoints on separate traffic samples.</p>
      <figure><div class="keys">${keys(["ppo", "dqn"])}</div>
      ${plot(
        {
          ppo: ppo.history.map((v) => v.delay),
          dqn: dqn.history.map((v) => v.delay),
        },
        Array.from({ length: 8 }, (_, i) => Math.round((i * data.epochs) / 7)),
      )}
      <figcaption><b>Validation delay by epoch.</b> PPO reached ${ppo.history[ppo.selected].delay.toFixed(2)} s at epoch ${ppo.selected}. Dueling Double DQN reached ${dqn.history[dqn.selected].delay.toFixed(2)} s at epoch ${dqn.selected}.</figcaption></figure>
      <h2>Reproduce the experiment</h2>
      <p>After installing the <a href="https://github.com/AdithyaHrudai/junction-rl#run-locally">project dependencies</a>, run this command from the repository root.</p>
      <pre>OPENBLAS_NUM_THREADS=1 python -m junction.train --epochs ${data.epochs} --seed ${data.seed} --output experiments/seed${data.seed}</pre>
      <a class="link" href="#benchmarks">Compare held-out results ${icon("arrow")}</a>
    </article>`;
  const count = benchmark.morning.ppo.runs.delay.length;
  $("#benchmarks").innerHTML = `
    <div class="heading"><div><h1>Evaluation results</h1><p class="sub">${count} paired test runs per scenario · 4,200 veh/h · 15 minutes each</p></div>
      <button class="link" id="results">${icon("download")}Export CSV</button></div>
    <article class="panel">
      <div class="segments">${Object.entries(scenarios)
        .map(([k, v]) => `<button data-scenario="${k}">${v}</button>`)
        .join("")}</div>
      <h2>Average delay per arrival</h2><p id="finding"></p><div id="bars" class="bargrid"></div>
      <div class="table"><table><thead><tr><th>Policy</th><th>Delay</th><th>Mean queue</th><th>Vehicles passed</th><th>Switches</th><th>95% CI for time saved</th></tr></thead>
      <tbody></tbody></table></div>
      <p class="hint">All controllers face identical arrivals for each seed. Values are means. Intervals show seconds saved per arrival against fixed-time control using 5,000 paired bootstrap samples. Negative values indicate more delay.</p></article>
    <div class="pair"><article class="panel"><h2>Traffic patterns</h2>
      <p>Morning rush sends 73% of arrivals north–south. Evening rush sends 73% east–west. Balanced flow divides traffic equally. Shifting demand moves the dominant direction back and forth twice per episode.</p></article>
      <article class="panel"><h2>Scope of results</h2>
      <p>The table uses synthetic arrivals and training seed 42. The <a href="https://github.com/AdithyaHrudai/junction-rl/blob/main/docs/research.md">three-seed study</a> also evaluates seeds 7 and 99. Results describe this simulated junction. Real intersections also need pedestrian phases, turn movements, network effects and field validation.</p></article></div>`;
  function show(scenario) {
    selectedScenario = scenario;
    const rows = Object.entries(benchmark[scenario]).sort(
      (a, b) => a[1].delay - b[1].delay,
    );
    $$("#benchmarks .segments button").forEach((el) =>
      el.setAttribute("aria-pressed", el.dataset.scenario === scenario),
    );
    const stats = benchmark[scenario];
    const diff = stats.actuated.delay - stats.ppo.delay;
    $("#finding").textContent =
      `For ${scenarios[scenario].toLowerCase()}, PPO averages ${stats.ppo.delay.toFixed(2)} seconds per arrival. This is ${Math.abs(diff).toFixed(2)} seconds ${diff >= 0 ? "less" : "more"} than sensor-based control and ${(stats.fixed.delay - stats.ppo.delay).toFixed(2)} seconds less than the fixed timer.`;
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
  show(selectedScenario);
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
  const page = ["#training", "#benchmarks", "#simulator"].includes(
    location.hash,
  )
    ? location.hash
    : "#overview";
  if (playing) play(false);
  $$("main section").forEach((el) => (el.hidden = "#" + el.id !== page));
  $$("nav a").forEach((el) => {
    if (el.hash === page) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  if (page === "#simulator" && !episode) load();
  window.scrollTo(0, 0);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#stage").classList.contains("expanded")) {
    $("#stage").classList.remove("expanded");
    updateExpand();
  }
});
window.onhashchange = route;
route();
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
