// Food lookup: USDA survey foods (bundled), and packaged foods from Open Food Facts.
// A food is { n name, b brand, k p c f fb per 100 g, s: [{ l label, g grams }], ng: no gram weight known, code }.
const PLAIN = /\b(NFS|NS as to|raw|plain|brewed|no added fat|skin not eaten|whole milk)\b/; // the ordinary version of a food
let usda = null;
export async function load() {
  usda ??= fetch("foods.json").then(r => { if (!r.ok) throw new Error("foods.json " + r.status); return r.json(); })
    .then(rows => rows.map(([n, k, p, c, f, fb, s]) => ({
      food: { n, k, p, c, f, fb, s: s.map(([l, g]) => ({ l: l.replace(/^1 /, ""), g })) }, words: words(n), head: words(n.split(",")[0]).length, plain: PLAIN.test(n),
    }))).catch(e => { usda = null; throw e; });
  return usda;
}

const words = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9%]+/).filter(Boolean)
  .map(w => w.length > 3 ? w.replace(/(?<=[^s])s$/, "") : w);

function score(q, { words: w, head, plain }) {
  let s = 0;
  for (const t of q) {
    const i = w.findIndex(x => x.startsWith(t));
    if (i < 0) return -1;
    s += (w[i] === t ? 12 : 5) - Math.min(i, 8);
  }
  if (w[0].startsWith(q[0])) s += 6;
  if (plain) s += 4;
  // "Pizza, cheese" over "Pizza rolls": the part before the first comma has nothing beyond the query
  if (head && w.slice(0, head).every(x => q.some(t => x.startsWith(t)))) s += 6;
  return s - w.length * 0.4;
}

export function match(query, list, limit) {
  const q = words(query);
  if (!q.length) return [];
  return list.map(x => [score(q, x), x.food]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1]);
}
export const withWords = food => ({ food, words: words(`${food.n} ${food.b || ""}`) });

const OFF_FIELDS = "code,product_name,brands,serving_size,serving_quantity,nutriments";
export const barcode = code => String(code).replace(/\D/g, "").padStart(13, "0");

export function fromOFF(p) {
  const v = p.nutriments || {}, num = x => Math.max(0, Math.round((+x || 0) * 10) / 10);
  const k = v["energy-kcal_100g"] ?? (v["energy-kj_100g"] ?? v["energy_100g"]) / 4.184;
  if (!p.product_name || !(k >= 0) || k > 905) return null;
  const brand = (Array.isArray(p.brands) ? p.brands[0] : (p.brands || "").split(",")[0]) || "";
  const g = +p.serving_quantity;
  return {
    n: String(p.product_name).slice(0, 120), b: String(brand).replace(/^\w\w:/, "").slice(0, 60),
    k: num(k), p: num(v.proteins_100g), c: num(v.carbohydrates_100g), f: num(v.fat_100g), fb: num(v.fiber_100g),
    s: g > 0 ? [{ l: servingLabel(p.serving_size), g }] : [], code: barcode(p.code),
  };
}
const servingLabel = t => String(t || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/^1 (?=[a-z])/i, "").slice(0, 40).toLowerCase()
  .replace(/^[\d.,]+ ?(g|ml|grams?)$/, "serving") || "serving";

export async function searchPackaged(query, signal) {
  const u = new URL("https://search.openfoodfacts.org/search");
  const text = query.replace(/[^\p{L}\p{N}% ]+/gu, " ").replace(/\b(AND|OR|NOT)\b/g, " ").trim();
  if (!text) return [];
  u.search = new URLSearchParams({ q: `${text} countries:"en:united-states"`, page_size: 30, fields: OFF_FIELDS });
  const r = await fetch(u, { signal, credentials: "omit" });
  if (!r.ok) throw new Error("search " + r.status);
  const seen = new Set();
  return ((await r.json()).hits || []).map(fromOFF).filter(x => {
    const key = x && `${x.n}|${x.b}|${Math.round(x.k)}`.toLowerCase();
    return x && !seen.has(key) && seen.add(key);
  }).slice(0, 15);
}

// -> { food } when the product has nutrition facts, { name } when it is known without them, {} when unknown.
export async function lookup(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${OFF_FIELDS}`, { credentials: "omit" });
  if (!r.ok && r.status !== 404) throw new Error("lookup " + r.status);
  const d = await r.json();
  if (d.status !== 1) return {};
  return { food: fromOFF({ ...d.product, code }), name: d.product.product_name || "" };
}
