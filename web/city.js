// Top-down rendering. Background geometry is cached at display resolution.
const canvas = document.querySelector("#city");
let ctx = canvas.getContext("2d"),
  seed,
  scale,
  bg,
  vehicles = [];
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rand() * a.length)];
const tau = Math.PI * 2;
function rect(x, y, w, h, c, r = 0) {
  ctx.fillStyle = c;
  if (!r) return ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function dot(x, y, r, c) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}
function glow(x, y, r, c) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c);
  g.addColorStop(1, c.slice(0, 7) + "00");
  dot(x, y, r, g);
}
function line(x, y, x2, y2, c, w = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = w;
  ctx.strokeStyle = c;
  ctx.stroke();
}
function tree(x, y, r) {
  dot(x + 4, y + 5, r + 2, "#07121ab5");
  dot(x, y, r, "#0c262c");
  const color = pick(["#184338", "#15413e", "#1a4a44", "#163d40"]);
  for (let i = 0; i < 14; i++) {
    const a = rand() * tau,
      d = rand() * r * 0.72,
      s = r * (0.35 + rand() * 0.26);
    const u = x + Math.cos(a) * d,
      v = y + Math.sin(a) * d;
    dot(u, v, s, color);
    dot(u - 1, v - 1, s * 0.8, "#3a807a29");
    dot(u - 2, v - 3, s * 0.5, "#5e95831f");
  }
}
function building(x, y, w, h) {
  rect(x + 7, y + 9, w + 6, h + 6, "#0b132290", 4);
  rect(x - 2, y - 2, w + 4, h + 6, "#121f30", 3);
  rect(x, y, w, h, "#415069", 2);
  rect(x + 2, y + 2, w - 4, h - 4, "#263348");
  rect(
    x + 5,
    y + 5,
    w - 10,
    h - 10,
    pick(["#35445b", "#324156", "#2e3e55", "#39475e"]),
  );
  rect(x + 7, y + 8, w - 15, 4, "#25344966");
  for (let i = 8; i < w - 7; i += 10) {
    const c = pick(["#7a96b6", "#f0c489", "#557799", "#304765", "#273a55"]);
    rect(x + i, y + h + 1, 5, 1.6, c);
    if (rand() > 0.5) glow(x + i, y + h, 8, c + "50");
  }
  for (let i = 7; i < h - 6; i += 9)
    rect(x + w, y + i, 1.5, 5, pick(["#d4b88b", "#728eaa", "#416185"]));
  const a = x + w * 0.22,
    b = y + h * 0.32;
  rect(a + 3, b + 4, 28, 17, "#1c2b40");
  rect(a, b, 28, 17, "#526178", 1);
  for (const offset of [7, 21]) {
    dot(a + offset, b + 8, 5.6, "#24344b");
    dot(a + offset, b + 8, 4.4, "#384861");
    dot(a + offset, b + 8, 2, "#1c2c42");
    for (let j = -3; j < 4; j += 2)
      line(
        a + offset - 4,
        b + 8 + j,
        a + offset + 4,
        b + 8 + j,
        "#647284",
        0.5,
      );
  }
  if (w > 100) {
    rect(x + w - 40, y + 12, 30, h * 0.48, "#1e2b40", 2);
    for (let i = 16; i < h * 0.48 + 9; i += 5)
      rect(x + w - 37, y + i, 24, 3, "#3f5771");
    rect(x + 12, y + h - 20, w * 0.49, 8, "#253449");
    rect(x + 12, y + h - 20, w * 0.49 - 2, 6, "#46576c");
  }
}
function neighborhood() {
  // One quadrant, reflected around the two roads.
  rect(71, 71, 900, 600, "#536175", 30);
  rect(73, 73, 900, 600, "#37465b", 28);
  for (let j = 105; j < 800; j += 19) {
    line(j, 73, j, 96, "#2d3b50");
    line(73, j, 96, j, "#2d3b50");
  }
  rect(94, 94, 900, 600, "#202e3f", 15);
  rect(98, 98, 900, 600, "#1a3038", 12);
  rect(104, 105, 870, 500, "#243448", 8);
  let x = 124;
  while (x < 655) {
    let w = pick([88, 118, 137, 153]);
    const y = 119 + rand() * 20;
    building(x, y, w, 84 + rand() * 47);
    building(x, 271, w, 116);
    for (let j = x + 10; j < x + w; j += 27)
      tree(j + rand() * 10, 105 + rand() * 7, 9 + rand() * 8);
    for (let j = 149; j < 400; j += 39)
      tree(x - 16, j + rand() * 9, 10 + rand() * 8);
    x += w + 32;
  }
  tree(106, 104, 14);
  for (let i = 132; i < 600; i += 113) {
    for (const [a, b] of [
      [i, 79],
      [79, i],
    ]) {
      glow(a, b, 43, "#ffdb9330");
      glow(a, b, 13, "#ffd18a55");
      dot(a, b, 2.5, "#263449");
      dot(a, b, 1.5, "#ffeac8");
    }
  }
}
function street() {
  // Inbound traffic is on the left when looking toward the center from above.
  for (const x of [-2, 1]) rect(x, -800, 1.15, 688, "#e8bb65ba");
  for (const x of [-34, 34]) {
    for (let y = -132; y > -800; y -= 27) rect(x, y, 1.25, 14, "#d7deed88");
  }
  for (const x of [-68, 67]) rect(x, -800, 1, 704, "#b7c8db90");
  for (let x = -63; x < 65; x += 8) rect(x, -98, 4.5, 17, "#c2cddbc9", 0.6);
  rect(-67, -107, 64, 2.4, "#e4e9f0d0");
  for (const x of [-51, -17]) {
    for (const y of [-155, -322]) {
      rect(x - 1.3, y, 2.6, 15, "#c7d0ddae");
      ctx.fillStyle = "#c7d0ddae";
      ctx.beginPath();
      ctx.moveTo(x - 5, y + 12);
      ctx.lineTo(x, y + 21);
      ctx.lineTo(x + 5, y + 12);
      ctx.fill();
    }
  }
  for (const x of [-52, -17, 17, 52]) rect(x - 9, -800, 18, 687, "#070b1614");
}
function background(w, h) {
  seed = 701;
  bg = document.createElement("canvas");
  bg.width = w;
  bg.height = h;
  ctx = bg.getContext("2d");
  ctx.translate(w / 2, h * 0.48);
  ctx.scale(scale, scale);
  rect(-1100, -950, 2200, 1900, "#222d40");
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.scale(i % 2 ? -1 : 1, i < 2 ? 1 : -1);
    neighborhood();
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    street();
    ctx.rotate(Math.PI / 2);
  }
  const vignette = ctx.createRadialGradient(0, 0, 90, 0, 0, 550);
  vignette.addColorStop(0, "#0b173100");
  vignette.addColorStop(1, "#0611265c");
  rect(-1100, -900, 2200, 1800, vignette);
  ctx = canvas.getContext("2d");
}
function signal(light) {
  const colors = { green: "#36ffad", red: "#ff525d", amber: "#ffbc42" };
  const c = colors[light];
  rect(-69, -113, 66, 5, c + "22", 2);
  rect(-68, -111, 64, 1.3, c + "ac");
  rect(-87, -102, 13, 31, "#70839a", 6);
  rect(-86, -101, 11, 29, "#0b1321", 5);
  for (const [i, k] of ["red", "amber", "green"].entries()) {
    const y = -95 + 8.5 * i;
    dot(-80.5, y, 3.2, light === k ? c : "#2e3947");
    if (light === k) {
      glow(-80.5, y, 18, c + "88");
      dot(-81, y - 0.5, 1.8, "#ffffff77");
    }
  }
}
const colors = [
  "#5096fa",
  "#f5f6f8",
  "#ffba44",
  "#51ccc1",
  "#e8ecf9",
  "#f57267",
  "#9e92fa",
  "#c5d0e2",
  "#4786ff",
  "#fafcff",
];
function car(v, pos) {
  // The headway bound prevents cars sharing a lane from overlapping.
  if (pos < -760 || pos > 760) return;
  const x = -17 - 34 * v.lane,
    y = pos;
  const length = v.long ? 26 : 22;
  rect(x - 6.5, y - length / 2 + 1, 14, length + 2, "#070f1fbf", 4);
  rect(x - 6, y - length / 2, 12, length, v.color, 3);
  rect(x - 5, y - 7, 10, 14, "#142339", 2);
  rect(x - 4, y - 5, 8, 8, v.color, 1);
  rect(x - 4, y + 4, 8, 2, "#47657a", 1);
  rect(x - 5, y - length / 2 + 1, 10, 1, "#ffffff77", 0.5);
  for (const dx of [-4, 4]) {
    rect(x + dx - 1.3, y + length / 2 - 2, 2.6, 2, "#fffadc", 0.8);
    rect(x + dx - 1.5, y - length / 2, 3, 1.5, "#ff5e50", 0.5);
    glow(x + dx, y + length / 2 + 2, 10, "#fff3b744");
    glow(x + dx, y - length / 2 - 1, 7, "#ff3a3155");
  }
}
export function prepare(frames) {
  vehicles = [];
  for (let d = 0; d < 4; d++) {
    const list = [];
    let served = 0;
    frames.forEach((f, i) => {
      for (let j = 0; j < f[3 + d]; j++) {
        const id = list.length;
        list.push({
          lane: id % 2,
          enter: i + 1,
          exit: Infinity,
          color: colors[(id * 3 + d * 7 + 2) % 10],
          long: (id + d) % 6 === 0,
        });
      }
      if (f[7 + d]) list[served++].exit = i + 1;
    });
    vehicles.push(list);
  }
}
export function draw(t, frame) {
  const dpr = Math.min(2, window.devicePixelRatio || 1.5);
  const w = Math.round(canvas.clientWidth * dpr),
    h = Math.round(canvas.clientHeight * dpr);
  if (!w || !h) return;
  if (!bg || w !== canvas.width || h !== canvas.height) {
    canvas.width = w;
    canvas.height = h;
    scale = Math.max(w / 1000, h / 540, Math.min(h / 450, w / 745));
    background(w, h);
  }
  ctx.drawImage(bg, 0, 0);
  ctx.save();
  ctx.translate(w / 2, h * 0.48);
  ctx.scale(scale, scale);
  for (let d = 0; d < 4; d++) {
    ctx.save();
    ctx.rotate([0, Math.PI, Math.PI / 2, -Math.PI / 2][d]);
    signal(frame[0] === Math.floor(d / 2) ? frame[1] : "red");
    const front = [Infinity, Infinity];
    for (const v of vehicles[d]) {
      if (v.enter > t + 11) break;
      if (v.exit < t - 13) continue;
      const pos = Math.min(
        -121 + (t - v.enter) * 76,
        -121 + Math.max(0, t - v.exit) * 76,
        front[v.lane] - 29,
      );
      front[v.lane] = pos;
      car(v, pos);
    }
    ctx.restore();
  }
  ctx.restore();
}
