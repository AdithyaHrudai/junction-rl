// Compare every held-out run on the static site against the Python report.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate } from "../dist/simulate.js";

const load = (name) =>
  JSON.parse(
    readFileSync(new URL("../dist/" + name + ".json", import.meta.url)),
  );
const models = load("models"),
  report = load("report");
let runs = 0;
for (const [scenario, policies] of Object.entries(report.benchmark)) {
  for (const [policy, data] of Object.entries(policies)) {
    for (const [i, delay] of data.runs.delay.entries()) {
      const seed = 10000 + i;
      const { frames, decisions } = simulate(
        models,
        policy,
        scenario,
        4200,
        seed,
      );
      const final = frames.at(-1);
      const queue = (row) => row[11] + row[12] + row[13] + row[14];
      const total = final[16] + queue(final);
      const message = scenario + " " + policy + " " + seed;
      assert.equal(final[15] / total, delay, message);
      assert.equal(final[16], data.runs.throughput[i], message);
      assert.equal(Math.max(...frames.map(queue)), data.runs.peak[i], message);
      assert.equal(final[15] / frames.length, data.runs.queue[i], message);
      assert.equal(
        decisions.filter((d) => d.switch).length,
        data.runs.switches[i],
        message,
      );
      runs++;
    }
  }
}
console.log(
  "Static replay matches all five metrics across " +
    runs +
    " Python benchmark runs.",
);
