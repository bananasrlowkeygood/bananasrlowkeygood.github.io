import * as M from "./math.js";
import * as Foods from "./foods.js";
import * as store from "./store.js";
import { scan } from "./scan.js";
import { weightChart, calorieChart, short } from "./charts.js";

const $ = s => document.querySelector(s);
const view = $("#view"), sheet = $("#sheet"), toastEl = $("#toast");
const MEALS = ["breakfast", "lunch", "dinner", "snacks"];
const MACROS = [["p", "protein"], ["c", "carbs"], ["f", "fat"], ["fb", "fiber"]];
const HISTORY = 120; // days kept live; older ones load when opened

const S = { user: undefined, profile: undefined, weights: undefined, days: undefined, foods: {}, tab: "today", date: M.today(), range: 30 };
let stopWatch = null, seenToday = M.today();

const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const int = v => Math.round(v).toLocaleString("en-US");
const r1 = v => Math.round(v * 10) / 10;
const newId = () => crypto.randomUUID().slice(0, 13);
const list = date => Object.entries(S.days[date] || {}).map(([id, e]) => ({ ...e, id })).sort((a, b) => a.t - b.t);
const kcalByDay = () => Object.fromEntries(Object.keys(S.days).map(d => [d, M.sum(Object.values(S.days[d])).k]));
// "1.5", "1/2" or "1 1/2"
const number = t => {
  const m = /^\s*(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)\s*$/.exec(t);
  const v = m ? +(m[1] || 0) + m[2] / m[3] : parseFloat(String(t).replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? v : NaN;
};

/* ---- saving ---- */
let toastTimer;
function toast(text, undo) {
  toastEl.innerHTML = `<span>${esc(text)}</span>${undo ? "<button>undo</button>" : ""}`;
  if (undo) toastEl.querySelector("button").onclick = () => { toastEl.hidden = true; undo(); };
  // a modal dialog covers the page, so the message goes inside it while one is open
  (sheet.open ? sheet : document.body).append(toastEl);
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.hidden = true, 5000);
}
const save = promise => promise.catch(e => { console.error(e); toast(`not saved: ${e.code || e.message}`); });

function put(date, entries) {
  const day = { ...S.days[date] };
  for (const id in entries) entries[id] ? day[id] = entries[id] : delete day[id];
  S.days = { ...S.days, [date]: day };
  save(store.setEntries(date, entries));
  render();
}
const log = (date, items) => put(date, Object.fromEntries(items.map((e, i) => [newId(), { ...e, t: Date.now() + i }])));

function makeEntry(food, qty, unit, meal) {
  const g = qty * unit.g, e = { n: food.n, m: meal, q: qty, u: unit.l, food };
  if (food.b) e.b = food.b;
  for (const x of ["k", "p", "c", "f", "fb"]) e[x] = r1((food[x] || 0) * g / 100);
  return e;
}
const unitsOf = food => [...food.s, ...(food.ng ? [] : [{ l: "g", g: 1 }, { l: "oz", g: 28.35 }])];
const firstAmount = food => food.s.length ? [1, food.s[0]] : [100, { l: "g", g: 1 }];
const amount = e => e.u ? `${r1(e.q)} ${e.u}` : "";
const defaultMeal = () => { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snacks"; };

/* ---- pages ---- */
function render() {
  $("#tabs").hidden = !(S.user?.ok && S.profile);
  for (const b of $("#tabs").children) b.toggleAttribute("aria-current", b.dataset.tab === S.tab);
  if (S.user === undefined) return view.innerHTML = "";
  if (!S.user?.ok) return gate();
  if (S.profile === undefined || S.weights === undefined || !S.days) return view.innerHTML = `<p class="none">loading</p>`;
  if (!S.profile) return settings();
  ({ today: day, trends, settings })[S.tab]();
}

function gate() {
  view.innerHTML = `<div class="gate"><button class="signin" data-act="signin">
    <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
    ${S.user ? "switch account" : "sign in with Google"}</button>
    <p class="muted small" id="gate-msg">${S.user ? `${esc(S.user.email)} doesn't have access` : ""}</p></div>`;
}

const dateName = d => d === M.today() ? "today" : d === M.addDays(M.today(), -1) ? "yesterday"
  : new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short" }).toLowerCase() + " " + short(d);
const bar = (v, max) => `<div class="track ${v > max ? "over" : ""}"><i style="width:${Math.min(100, max ? v / max * 100 : 0)}%"></i></div>`;

function day() {
  const { date } = S, items = list(date), t = M.sum(items), kcal = kcalByDay(), plan = M.plan(S.profile, S.weights, kcal, date);
  const left = plan.target - Math.round(t.k), yesterday = list(M.addDays(date, -1)), monday = M.weekStart(date);
  const week = Array.from({ length: 7 }, (_, i) => M.addDays(monday, i)), now = M.today();
  const line = M.trend(S.weights).filter(p => p.d <= date).at(-1);
  view.innerHTML = `
    <div class="row dates"><button data-act="day" data-by="-1" aria-label="previous day">‹</button><h1>${dateName(date)}</h1>
      <button data-act="day" data-by="1" aria-label="next day" ${date >= now ? "disabled" : ""}>›</button></div>
    <section class="card">
      <div class="left ${left < 0 ? "over" : ""}"><div class="num">${int(Math.abs(left))}</div>
        <div class="muted">${left < 0 ? "calories over" : "calories left"}</div></div>
      ${bar(t.k, plan.target)}
      <div class="row small muted" style="margin-top:5px"><span><span class="num">${int(t.k)}</span> eaten</span><span>target <span class="num">${int(plan.target)}</span></span></div>
      <div class="macros">${MACROS.map(([x, name]) => `<div>${name}<div class="track"><i style="width:${Math.min(100, plan[x] ? t[x] / plan[x] * 100 : 0)}%"></i></div><span class="num">${int(t[x])}/${plan[x]} g</span></div>`).join("")}</div>
    </section>
    <section class="card week">${week.map((d, i) => {
      const v = kcal[d] || 0;
      return `<button data-act="goto" data-date="${d}" ${d === date ? "aria-current=true" : ""} ${d > now ? "disabled" : ""} aria-label="${dateName(d)}, ${int(v)} calories">
        <span class="well ${v > plan.target ? "over" : ""}"><i style="height:${Math.min(100, v / plan.target * 100)}%"></i></span>${"mtwtfss"[i]}</button>`;
    }).join("")}</section>
    <section class="card row weigh"><h2>weight</h2><span class="muted small">${line ? `trend <span class="num">${line.t.toFixed(1)}</span>` : ""}</span>
      <label style="grid-auto-flow:column;align-items:center"><input id="weight" inputmode="decimal" aria-label="weight in pounds" value="${S.weights[date] ?? ""}">lb</label></section>
    ${MEALS.map(m => {
      const own = items.filter(e => e.m === m);
      return `<section class="card meal"><div class="row"><h2>${m}</h2>
        <span class="row">${own.length > 1 ? `<button class="link" data-act="save-meal" data-meal="${m}">save meal</button>` : ""}
        ${!own.length && yesterday.some(e => e.m === m) ? `<button class="link" data-act="copy" data-meal="${m}">copy yesterday</button>` : ""}
        ${own.length ? `<span class="num">${int(M.sum(own).k)}</span>` : ""}
        <button class="plus" data-act="add" data-meal="${m}" aria-label="add to ${m}">+</button></span></div>
        ${own.map(e => `<div class="item"><button class="main" data-act="edit" data-id="${esc(e.id)}"><span>${esc(e.n)}<span class="sub">${esc([e.b, amount(e)].filter(Boolean).join(", "))}</span></span><span class="num">${int(e.k)}</span></button></div>`).join("")}
      </section>`;
    }).join("")}`;
}

function trends() {
  const now = M.today(), from = M.addDays(now, 1 - S.range), kcal = kcalByDay(), plan = M.plan(S.profile, S.weights, kcal, now);
  const line = M.trend(S.weights), last = line.at(-1), s = M.slope(S.weights, M.addDays(now, -28), now);
  const logged = Object.keys(kcal).filter(d => d >= from && d < now && kcal[d] > 0);
  const mean = x => logged.length ? int(logged.reduce((a, d) => a + M.sum(Object.values(S.days[d]))[x], 0) / logged.length) : "–";
  const toGoal = last ? Math.max(0, last.t - S.profile.goal) : null;
  const perWeek = s ? -s.perDay * 7 : plan.perWeek; // measured once there is enough data, planned before that
  const weeks = toGoal && perWeek > 0.1 ? toGoal / perWeek : null;
  const stat = (v, name) => `<div><b class="num">${v}</b><span>${name}</span></div>`;
  view.innerHTML = `
    <section class="card stats">
      ${stat(last ? last.t.toFixed(1) : "–", "trend weight, lb")}
      ${stat(s ? `${s.perDay > 0 ? "+" : "−"}${Math.abs(s.perDay * 7).toFixed(1)}` : "–", "lb per week")}
      ${stat(toGoal === null ? "–" : toGoal.toFixed(1), "lb to goal")}
      ${stat(int(plan.burn), plan.trust ? "burned per day, from your log" : "burned per day, estimated")}
      ${stat(int(plan.target), plan.atFloor ? "daily target, at the minimum" : "daily target")}
      ${stat(toGoal === 0 ? "reached" : weeks && weeks < 260 ? new Date(Date.now() + weeks * 7 * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toLowerCase() : "–", s ? "goal date at this rate" : "goal date, planned")}
    </section>
    <section class="card"><div class="row"><h2>weight</h2><div class="seg">${[30, 90].map(n => `<button data-act="range" data-n="${n}" aria-pressed="${S.range === n}">${n} days</button>`).join("")}</div></div><div class="chart" id="c-weight"></div></section>
    <section class="card"><h2>calories</h2><div class="chart" id="c-kcal"></div></section>
    <section class="card"><h2>daily average</h2><div class="totals" style="margin-top:10px">${[["k", "calories"], ...MACROS].map(([x, n]) => `<div><span class="num">${mean(x)}</span>${n}</div>`).join("")}</div></section>`;
  weightChart($("#c-weight"), line, S.profile.goal, from, now);
  const cache = {};
  calorieChart($("#c-kcal"), kcal, d => cache[M.weekStart(d)] ??= M.plan(S.profile, S.weights, kcal, d).target, from, now);
}

const options = (pairs, value) => pairs.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("");
function settings() {
  const p = S.profile || {}, first = !S.profile;
  view.innerHTML = `<form class="card" id="settings">
    <h2>${first ? "set up" : "settings"}</h2>
    <div class="fields">
      <label>sex<select name="sex" required>${options([["", ""], ["male", "male"], ["female", "female"]], p.sex ?? "")}</select></label>
      <label>birth year<input name="born" inputmode="numeric" required value="${p.born ?? ""}"></label>
      <label>height, ft and in<span class="pair"><input name="ft" inputmode="numeric" aria-label="feet" required value="${p.height ? Math.floor(p.height / 12) : ""}"><input name="in" inputmode="decimal" aria-label="inches" required value="${p.height ? p.height % 12 : ""}"></span></label>
      ${first ? `<label>current weight, lb<input name="weight" inputmode="decimal" required></label>` : `<label>protein, g per day<input name="protein" inputmode="numeric" placeholder="${Math.round(0.8 * p.goal)}" value="${p.protein ?? ""}"></label>`}
      <label>goal weight, lb<input name="goal" inputmode="decimal" required value="${p.goal ?? ""}"></label>
      <label>pace, lb per week<select name="pace">${options([[0.5, "0.5"], [1, "1"], [1.5, "1.5"], [2, "2"]], p.pace ?? 1)}</select></label>
      <label class="wide">activity<select name="activity">${options([[1.2, "mostly sitting"], [1.375, "light, 1 to 3 workouts a week"], [1.55, "moderate, 3 to 5 workouts a week"], [1.725, "heavy, 6 to 7 workouts a week"]], p.activity ?? 1.375)}</select></label>
    </div>
    <p class="error" id="form-error" hidden></p>
    <button class="btn">${first ? "start" : "save"}</button></form>
    ${first ? "" : `<section class="card"><h2>saved foods and meals</h2>${Object.entries(S.foods).sort((a, b) => a[1].n.localeCompare(b[1].n)).map(([id, f]) =>
      `<div class="item"><span class="main"><span>${esc(f.n)}<span class="sub">${f.items ? "meal" : esc(f.b || "food")}</span></span></span><button class="link" data-act="forget" data-id="${esc(id)}">delete</button></div>`).join("") || `<p class="none">none yet</p>`}</section>
    <section class="card row"><button class="link" data-act="export">export csv</button><button class="link" data-act="signout">sign out</button></section>
    <p class="muted small" style="text-align:center">food data from USDA FoodData Central and <a class="link" href="https://world.openfoodfacts.org">Open Food Facts</a></p>`}`;
}

function saveSettings(form) {
  const v = Object.fromEntries(new FormData(form)), year = +M.today().slice(0, 4);
  const p = { sex: v.sex, born: number(v.born), height: number(v.ft) * 12 + number(v.in), goal: number(v.goal), pace: +v.pace, activity: +v.activity };
  const lb = v.weight === undefined ? null : number(v.weight);
  if (v.protein) p.protein = number(v.protein);
  const bad = !p.sex ? "pick a sex; the calorie formula needs it"
    : !(p.born > year - 100 && p.born <= year - 18) ? "check the birth year; this is for adults"
    : !(p.height >= 48 && p.height < 90) ? "check the height"
    : lb !== null && !(lb >= 70 && lb <= 800) ? "check the current weight"
    : !(p.goal >= M.lowestGoal(p.height)) ? `the lowest healthy goal for this height is ${M.lowestGoal(p.height)} lb`
    : p.goal > 800 ? "check the goal weight"
    : v.protein && !(p.protein >= 20 && p.protein <= 400) ? "check the protein" : null;
  $("#form-error").hidden = !bad;
  if (bad) return $("#form-error").textContent = bad;
  p.start = lb ?? S.profile.start;
  S.profile = p;
  save(store.saveProfile(p));
  if (lb !== null) { S.weights = { ...S.weights, [M.today()]: lb }; save(store.setWeight(M.today(), lb)); }
  S.tab = "today";
  render();
  toast("saved");
}

/* ---- the add sheet ---- */
let ctx = null, stopScan = null, packaged = null; // ctx: { date, meal, rows }
const openSheet = html => { stopScan?.(); stopScan = null; sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
const head = (title, back) => `<div class="row head"><h2>${esc(title)}</h2><button class="close" data-act="${back ? "back" : "close"}" aria-label="${back ? "back" : "close"}">${back ? "‹" : "×"}</button></div>`;
sheet.addEventListener("close", () => { stopScan?.(); stopScan = null; packaged?.abort(); document.body.append(toastEl); sheet.innerHTML = ""; });
sheet.addEventListener("click", e => { if (e.target === sheet) sheet.close(); });

function recents() {
  const seen = new Map();
  for (const d of Object.keys(S.days).sort().reverse()) for (const e of list(d).reverse()) {
    const key = `${e.n}|${e.b || ""}`;
    seen.has(key) ? seen.get(key).times++ : seen.set(key, { e, times: 1 });
  }
  // the last few things eaten first, then whatever is eaten most
  const all = [...seen.values()];
  return [...all.slice(0, 8), ...all.slice(8).sort((a, b) => b.times - a.times)].map(x => x.e);
}

function adder(query = "") {
  openSheet(`${head("add to " + ctx.meal)}
    <input id="q" type="search" placeholder="search foods" aria-label="search foods" autocomplete="off" value="${esc(query)}">
    <div class="tools"><button class="link" data-act="scan">scan barcode</button><button class="link" data-act="quick">quick add</button><button class="link" data-act="create">create food</button></div>
    <div id="near"></div><div id="far"></div>`);
  $("#q").focus();
  Foods.load().catch(() => toast("food list didn't load"));
  results();
}

// Rows are kept in ctx.rows; the buttons carry their index.
function rows(title, items) {
  if (!items.length) return "";
  return `<div class="group">${title}</div>` + items.map(x => {
    const i = ctx.rows.push(x) - 1;
    const k = x.items ? M.sum(x.items).k : x.entry ? x.entry.k : x.food.k * firstAmount(x.food)[0] * firstAmount(x.food)[1].g / 100;
    const sub = x.items ? x.items.map(e => e.n).join(", ") : x.entry ? [x.entry.b, amount(x.entry)].filter(Boolean).join(", ")
      : [x.food.b, `${firstAmount(x.food)[0]} ${firstAmount(x.food)[1].l}`].filter(Boolean).join(", ");
    return `<div class="item"><button class="main" data-act="${x.items ? "log" : "pick"}" data-i="${i}"><span>${esc(x.n)}<span class="sub">${esc(sub)}</span></span><span class="num">${int(k)}</span></button>
      <button class="plus" data-act="log" data-i="${i}" aria-label="add ${esc(x.n)}">+</button></div>`;
  }).join("");
}
const asRow = food => ({ n: food.n, food });
let farTimer;
async function results() {
  const q = $("#q").value.trim(), mine = Object.values(S.foods);
  clearTimeout(farTimer); packaged?.abort();
  ctx.rows = [];
  $("#far").innerHTML = "";
  const past = recents().map(e => ({ n: e.n, entry: e, food: e.food }));
  if (!q) {
    $("#near").innerHTML = rows("meals", mine.filter(f => f.items)) + rows("recent", past.slice(0, 25)) + rows("my foods", mine.filter(f => !f.items).map(asRow));
    return;
  }
  const own = Foods.match(q, [...mine.map(f => ({ ...Foods.withWords(f), food: f.items ? f : asRow(f) })), ...past.map(r => ({ ...Foods.withWords(r.entry), food: r }))], 8);
  const dedupe = own.filter((r, i) => own.findIndex(x => x.n === r.n && (x.food?.b || "") === (r.food?.b || "")) === i);
  const usda = await Foods.load().catch(() => []);
  if ($("#q")?.value.trim() !== q) return;
  ctx.rows = [];
  $("#near").innerHTML = rows("yours", dedupe) + rows("foods", Foods.match(q, usda, 20).map(asRow));
  if (q.length < 3) return;
  farTimer = setTimeout(async () => {
    const ask = packaged = new AbortController();
    $("#far").innerHTML = `<div class="group">packaged</div><p class="none">searching</p>`;
    let html;
    try { html = rows("packaged", (await Foods.searchPackaged(q, ask.signal)).map(asRow)) || `<div class="group">packaged</div><p class="none">no matches</p>`; }
    catch { html = `<div class="group">packaged</div><p class="none">search unavailable</p>`; }
    if (!ask.signal.aborted && $("#far")) $("#far").innerHTML = html;
  }, 600);
}

// Amount picker, for a new food or an entry being edited.
function detail(food, was, editing) {
  const units = unitsOf(food);
  let [q, unit] = firstAmount(food);
  if (was) { q = was.q; unit = units.find(u => u.l === was.u) || unit; }
  const ui = Math.max(0, units.findIndex(u => u.l === unit.l));
  ctx.detail = { food, units, editing };
  openSheet(`${head(food.n, !editing)}${food.b ? `<p class="muted small" style="margin:-8px 0 10px">${esc(food.b)}</p>` : ""}<form id="amount">
    <div class="fields"><label>amount<input name="q" inputmode="text" autocomplete="off" value="${r1(q)}"></label>
      <label>unit<select name="u">${options(units.map((u, i) => [i, u.l === "g" || u.l === "oz" || food.ng ? u.l : `${u.l} (${r1(u.g)} g)`]), ui)}</select></label>
      <label class="wide">meal<select name="m">${options(MEALS.map(m => [m, m]), editing?.m || ctx.meal)}</select></label></div>
    <div class="totals" id="totals"></div>
    <div class="row">${editing ? `<button type="button" class="btn quiet" data-act="remove">delete</button>` : "<span></span>"}<button class="btn" id="ok">${editing ? "save" : "add"}</button></div></form>`);
  totals();
  const input = sheet.querySelector("[name=q]"); input.focus(); input.select();
}
function readAmount() {
  const f = $("#amount"), q = number(f.q.value);
  return q > 0 ? makeEntry(ctx.detail.food, q, ctx.detail.units[f.u.value], f.m.value) : null;
}
function totals() {
  const e = readAmount();
  $("#ok").disabled = !e;
  $("#totals").innerHTML = [["k", "calories"], ...MACROS].map(([x, n]) => `<div><span class="num">${e ? int(e[x]) : "–"}</span>${n}</div>`).join("");
}

// Typed numbers: a quick add (one entry) or a new saved food.
function typed(kind, was = {}) {
  ctx.typed = { kind, was };
  const num = (x, n, need) => `<label>${n}<input name="${x}" inputmode="decimal" autocomplete="off" ${need ? "required" : ""} value="${was[x] ?? ""}"></label>`;
  openSheet(`${head(kind === "food" ? "create food" : was.id ? was.n : "quick add", !was.id)}<form id="typed">
    <div class="fields"><label class="wide">name<input name="n" autocomplete="off" maxlength="120" ${kind === "food" ? "required" : ""} value="${esc(was.n ?? "")}"></label>
      ${kind === "food" ? `<label>serving<input name="l" autocomplete="off" maxlength="40" value="serving"></label><label>serving weight, g<input name="g" inputmode="decimal" autocomplete="off"></label>` : ""}
      ${num("k", "calories", true)}${num("p", "protein, g")}${num("c", "carbs, g")}${num("f", "fat, g")}${num("fb", "fiber, g")}
      ${kind === "food" ? "" : `<label>meal<select name="m">${options(MEALS.map(m => [m, m]), was.m || ctx.meal)}</select></label>`}</div>
    <p class="error" id="typed-error" hidden></p>
    <div class="row">${was.id ? `<button type="button" class="btn quiet" data-act="remove">delete</button>` : "<span></span>"}<button class="btn">${kind === "food" || was.id ? "save" : "add"}</button></div></form>`);
  if (kind === "food" && !was.n) sheet.querySelector("[name=n]").focus(); else sheet.querySelector("[name=k]").focus();
}
function saveTyped(form) {
  const v = Object.fromEntries(new FormData(form)), { kind, was } = ctx.typed, e = {};
  for (const x of ["k", "p", "c", "f", "fb"]) e[x] = v[x].trim() ? number(v[x]) : 0;
  const g = v.g?.trim() ? number(v.g) : 0;
  if (Object.values(e).some(Number.isNaN) || Number.isNaN(g) || e.k > 10000) {
    $("#typed-error").textContent = "check the numbers"; $("#typed-error").hidden = false; return;
  }
  if (kind === "quick") {
    const entry = { ...e, n: v.n.trim() || "quick add", m: v.m, q: 1, u: "", t: was.t || Date.now() };
    sheet.close();
    return put(ctx.date, { [was.id || newId()]: entry });
  }
  // Without a serving weight the serving counts as 100 g, and gram units stay hidden.
  const per = g || 100, food = { n: v.n.trim(), s: [{ l: v.l.trim().replace(/^1 /, "") || "serving", g: per }] };
  for (const x in e) food[x] = e[x] * 100 / per;
  if (!g) food.ng = true;
  if (was.code) food.code = was.code;
  const id = newId();
  S.foods = { ...S.foods, [id]: food };
  save(store.saveFood(id, food));
  detail(food);
}

function scanner() {
  openSheet(`${head("scan barcode", true)}<video playsinline muted></video><form id="code"><div class="row"><input name="code" inputmode="numeric" placeholder="barcode number" aria-label="barcode number" autocomplete="off"><button class="btn">look up</button></div><p class="error" id="scan-error" hidden></p></form>`);
  stopScan = scan(sheet.querySelector("video"), barcode, e => {
    const v = sheet.querySelector("video"); if (v) v.hidden = true;
    scanError(e.name === "NotAllowedError" ? "camera access is off for this site" : e.name === "NotFoundError" ? "no camera found" : "the camera didn't start");
  });
}
const scanError = t => { const p = $("#scan-error"); if (p) { p.textContent = t; p.hidden = false; } };
async function barcode(text) {
  const code = Foods.barcode(text), form = $("#code");
  if (!/[1-9]/.test(code)) return scanError("type the digits under the barcode");
  const mine = Object.values(S.foods).find(f => f.code === code);
  if (mine) return detail(mine);
  const button = form.querySelector("button"); button.disabled = true;
  try {
    const { food, name } = await Foods.lookup(code);
    if (!form.isConnected) return;
    if (food) return detail(food);
    typed("food", { code, n: name || "" });
    toast(name ? "no nutrition facts listed, enter them from the label" : "not in the database, enter it from the label");
  } catch { if (form.isConnected) { button.disabled = false; scanError("lookup failed, check the connection"); } }
}

function nameMeal(meal) {
  ctx = { date: S.date, meal, rows: [] };
  openSheet(`${head("save meal")}<form id="name-meal"><label>name<input name="n" required maxlength="80" autocomplete="off"></label><div class="row"><span></span><button class="btn">save</button></div></form>`);
  sheet.querySelector("input").focus();
}

async function exportCSV() {
  try {
    const days = await store.loadAllDays();
    // a leading = + - @ would run as a formula in a spreadsheet
    const cell = v => typeof v === "number" ? v : `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const out = [["date", "meal", "food", "brand", "amount", "calories", "protein", "carbs", "fat", "fiber", "weight"]];
    for (const d of [...new Set([...Object.keys(days), ...Object.keys(S.weights)])].sort()) {
      if (S.weights[d]) out.push([d, "", "", "", "", "", "", "", "", "", S.weights[d]]);
      for (const e of Object.values(days[d] || {}).sort((a, b) => a.t - b.t)) out.push([d, e.m, e.n, e.b, amount(e), e.k, e.p, e.c, e.f, e.fb, ""]);
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([out.map(r => r.map(v => v === "" ? "" : cell(v)).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `calories-${M.today()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { toast(`export failed: ${e.code || e.message}`); }
}

async function goto(date) {
  if (date > M.today()) return;
  for (const d of [date, M.addDays(date, -1)]) // older than the live window
    if (d < M.addDays(M.today(), -HISTORY) && !S.days[d]) {
      try { const entries = await store.loadDay(d); S.days = { [d]: entries, ...S.days }; }
      catch { return toast("that day didn't load"); }
    }
  S.date = date;
  render();
}

/* ---- events ---- */
const ACTIONS = {
  signin: () => store.signIn().catch(e => {
    if (e.code !== "auth/cancelled-popup-request") $("#gate-msg").textContent = (e.code || "sign-in failed").replace("auth/", "").replace(/-/g, " ");
  }),
  signout: () => store.signOut(),
  tab: b => { S.tab = b.dataset.tab; render(); scrollTo(0, 0); },
  range: b => { S.range = +b.dataset.n; render(); },
  day: b => goto(M.addDays(S.date, +b.dataset.by)),
  goto: b => goto(b.dataset.date),
  add: b => { ctx = { date: S.date, meal: b.dataset.meal, rows: [] }; adder(); },
  close: () => sheet.close(),
  back: () => adder(),
  scan: scanner,
  quick: () => typed("quick"),
  create: () => typed("food"),
  pick: b => { const r = ctx.rows[b.dataset.i]; r.food ? detail(r.food, r.entry) : typed("quick", { ...r.entry, id: undefined, t: undefined, m: ctx.meal }); },
  log: b => {
    const r = ctx.rows[b.dataset.i];
    const items = r.items || [r.entry || makeEntry(r.food, ...firstAmount(r.food), ctx.meal)];
    log(ctx.date, items.map(({ id, ...e }) => ({ ...e, m: ctx.meal })));
    toast(`added ${r.n}`);
  },
  edit: b => {
    const e = list(S.date).find(x => x.id === b.dataset.id);
    ctx = { date: S.date, meal: e.m, rows: [], editId: e.id };
    e.food ? detail(e.food, e, e) : typed("quick", e);
  },
  remove: () => {
    const { date, editId } = ctx, { [editId]: gone } = S.days[date];
    sheet.close();
    put(date, { [editId]: null });
    toast(`deleted ${gone.n}`, () => put(date, { [editId]: gone }));
  },
  copy: b => log(S.date, list(M.addDays(S.date, -1)).filter(e => e.m === b.dataset.meal).map(({ id, ...e }) => e)),
  "save-meal": b => nameMeal(b.dataset.meal),
  forget: b => {
    const id = b.dataset.id, { [id]: gone, ...rest } = S.foods;
    S.foods = rest; save(store.saveFood(id, null)); render();
    toast(`deleted ${gone.n}`, () => { S.foods = { ...S.foods, [id]: gone }; save(store.saveFood(id, gone)); render(); });
  },
  export: exportCSV,
};
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b && !b.disabled) ACTIONS[b.dataset.act](b); });
document.addEventListener("input", e => { if (e.target.id === "q") results(); if (e.target.closest("#amount")) totals(); });
document.addEventListener("change", e => {
  if (e.target.id !== "weight") return;
  const t = e.target.value.trim(), lb = t ? r1(number(t)) : null;
  if (t && !(lb >= 70 && lb <= 800)) { e.target.value = S.weights[S.date] ?? ""; return toast("check the weight"); }
  const { [S.date]: _, ...rest } = S.weights;
  S.weights = lb ? { ...rest, [S.date]: lb } : rest;
  save(store.setWeight(S.date, lb));
  render();
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.id === "weight") e.target.blur();
  if (e.key === "/" && !sheet.open && S.profile && S.tab === "today" && !e.target.closest("input, select")) {
    e.preventDefault(); ctx = { date: S.date, meal: defaultMeal(), rows: [] }; adder();
  }
});
document.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "settings") saveSettings(f);
  if (f.id === "typed") saveTyped(f);
  if (f.id === "code") barcode(f.code.value);
  if (f.id === "amount") {
    const entry = readAmount(), old = ctx.detail.editing;
    if (!entry) return;
    sheet.close();
    old ? put(ctx.date, { [old.id]: { ...entry, t: old.t } }) : log(ctx.date, [entry]);
  }
  if (f.id === "name-meal") {
    const id = newId(), meal = { n: f.n.value.trim(), items: list(ctx.date).filter(x => x.m === ctx.meal).map(({ id, t, ...x }) => x) };
    if (!meal.n) return;
    S.foods = { ...S.foods, [id]: meal };
    save(store.saveFood(id, meal));
    sheet.close();
    toast(`saved ${meal.n}`);
  }
});
// A page left open past midnight moves on to the new day.
document.addEventListener("visibilitychange", () => {
  if (document.hidden || seenToday === M.today()) return;
  if (S.date === seenToday && !sheet.open) S.date = M.today();
  seenToday = M.today();
  render();
});
let resizeTimer;
addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => S.tab === "trends" && S.profile && render(), 150); });

store.onUser(user => {
  stopWatch?.(); stopWatch = null;
  Object.assign(S, { user, profile: undefined, weights: undefined, days: undefined, foods: {}, tab: "today", date: M.today() });
  if (sheet.open) sheet.close();
  if (user?.ok) stopWatch = store.watch(M.addDays(M.today(), -HISTORY), (part, value) => {
    S[part] = part === "profile" ? value : part === "days" ? { ...S.days, ...value } : value || {};
    // don't redraw under someone typing a weight or filling in settings
    if (!view.contains(document.activeElement) || !document.activeElement.matches("input, select")) render();
  }, e => { console.error(e); toast(`sync stopped: ${e.code || e.message}`); });
  render();
});
