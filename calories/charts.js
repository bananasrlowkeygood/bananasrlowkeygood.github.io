// Two small SVG charts, one series each, with a hover readout.
import { addDays, daysBetween } from "./math.js";
const H = 190, L = 40, R = 10, T = 12, B = 22;
export const short = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;

function frame(el, from, to, lo, hi, step) {
  const W = Math.max(280, el.clientWidth), n = daysBetween(from, to);
  const x = d => L + (daysBetween(from, d) + 0.5) / (n + 1) * (W - L - R);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let s = "";
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
    s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${v.toLocaleString("en-US")}</text>`;
  const every = Math.ceil((n + 1) / 5);
  for (let i = 0; i <= n; i += every) s += `<text x="${x(addDays(from, i))}" y="${H - 5}" text-anchor="middle">${short(addDays(from, i))}</text>`;
  return { W, n, x, y, s };
}

function mount(el, f, from, body, label, read) {
  el.innerHTML = `<svg width="${f.W}" height="${H}" viewBox="0 0 ${f.W} ${H}" role="img" aria-label="${label}">${f.s}${body}<line class="cross" y1="${T}" y2="${H - B}" hidden/></svg><div class="tip" hidden></div>`;
  const svg = el.firstChild, tip = el.lastChild, cross = svg.querySelector(".cross");
  const show = on => { tip.hidden = !on; cross.toggleAttribute("hidden", !on); };
  svg.onpointermove = svg.onpointerdown = e => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const i = Math.max(0, Math.min(f.n, Math.round((px - L) / (f.W - L - R) * (f.n + 1) - 0.5)));
    const d = addDays(from, i), text = read(d);
    show(!!text);
    if (!text) return;
    tip.textContent = `${short(d)}: ${text}`;
    cross.setAttribute("x1", f.x(d)); cross.setAttribute("x2", f.x(d));
    tip.style.left = Math.max(0, Math.min(f.W - tip.offsetWidth, f.x(d) - tip.offsetWidth / 2)) + "px";
  };
  svg.onpointerleave = () => show(false);
}

export function weightChart(el, line, goal, from, to) {
  const pts = line.filter(p => p.d >= from && p.d <= to);
  if (!pts.length) { el.innerHTML = `<p class="none">no weigh-ins yet</p>`; return; }
  const vals = pts.flatMap(p => [p.w, p.t]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (goal >= lo - 15 && goal <= hi + 15) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  lo -= 1; hi += 1;
  const step = [1, 2, 5, 10, 20, 50].find(s => (hi - lo) / s <= 5) || 100;
  const f = frame(el, from, to, lo, hi, step), by = Object.fromEntries(pts.map(p => [p.d, p]));
  const body = (goal >= lo && goal <= hi ? `<line class="goal" x1="${L}" x2="${f.W - R}" y1="${f.y(goal)}" y2="${f.y(goal)}"/><text x="${f.W - R}" y="${f.y(goal) - 5}" text-anchor="end">goal</text>` : "")
    + pts.map(p => `<circle class="raw" cx="${f.x(p.d)}" cy="${f.y(p.w)}" r="3"/>`).join("")
    + `<polyline class="line" points="${pts.map(p => `${f.x(p.d)},${f.y(p.t)}`).join(" ")}"/>`;
  mount(el, f, from, body, "weight over time", d => by[d] && `${by[d].w} lb, trend ${by[d].t.toFixed(1)}`);
}

export function calorieChart(el, kcal, targetOn, from, to) {
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  if (!days.some(d => kcal[d])) { el.innerHTML = `<p class="none">nothing logged yet</p>`; return; }
  const targets = days.map(targetOn), hi = Math.max(...targets, ...days.map(d => kcal[d] || 0)) * 1.05;
  const f = frame(el, from, to, 0, hi, [250, 500, 1000, 2000].find(s => hi / s <= 5) || 5000);
  const slot = (f.W - L - R) / days.length, w = Math.min(18, Math.max(1.5, slot - 2)), y0 = f.y(0);
  const bars = days.map(d => {
    if (!kcal[d]) return "";
    const h = y0 - f.y(kcal[d]), r = Math.min(4, w / 2, h), x = f.x(d) - w / 2;
    return `<path class="bar" d="M${x} ${y0}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
  }).join("");
  const step = days.map((d, i) => `${i ? "L" : "M"}${f.x(d) - slot / 2} ${f.y(targets[i])}H${f.x(d) + slot / 2}`).join("");
  mount(el, f, from, `${bars}<path class="goal" d="${step}"/>`, "calories by day, with the daily target as a dashed line",
    d => kcal[d] ? `${Math.round(kcal[d]).toLocaleString("en-US")} of ${targetOn(d).toLocaleString("en-US")}` : null);
}
