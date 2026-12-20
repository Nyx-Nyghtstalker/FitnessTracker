// Meal logging, favorites, recents, daily totals, calorie calibration and the
// shopping list. Pure functions, no DOM. Recipe data comes in as arguments.
import { addDays, isDateString, weekStart, updatedOf } from './dates.js';

export const PORTIONS = [0.5, 1, 1.5];
// Blank (null) until set once in Settings > Food targets: no personal numbers in the code (v1.0.2).
export const DEFAULT_TARGETS = { kcalMin: null, kcalMax: null, proteinMin: null, proteinMax: null };
export const hasTarget = (min, max) => Number.isInteger(min) && Number.isInteger(max);

export const SECTIONS = [
  { id: 'produce', label: 'Produce' },
  { id: 'meat', label: 'Meat and fish' },
  { id: 'dairy', label: 'Dairy and eggs' },
  { id: 'frozen', label: 'Frozen' },
  { id: 'bakery', label: 'Bread and bakery' },
  { id: 'grains', label: 'Rice, pasta and grains' },
  { id: 'canned', label: 'Cans and jars' },
  { id: 'spices', label: 'Spices, sauces and oils' },
  { id: 'other', label: 'Other' },
];

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const round1 = (n) => Math.round(n * 10) / 10;

// ---------- meal log ----------
// Each entry is a snapshot: numbers are for what was eaten (portion already
// applied), so editing a recipe later never rewrites history.
export function cleanMeal(e) {
  if (!e || typeof e !== 'object' || !isDateString(e.date) || typeof e.name !== 'string' || !e.name.trim()) return null;
  const kcal = num(e.kcal, 0, 10000);
  const protein = num(e.protein, 0, 1000);
  if (kcal === null || protein === null) return null;
  return {
    id: typeof e.id === 'string' && e.id ? e.id : `m${Math.random().toString(36).slice(2, 10)}`,
    date: e.date,
    at: typeof e.at === 'string' ? e.at : null,
    recipeId: typeof e.recipeId === 'string' ? e.recipeId : null,
    name: e.name.trim().slice(0, 120),
    portion: num(e.portion, 0.05, 20) ?? 1,
    kcal,
    protein,
    carbs: num(e.carbs, 0, 2000),
    fat: num(e.fat, 0, 1000),
    updatedAt: updatedOf(e),
  };
}

export function cleanMeals(raw) {
  return Array.isArray(raw) ? raw.map(cleanMeal).filter(Boolean) : [];
}

let counter = 0;
// The random tail keeps ids from two devices apart (merge sync, v1.1).
const newId = (now) => `m${now.getTime().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function logRecipe(data, { recipe, per, portion, date, now = new Date() }) {
  if (!PORTIONS.includes(portion)) throw new Error('Portion must be ½, 1 or 1½');
  const entry = cleanMeal({
    id: newId(now), date, at: now.toISOString(), recipeId: recipe.id, name: recipe.name, portion,
    kcal: Math.round(per.kcal * portion), protein: round1(per.protein * portion),
    // Custom recipes may leave carbs and fat out: keep them unknown, not zero.
    carbs: per.carbs == null ? null : round1(per.carbs * portion), fat: per.fat == null ? null : round1(per.fat * portion),
  });
  return { data: { ...data, meals: [...(data.meals || []), entry] }, entry };
}

// Quick entry for eating out: name, calories and protein; carbs and fat optional.
// Returns { error } with a plain message instead of throwing.
export function logCustom(data, { name, kcal, protein, carbs, fat }, date, now = new Date()) {
  const n = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
  const k = n(kcal), p = n(protein), c = n(carbs), f = n(fat);
  if (!String(name || '').trim()) return { error: 'Give it a name.' };
  if (k === null || !(k >= 0 && k <= 10000)) return { error: 'Calories should be a number.' };
  if (p === null || !(p >= 0 && p <= 1000)) return { error: 'Protein should be a number of grams.' };
  if (c !== null && !(c >= 0 && c <= 2000)) return { error: 'Carbs should be a number of grams, or left empty.' };
  if (f !== null && !(f >= 0 && f <= 1000)) return { error: 'Fat should be a number of grams, or left empty.' };
  const entry = cleanMeal({ id: newId(now), date, at: now.toISOString(), recipeId: null, name, portion: 1,
    kcal: Math.round(k), protein: round1(p), carbs: c === null ? null : round1(c), fat: f === null ? null : round1(f) });
  return { data: { ...data, meals: [...(data.meals || []), entry] }, entry };
}

// Re-log a recent item: recipes use today's numbers at the same portion, custom items repeat as-is.
// A recipe's numbers come from recipe.per (the merged list, v1.0) or the nutrition table.
export function relog(data, item, { recipes, nutrition = {}, date, now = new Date() }) {
  if (item.recipeId) {
    const recipe = recipes.find((r) => r.id === item.recipeId);
    const per = recipe && (recipe.per || nutrition[recipe.id]);
    if (per) {
      const portion = PORTIONS.includes(item.portion) ? item.portion : 1;
      return logRecipe(data, { recipe, per, portion, date, now });
    }
  }
  return logCustom(data, item, date, now);
}

// "Repeat yesterday" (v1.1): log every item from `from` again on `to`, in the order they
// were eaten, exactly as eaten (same portion and numbers), so the total matches what the
// button showed. Returns { data, entries } (the new entries, for Undo).
export function repeatDay(data, { from, to, now = new Date() }) {
  const items = mealsOn(data, from).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const entries = items.map((m, i) => {
    const at = new Date(now.getTime() + i).toISOString(); // a millisecond apart, so the copies keep the order
    return cleanMeal({ ...m, id: newId(now), date: to, at, updatedAt: at });
  }).filter(Boolean);
  return { data: { ...data, meals: [...(data.meals || []), ...entries] }, entries };
}

export function removeMeals(data, ids) {
  const drop = new Set(ids);
  return { ...data, meals: (data.meals || []).filter((m) => !drop.has(m.id)) };
}

export function removeMeal(data, id) {
  const meals = data.meals || [];
  const removed = meals.find((m) => m.id === id) || null;
  return { data: { ...data, meals: meals.filter((m) => m.id !== id) }, removed };
}

export function restoreMeal(data, entry) {
  if (!entry || (data.meals || []).some((m) => m.id === entry.id)) return data;
  return { ...data, meals: [...(data.meals || []), entry] };
}

export function mealsOn(data, date) {
  return (data.meals || []).filter((m) => m.date === date);
}

export function dayTotals(data, date) {
  const items = mealsOn(data, date);
  const sum = (f) => round1(items.reduce((s, m) => s + (m[f] || 0), 0));
  return {
    items, count: items.length,
    kcal: Math.round(items.reduce((s, m) => s + m.kcal, 0)),
    protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat'),
    // Carbs/fat are only "known" if every item had them (custom entries may not).
    macrosComplete: items.every((m) => m.carbs !== null && m.fat !== null),
  };
}

// How close to a target range. Never an "over" warning:
//  below   -> bar shows progress towards the bottom of the range
//  inRange -> looks done
//  above   -> bar full, neutral (for protein the caller treats this as done too)
export function rangeProgress(value, min, max) {
  if (value >= min && value <= max) return { state: 'inRange', ratio: 1 };
  if (value > max) return { state: 'above', ratio: 1 };
  return { state: 'below', ratio: min > 0 ? Math.max(0, value / min) : 1 };
}

export function cleanTargets(raw) {
  const t = { ...DEFAULT_TARGETS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(t)) if (Number.isInteger(raw[k]) && raw[k] >= 0 && raw[k] <= 10000) t[k] = raw[k];
  }
  if (hasTarget(t.kcalMin, t.kcalMax) && t.kcalMin > t.kcalMax) [t.kcalMin, t.kcalMax] = [t.kcalMax, t.kcalMin];
  if (hasTarget(t.proteinMin, t.proteinMax) && t.proteinMin > t.proteinMax) [t.proteinMin, t.proteinMax] = [t.proteinMax, t.proteinMin];
  return t;
}

// ---------- favorites and recents ----------
export function toggleFavorite(data, recipeId) {
  const favs = data.favorites || [];
  return { ...data, favorites: favs.includes(recipeId) ? favs.filter((f) => f !== recipeId) : [...favs, recipeId] };
}

export const isFavorite = (data, recipeId) => (data.favorites || []).includes(recipeId);

const itemKey = (m) => (m.recipeId ? `r:${m.recipeId}` : `c:${m.name.trim().toLowerCase()}`);

// Most recent first, one per recipe (or per custom name).
export function recentItems(data, limit = 6) {
  const seen = new Set();
  const out = [];
  const sorted = [...(data.meals || [])].sort((a, b) => (b.at || b.date).localeCompare(a.at || a.date));
  for (const m of sorted) {
    const k = itemKey(m);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: k, ...m });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- calorie calibration ----------
// Average of the weigh-ins (data.weighIns, from the Body tab) in the week starting
// `start` (Monday), or null if there were none that week.
export function weeklyWeight(data, start) {
  const ws = (data.weighIns || []).filter((w) => w && w.date >= start && w.date <= addDays(start, 6) && typeof w.weight === 'number');
  return ws.length ? round1(ws.reduce((s, w) => s + w.weight, 0) / ws.length) : null;
}

// Average daily calories per week, counting only days with something logged
// (unlogged days are unknown, not zero).
export function calorieWeeks(data, today, weeks = 4) {
  const out = [];
  let start = weekStart(today);
  for (let i = 0; i < weeks; i++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, d);
      if (date > today) break;
      const t = dayTotals(data, date);
      if (t.count) days.push(t.kcal);
    }
    out.push({
      start, end: addDays(start, 6),
      daysLogged: days.length,
      avgKcal: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
      avgWeight: weeklyWeight(data, start),
    });
    start = addDays(start, -7);
  }
  return out;
}

export function recentAverage(data, today, days) {
  const totals = [];
  for (let i = 0; i < days; i++) {
    const t = dayTotals(data, addDays(today, -i));
    if (t.count) totals.push(t);
  }
  if (!totals.length) return { daysLogged: 0, kcal: null, protein: null };
  return {
    daysLogged: totals.length,
    kcal: Math.round(totals.reduce((s, t) => s + t.kcal, 0) / totals.length),
    protein: Math.round(totals.reduce((s, t) => s + t.protein, 0) / totals.length),
  };
}

// ---------- shopping list ----------
export function cleanShopping(raw) {
  const s = { counts: {}, ticked: [], hidePantry: false };
  if (!raw || typeof raw !== 'object') return s;
  if (raw.counts && typeof raw.counts === 'object') {
    for (const [id, n] of Object.entries(raw.counts)) if (Number.isInteger(n) && n > 0 && n <= 20) s.counts[id] = n;
  }
  if (Array.isArray(raw.ticked)) s.ticked = [...new Set(raw.ticked.filter((t) => typeof t === 'string'))];
  s.hidePantry = raw.hidePantry === true;
  return s;
}

export function setShoppingCount(data, recipeId, n) {
  const shopping = cleanShopping(data.shopping);
  if (n > 0) shopping.counts[recipeId] = Math.min(20, n);
  else delete shopping.counts[recipeId];
  return { ...data, shopping };
}

export function toggleTick(data, key) {
  const shopping = cleanShopping(data.shopping);
  shopping.ticked = shopping.ticked.includes(key) ? shopping.ticked.filter((k) => k !== key) : [...shopping.ticked, key];
  return { ...data, shopping };
}

export function updateShopping(data, patch) {
  return { ...data, shopping: cleanShopping({ ...cleanShopping(data.shopping), ...patch }) };
}

// Combine every chosen dish's ingredients. Same key + unit are added together;
// grouped by store section in a fixed order.
export function buildShoppingList(shopping, recipes) {
  const items = new Map();
  for (const [id, batches] of Object.entries(shopping.counts)) {
    const recipe = recipes.find((r) => r.id === id);
    if (!recipe) continue;
    for (const ing of recipe.ingredients) {
      const s = ing.shop;
      if (!s) continue;
      const key = `${s.key}|${s.unit || ''}`;
      const cur = items.get(key) || { key, name: s.key, unit: s.unit || '', qty: 0, hasQty: false, section: s.section, pantry: false, from: [] };
      if (typeof s.qty === 'number') { cur.qty += s.qty * batches; cur.hasQty = true; }
      cur.pantry = cur.pantry || !!s.pantry;
      if (!cur.from.includes(recipe.name)) cur.from.push(recipe.name);
      items.set(key, cur);
    }
  }
  const sections = SECTIONS.map((sec) => ({
    ...sec,
    items: [...items.values()].filter((i) => (SECTIONS.some((x) => x.id === i.section) ? i.section : 'other') === sec.id)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((sec) => sec.items.length);
  return sections;
}

const FRACTIONS = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']];
const COUNTABLE = /^(cup|can|clove|head|bag|jar|bulb|slice|bun|tortilla|stalk|leaf|scoop|piece|bunch|container|tub|package|pack|lime|lemon|onion|egg|banana)$/;

export function formatQty(qty, unit = '') {
  if (unit === 'each') unit = '';
  const whole = Math.floor(qty + 1e-9);
  const rest = qty - whole;
  let frac = '';
  if (rest > 0.04) {
    const near = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.04);
    if (near) frac = near[1];
    else return `${Math.round(qty * 10) / 10}${unit ? ' ' + plural(unit, qty) : ''}`;
  }
  const n = whole ? `${whole}${frac}` : frac || '0';
  return unit ? `${n} ${plural(unit, qty)}` : n;
}

function plural(unit, qty) {
  if (qty <= 1 || !COUNTABLE.test(unit)) return unit;
  if (unit === 'leaf') return 'leaves';
  if (/(ch|sh|s|x)$/.test(unit)) return unit + 'es';
  return unit + 's';
}
