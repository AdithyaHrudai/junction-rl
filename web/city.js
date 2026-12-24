// One incoming queue per approach. The illustration clips long queues but
// numerical counters in the simulator always show the entire queue.
const directions = ["N", "S", "E", "W"];
const angles = [0, 180, 90, -90];
const signalColors = { green: "#187453", amber: "#c67912", red: "#ae3934" };

function diagram(id, interactive) {
  const arms = angles
    .map((angle, d) => {
      const length = d < 2 ? 123 : 163;
      return `<g transform="rotate(${angle})">
      <path fill="#e9e9e5" d="M-38 -37 V-${length} H38 V-37 Z"/>
      <path fill="none" stroke="#8a8d8b" stroke-width="1.1" d="M-38 -${length}V-51 Q-38 -38 -51 -38 M38 -${length}V-51 Q38 -38 51 -38"/>
      <path fill="none" stroke="#a1a29c" stroke-dasharray="6 5" stroke-width="1.2" d="M0 -${length}V-42"/>
      <path stroke="#747875" stroke-width="2.2" d="M-36 -46 H-2"/>
      <path stroke="#858883" stroke-width="1.7" fill="none" d="M19 -54v-20m-5 6 5-6 5 6"/>
      ${d >= 2 ? '<path stroke="#858883" stroke-width="1.7" fill="none" d="M-19 -150v20m-5 -6 5 6 5 -6"/>' : ""}
      <g transform="translate(-53,-57) rotate(${-angle})">
        <rect x="-6" y="-14" width="12" height="28" rx="3.5" fill="#323533"/>
        ${["red", "amber", "green"].map((state, n) => `<circle data-signal="${d}" data-state="${state}" cx="0" cy="${(n - 1) * 8.4}" r="3.1" fill="#666965"/>`).join("")}
      </g>
      <g id="${id}-vehicles-${d}"></g>
      <text class="compass" transform="translate(0 -${length + 12}) rotate(${-angle})">${directions[d]}</text>
      ${interactive ? `<text class="queue-count" transform="translate(-52 -96) rotate(${-angle})"></text>` : ""}
    </g>`;
    })
    .join("");
  const el = document.getElementById(id);
  el.innerHTML = `<svg viewBox="-188 -148 376 296" role="img">
    <defs>
      <g id="${id}-car">
        <rect x="-6.3" y="-10.8" width="12.6" height="21.6" rx="3" fill="currentColor" stroke="#252c2e" stroke-width=".6"/>
        <path fill="#fcfaf4" opacity=".88" d="M-5 -7H5L4 -4H-4Z M-4 3H4L5 6.5H-5Z"/>
        <path stroke="#faf9f5" stroke-width=".65" d="M-5 -3V2M5 -3V2"/>
      </g>
    </defs>
    <path fill="#e9e9e5" d="M-51 -38Q-38 -38 -38 -51H38Q38 -38 51 -38V38Q38 38 38 51H-38Q-38 38 -51 38Z"/>
    ${arms}</svg>`;
  const svg = el.firstElementChild;
  const lights = svg.querySelectorAll("[data-signal]");
  const counters = svg.querySelectorAll(".queue-count");
  const groups = directions.map((_, d) =>
    document.getElementById(id + "-vehicles-" + d),
  );
  const vehicle = (x, y, angle, color) =>
    `<use href="#${id}-car" transform="translate(${x} ${y}) rotate(${angle})" color="${color}"/>`;
  return (queue, phase, light, passed) => {
    const active = phase ? "East–west" : "North–south";
    svg.setAttribute(
      "aria-label",
      `${light === "red" ? "All red" : active + " " + light}. Queues in vehicles. ${queue.map((n, i) => directions[i] + " " + n).join(", ")}`,
    );
    for (const lamp of lights) {
      const state =
        Math.floor(+lamp.dataset.signal / 2) === phase ? light : "red";
      lamp.setAttribute(
        "fill",
        lamp.dataset.state === state
          ? { red: "#ff746b", amber: "#ffbc44", green: "#5de4a8" }[state]
          : "#646864",
      );
    }
    queue.forEach((n, d) => {
      if (interactive) counters[d].textContent = n;
      const color = d < 2 ? "#a64840" : "#466681";
      const waiting = Array.from({ length: Math.min(n, 3) }, (_, i) =>
        vehicle(-19, -60 - 25 * i, 0, color),
      );
      // Departures are shown on the opposite arm of the intersection.
      if (passed[d ^ 1]) waiting.push(vehicle(19, -96, 180, color));
      groups[d].innerHTML = waiting.join("");
    });
  };
}

const update = diagram("city", true);
diagram("junctionFigure", false)([3, 3, 2, 1], 1, "green", [0, 0, 1, 1]);
export function draw(t, frame) {
  update(
    t ? frame.slice(11, 15) : [0, 0, 0, 0],
    frame[0],
    frame[1],
    t ? frame.slice(7, 11) : [0, 0, 0, 0],
  );
  document.querySelector(".lamp").style.background = signalColors[frame[1]];
}
