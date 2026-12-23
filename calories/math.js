// Dates, weight trend and the adaptive calorie target. No page or network code in here.
const DAY = 86400000;
const utc = d => Date.parse(d + "T00:00:00Z");
export const addDays = (d, n) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const weekStart = d => addDays(d, -((new Date(utc(d)).getUTCDay() + 6) % 7)); // Monday
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

const KCAL_PER_LB = 3500;
export const FLOOR = { male: 1500, female: 1200 };

export function sum(entries) {
  const t = { k: 0, p: 0, c: 0, f: 0, fb: 0 };
  for (const e of entries) for (const x in t) t[x] += e[x] || 0;
  return t;
}

// Smoothed weight: each day closes 10% of the gap between the trend and the scale.
export function trend(weights) {
  let t = null, prev = null;
  return Object.keys(weights).sort().map(d => {
    const w = weights[d];
    t = t === null ? w : t + (w - t) * (1 - 0.9 ** daysBetween(prev, d));
    prev = d;
    return { d, w, t };
  });
}

// Least-squares slope in lb per day; null with too few weigh-ins to mean anything.
export function slope(weights, from, to) {
  const pts = Object.keys(weights).filter(d => d >= from && d <= to).sort().map(d => [daysBetween(from, d), weights[d]]);
  if (pts.length < 4 || pts.at(-1)[0] - pts[0][0] < 10) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const perDay = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return { perDay, span: pts.at(-1)[0] - pts[0][0] };
}

export function bmr(profile, lb, date) {
  const age = +date.slice(0, 4) - profile.born;
  return 10 * lb * 0.45359237 + 6.25 * profile.height * 2.54 - 5 * age + (profile.sex === "male" ? 5 : -161); // Mifflin-St Jeor
}

export const lowestGoal = heightIn => Math.ceil(18.5 * heightIn ** 2 / 703); // BMI 18.5

// The plan for any date. It only uses data from before that week's Monday, so a target holds still
// all week and past targets stay what they were. `kcal` maps date -> calories eaten.
export function plan(profile, weights, kcal, date) {
  const asOf = weekStart(date), from = addDays(asOf, -28), to = addDays(asOf, -1);
  const line = trend(weights);
  const lb = (line.filter(p => p.d < asOf).at(-1) || line[0] || {}).t ?? profile.start;
  const base = bmr(profile, lb, date), formula = base * profile.activity;

  // Intake minus weight change = calories burned. Days logged under half of BMR are taken as incomplete.
  const eaten = Object.keys(kcal).filter(d => d >= from && d <= to && kcal[d] >= base / 2).map(d => kcal[d]);
  const s = slope(weights, from, to);
  let burn = formula, trust = 0;
  if (s && eaten.length >= 10) {
    const measured = eaten.reduce((a, b) => a + b, 0) / eaten.length - s.perDay * KCAL_PER_LB;
    trust = Math.min(1, eaten.length / 21, s.span / 21);
    burn = formula + trust * (Math.max(formula * 0.65, Math.min(formula * 1.35, measured)) - formula);
  }

  const pace = lb <= profile.goal ? 0 : Math.min(profile.pace, lb * 0.01);
  const floor = FLOOR[profile.sex];
  const target = Math.round((pace ? Math.max(floor, burn - pace * KCAL_PER_LB / 7) : burn) / 10) * 10;
  const p = profile.protein || Math.round(0.8 * profile.goal);
  const f = Math.round(target * 0.3 / 9);
  return {
    target, burn: Math.round(burn / 10) * 10, trust, lb, atFloor: pace > 0 && target === floor,
    perWeek: pace ? Math.max(0, (burn - target) * 7 / KCAL_PER_LB) : 0,
    p, f, c: Math.max(0, Math.round((target - p * 4 - f * 9) / 4)), fb: Math.round(target * 0.014),
  };
}
