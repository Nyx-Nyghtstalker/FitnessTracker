// Custom recipes and edits to built-in recipes (Phase 6, D-027 / D-029).
// Pure functions, no DOM.
//
// - My own recipes live in data.customRecipes (ids start with "my-", so they
//   never clash with a built-in id).
// - An edit to a built-in recipe is stored as an override in data.recipeEdits[id].
//   "Reset to original" just deletes it, and app updates to the built-in show through.
// - Logged meals keep a snapshot of their numbers (D-017), so editing or deleting a
//   recipe never changes past days.
// - Every recipe in the merged list carries its per-portion numbers as `per`.
import { RECIPES, CAT } from './recipes.js';
import { NUTRITION } from './recipe-nutrition.js';
import { SECTIONS } from './meals.js';
import { updatedOf } from './dates.js';

export const KINDS = [
  { id: 'dish', label: 'Dish' },
  { id: 'shake', label: 'Shake' },
  { id: 'addon', label: 'Add-on' },
];
export const LIMITS = { name: 80, style: 40, line: 300, ingredients: 60, steps: 40, notes: 20, portions: [1, 50] };

const BUILTIN_IDS = new Set(RECIPES.map((r) => r.id));
export const isBuiltin = (id) => BUILTIN_IDS.has(id);
export const isCustomId = (id) => typeof id === 'string' && id.startsWith('my-');

const round1 = (n) => Math.round(n * 10) / 10;
const numIn = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const lines = (raw, max, count) => (Array.isArray(raw) ? raw.map((l) => str(l, max)).filter(Boolean).slice(0, count) : []);

// ---------- cleaning (backup restore and migration go through here) ----------
function cleanShop(s) {
  if (!s || typeof s !== 'object') return null;
  const key = str(s.key, 80);
  if (!key) return null;
  return {
    key,
    qty: numIn(s.qty, 0, 10000),
    unit: str(s.unit, 20),
    section: SECTIONS.some((x) => x.id === s.section) ? s.section : 'other',
    pantry: s.pantry === true,
  };
}

function cleanIngredient(i) {
  if (typeof i === 'string') return parseIngredientLine(i);
  if (!i || typeof i !== 'object') return null;
  const text = str(i.text, LIMITS.line);
  if (!text) return null;
  const out = { text, shop: cleanShop(i.shop) };
  // Built-in ingredients carry their USDA food key and grams; keep them when an edit reuses the line.
  if (typeof i.food === 'string') out.food = i.food;
  if (typeof i.g === 'number' && Number.isFinite(i.g)) out.g = i.g;
  return out;
}

function cleanPer(p) {
  if (!p || typeof p !== 'object') return null;
  const kcal = numIn(p.kcal, 0, 5000);
  const protein = numIn(p.protein, 0, 500);
  if (kcal === null || protein === null) return null;
  return { kcal: Math.round(kcal), protein: round1(protein), carbs: nullOr(numIn(p.carbs, 0, 1000)), fat: nullOr(numIn(p.fat, 0, 500)) };
}
const nullOr = (v) => (v === null ? null : round1(v));

// The recipe body shared by custom recipes and edits: everything but the id.
function cleanBody(r) {
  if (!r || typeof r !== 'object') return null;
  const name = str(r.name, LIMITS.name);
  const per = cleanPer(r.per);
  const portions = Number.isInteger(r.portions) && r.portions >= LIMITS.portions[0] && r.portions <= LIMITS.portions[1] ? r.portions : null;
  if (!name || !per || !portions) return null;
  return {
    name,
    kind: KINDS.some((k) => k.id === r.kind) ? r.kind : 'dish',
    style: str(r.style, LIMITS.style),
    portions,
    per,
    ingredients: Array.isArray(r.ingredients) ? r.ingredients.map(cleanIngredient).filter(Boolean).slice(0, LIMITS.ingredients) : [],
    steps: lines(r.steps, LIMITS.line * 2, LIMITS.steps),
    notes: lines(r.notes, LIMITS.line * 2, LIMITS.notes),
    updatedAt: updatedOf(r, r.createdAt),
  };
}

export function cleanCustomRecipes(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    if (!r || !isCustomId(r.id) || seen.has(r.id)) continue;
    const body = cleanBody(r);
    if (!body) continue;
    seen.add(r.id);
    out.push({ id: r.id, ...body, createdAt: typeof r.createdAt === 'string' ? r.createdAt : null });
  }
  return out;
}

export function cleanRecipeEdits(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, r] of Object.entries(raw)) {
    if (!isBuiltin(id)) continue;
    const body = cleanBody(r);
    if (body) out[id] = body;
  }
  return out;
}

// ---------- the merged library ----------
// Built-ins (with any edit laid over them) then my own recipes.
// Each: { ...recipe, per, source: 'builtin' | 'edited' | 'custom' }.
export function allRecipes(data) {
  const edits = data?.recipeEdits || {};
  const builtins = RECIPES.map((r) => {
    const per = NUTRITION[r.id] || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    const e = edits[r.id];
    // An edit replaces the fields it holds; the plan's flag and estimate only make sense for the original.
    return e ? { ...r, ...e, id: r.id, flag: null, planEstimate: null, source: 'edited' } : { ...r, per, source: 'builtin' };
  });
  const mine = (data?.customRecipes || []).map((r) => ({ ...r, fromPlan: false, flag: null, planEstimate: null, source: 'custom' }));
  return [...builtins, ...mine];
}

export function findIn(data, id) {
  return allRecipes(data).find((r) => r.id === id) || null;
}

// ---------- saving ----------
let counter = 0;
export function newRecipeId(name, now = new Date()) {
  const slug = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'recipe';
  // The random tail keeps ids from two devices apart (merge sync, v1.1).
  return `my-${slug}-${now.getTime().toString(36).slice(-5)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 4)}`;
}

// Check a draft from the form or the import box. Returns { recipe } or { error } with a plain message.
export function validateDraft(d) {
  const name = str(d?.name, LIMITS.name);
  if (!name) return { error: 'Give the recipe a name.' };
  const portions = d.portions;
  if (!(Number.isInteger(portions) && portions >= LIMITS.portions[0] && portions <= LIMITS.portions[1])) return { error: 'Portions should be a whole number from 1 to 50.' };
  const p = d.per || {};
  if (numIn(p.kcal, 0, 5000) === null) return { error: 'Calories per portion should be a number from 0 to 5,000.' };
  if (numIn(p.protein, 0, 500) === null) return { error: 'Protein per portion should be a number of grams (0 to 500).' };
  if (p.carbs != null && numIn(p.carbs, 0, 1000) === null) return { error: 'Carbs should be a number of grams, or left empty.' };
  if (p.fat != null && numIn(p.fat, 0, 500) === null) return { error: 'Fat should be a number of grams, or left empty.' };
  const recipe = cleanBody({ ...d, name, per: p });
  return recipe ? { recipe } : { error: "That recipe couldn't be read." };
}

// id null -> a new recipe of my own; a built-in id -> an edit (override); a "my-" id -> replace it.
export function saveRecipe(data, id, draft, now = new Date()) {
  const v = validateDraft(draft);
  if (v.error) return v;
  const recipe = { ...v.recipe, updatedAt: now.toISOString() };
  if (id && isBuiltin(id)) {
    return { data: { ...data, recipeEdits: { ...(data.recipeEdits || {}), [id]: recipe } }, id };
  }
  const list = data.customRecipes || [];
  if (id && list.some((r) => r.id === id)) {
    return { data: { ...data, customRecipes: list.map((r) => (r.id === id ? { ...recipe, id, createdAt: r.createdAt } : r)) }, id };
  }
  const newId = newRecipeId(recipe.name, now);
  return { data: { ...data, customRecipes: [...list, { ...recipe, id: newId, createdAt: now.toISOString() }] }, id: newId };
}

export function resetRecipe(data, id) {
  const edits = { ...(data.recipeEdits || {}) };
  delete edits[id];
  return { ...data, recipeEdits: edits };
}

// Delete one of my own recipes. Past meals keep their snapshot; it leaves favorites and the shopping list.
export function deleteRecipe(data, id) {
  const list = data.customRecipes || [];
  const removed = list.find((r) => r.id === id) || null;
  if (!removed) return { data, removed: null };
  const counts = { ...(data.shopping?.counts || {}) };
  const count = counts[id] || 0;
  const favorite = (data.favorites || []).includes(id);
  delete counts[id];
  return {
    favorite, count,
    data: {
      ...data,
      customRecipes: list.filter((r) => r.id !== id),
      favorites: (data.favorites || []).filter((f) => f !== id),
      shopping: { ...(data.shopping || {}), counts },
    },
    removed,
  };
}

// Undo a delete: the recipe, and its star and shopping-list count if it had them.
export function restoreRecipe(data, recipe, { favorite = false, count = 0 } = {}) {
  if (!recipe || (data.customRecipes || []).some((r) => r.id === recipe.id)) return data;
  const favorites = favorite && !(data.favorites || []).includes(recipe.id) ? [...(data.favorites || []), recipe.id] : data.favorites || [];
  const counts = { ...(data.shopping?.counts || {}) };
  if (count) counts[recipe.id] = count;
  return { ...data, customRecipes: [...(data.customRecipes || []), recipe], favorites, shopping: { ...(data.shopping || {}), counts } };
}

// Ingredient lines from a text box. A line that matches an earlier ingredient's text
// keeps that ingredient (so built-ins keep their shopping data and USDA keys).
export function ingredientsFromLines(text, previous = []) {
  const byText = new Map(previous.map((i) => [i.text, i]));
  return String(text || '').split('\n').map((l) => stripBullet(l)).filter(Boolean)
    .map((l) => (byText.has(l) ? byText.get(l) : parseIngredientLine(l))).filter(Boolean);
}

export const linesOf = (text) => String(text || '').split('\n').map((l) => stripBullet(l)).filter(Boolean);

// ---------- ingredient lines -> shopping data ----------
const UNICODE_FRACTIONS = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
const UNITS = [
  ['cup', /^(cups?|c)$/],
  ['tbsp', /^(tablespoons?|tbsps?|tbs|tbl)$/],
  ['tsp', /^(teaspoons?|tsps?)$/],
  ['oz', /^(ounces?|oz)$/],
  ['lb', /^(pounds?|lbs?)$/],
  ['g', /^(grams?|g)$/],
  ['kg', /^(kilograms?|kgs?)$/],
  ['ml', /^(millilit(?:er|re)s?|mls?)$/],
  ['l', /^(lit(?:er|re)s?|l)$/],
  ['can', /^cans?$/],
  ['jar', /^jars?$/],
  ['clove', /^cloves?$/],
  ['slice', /^slices?$/],
  ['scoop', /^scoops?$/],
  ['bag', /^bags?$/],
  ['bunch', /^bunch(es)?$/],
  ['head', /^heads?$/],
  ['stalk', /^stalks?$/],
  ['piece', /^pieces?$/],
  ['package', /^(packages?|pkgs?|packs?)$/],
  ['pinch', /^pinch(es)?$/],
  ['handful', /^handfuls?$/],
];

// Store section by keywords, first match wins. Spices, sauces and oils are pantry staples.
const SECTION_WORDS = [
  ['other', /\b(peanut|almond|cashew) butter\b|\bprotein powder\b/],
  ['canned', /\bcoconut milk\b|\bcanned\b|\bbeans\b|\bsalsa\b|\bbroth\b|\bstock\b|\btomato (sauce|paste)\b|\bmarinara\b|\bchickpeas\b|\blentils\b/],
  ['frozen', /\bfrozen\b/],
  ['produce', /\bbell peppers?\b|\bjalape|\bfresh\b/],
  ['spices', /\b(salt|pepper|peppercorns?|cumin|paprika|cinnamon|oregano|thyme|chili powder|garlic powder|onion powder|turmeric|garam masala|curry powder|seasoning|spices?|bay leaf|bay leaves|nutmeg|cayenne|red pepper flakes|oil|vinegar|soy sauce|fish sauce|hot sauce|sriracha|worcestershire|honey|sugar|maple syrup|cornstarch|ketchup|mustard|mayo|mayonnaise|baking (soda|powder)|vanilla extract)\b/],
  ['meat', /\b(chicken|beef|turkey|pork|steak|bacon|sausage|ham|salmon|tuna|shrimp|prawns?|fish|cod|tilapia|lamb|mince)\b/],
  ['dairy', /\b(milk|yogh?urt|cheese|cheddar|mozzarella|parmesan|feta|butter|cream|eggs?|cottage)\b/],
  ['bakery', /\b(bread|buns?|tortillas?|pitas?|bagels?|wraps?|naan|rolls?)\b/],
  ['grains', /\b(rice|pasta|noodles?|oats|quinoa|flour|couscous|spaghetti|penne|macaroni|cereal|granola)\b/],
  ['produce', /\b(onions?|garlic|ginger|lettuce|spinach|tomato(es)?|potato(es)?|sweet potato|carrots?|celery|broccoli|peppers?|limes?|lemons?|bananas?|apples?|berries|blueberries|strawberries|avocados?|cilantro|parsley|basil|mint|cucumbers?|zucchini|mushrooms?|kale|cabbage|corn|scallions?|green onions?|herbs?|squash|peas|green beans|cauliflower|asparagus)\b/],
];

function stripBullet(l) {
  // A space is required after the marker, so "1.5 cups" and "-5" are left alone.
  return String(l).replace(/^\s*(?:[-*•–]\s+|\d+[.)]\s+|step\s*\d+\s*[:.)-]?\s*)/i, '').trim();
}

// "1 1/2", "1½", "1.5", "½", "3/4", "2-3" (takes the first number).
const QTY = /^(?:(\d+(?:[.,]\d+)?)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d+(?:[.,]\d+)?)?\s*([¼½¾⅓⅔⅛⅜⅝⅞])|(\d+(?:[.,]\d+)?))(?:\s*(?:-|–|to)\s*[\d¼½¾⅓⅔⅛.,/]+)?(?=\s|$)/;
function readQty(s) {
  const m = s.match(QTY);
  if (!m) return null;
  const n = (x) => Number(String(x).replace(',', '.'));
  let q;
  if (m[1]) q = n(m[1]) + n(m[2]) / n(m[3]); // "1 1/2"
  else if (m[4]) q = n(m[4]) / n(m[5]); // "3/4"
  else if (m[7]) q = (m[6] ? n(m[6]) : 0) + UNICODE_FRACTIONS[m[7]]; // "1½", "½"
  else q = n(m[8]); // "1.5", "2"
  return q > 0 && Number.isFinite(q) ? { qty: Math.round(q * 1000) / 1000, rest: s.slice(m[0].length).trim() } : null;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const singular = (w) => w.replace(/(oes|ies|s)$/i, (x) => (x.toLowerCase() === 'ies' ? 'y' : x.toLowerCase() === 'oes' ? 'o' : ''));

// Match a built-in shopping-catalog name so the same item adds up across recipes.
function catalogMatch(name, unit) {
  const n = name.toLowerCase();
  for (const [key, [cunit, section, pantry]] of Object.entries(CAT)) {
    const k = key.toLowerCase();
    const head = k.split(',')[0].replace(/\s*\(.*\)$/, '').trim();
    const same = n === k || n === head || singular(n) === singular(head);
    if (same && (cunit === unit || (cunit === 'each' && unit === 'each'))) return { key, section, pantry };
  }
  return null;
}

export function guessSection(name) {
  const n = name.toLowerCase();
  for (const [section, re] of SECTION_WORDS) if (re.test(n)) return section;
  return 'other';
}

// "1½ lb chicken thighs, cut up" -> { text, shop: { key: 'Chicken thighs', qty: 1.5, unit: 'lb', section: 'meat', pantry: false } }
// Lines without an amount ("salt and pepper to taste") still go on the list, without a quantity.
// A trailing "(pantry)" marks something you usually have.
export function parseIngredientLine(line) {
  let text = stripBullet(String(line || '')).replace(/\s+/g, ' ').slice(0, LIMITS.line);
  if (!text) return null;
  let pantry = null;
  if (/\(pantry\)\s*$/i.test(text)) { pantry = true; text = text.replace(/\s*\(pantry\)\s*$/i, ''); }
  let rest = text;
  let qty = null;
  let unit = '';
  const q = readQty(text);
  if (q) {
    qty = q.qty;
    rest = q.rest;
    // Skip a size in brackets before the unit: "1 (15 oz) can black beans".
    const sized = rest.match(/^\(([^)]*)\)\s*(.*)$/);
    const after = sized ? sized[2] : rest;
    const word = after.split(/\s+/)[0]?.replace(/\.$/, '').toLowerCase() || '';
    const u = UNITS.find(([, re]) => re.test(word));
    if (u) {
      unit = u[0];
      rest = after.slice(after.split(/\s+/)[0].length).trim().replace(/^of\s+/i, '');
    } else {
      unit = 'each';
    }
  }
  // The name: before the first comma, brackets and "to taste" removed.
  let name = rest.split(',')[0].replace(/\([^)]*\)/g, '').replace(/\b(to taste|optional|for serving|divided)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (!name) name = text;
  const hit = catalogMatch(name, unit);
  const section = hit ? hit.section : guessSection(name);
  return {
    text,
    shop: {
      key: hit ? hit.key : cap(name).slice(0, 80),
      qty,
      unit,
      section,
      pantry: pantry ?? (hit ? hit.pantry : section === 'spices'),
    },
  };
}

// ---------- the text format (docs/RECIPE-IMPORT.md) ----------
const LABELS = [
  ['name', /^(recipe|name|title)$/],
  ['kind', /^(type|kind|category)$/],
  ['style', /^(style|cuisine)$/],
  ['portions', /^(portions|servings|serves|makes|yield)$/],
  ['per', /^(per portion|per serving|nutrition|nutrition per portion|nutrition per serving|macros)$/],
  ['kcal', /^(calories|kcal|energy)$/],
  ['protein', /^protein$/],
  ['carbs', /^(carbs|carbohydrates?)$/],
  ['fat', /^fats?$/],
  ['ingredients', /^ingredients$/],
  ['steps', /^(steps|method|directions|instructions)$/],
  ['notes', /^(notes?|tips?)$/],
];
const labelOf = (s) => LABELS.find(([, re]) => re.test(s.trim().toLowerCase()))?.[0] || null;

// "1,200" is twelve hundred; "2,5" is two and a half.
export const plainNumbers = (s) => String(s).replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2');
const firstNum = (s) => {
  const m = plainNumbers(s).match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
};

// "550 kcal, 45 g protein, 40 g carbs, 18 g fat" (any order; "protein 45 g" works too).
export function parseMacros(s) {
  const t = plainNumbers(String(s).toLowerCase());
  const near = (word) => {
    const a = t.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:g|grams?)?\\s*(?:of\\s+)?${word}`));
    const b = t.match(new RegExp(`${word}\\w*\\s*:?\\s*(\\d+(?:\\.\\d+)?)`));
    return a ? Number(a[1]) : b ? Number(b[1]) : null;
  };
  const k = t.match(/(\d+(?:\.\d+)?)\s*(?:kcal|cal(?:ories)?\b)/) || t.match(/(?:kcal|calories)\s*:?\s*(\d+(?:\.\d+)?)/);
  return { kcal: k ? Number(k[1]) : null, protein: near('protein'), carbs: near('carb'), fat: near('fat') };
}

function kindOf(s) {
  const t = String(s).toLowerCase();
  if (/shake|smoothie/.test(t)) return 'shake';
  if (/add-?on|extra|topping/.test(t)) return 'addon';
  return 'dish';
}

// Read a pasted recipe. Returns { draft, warnings } (draft ready for validateDraft) or { error }.
export function parseRecipeText(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(/^```.*$/gm, '').replace(/\*\*|__/g, '');
  const draft = { name: '', kind: 'dish', style: '', portions: null, per: { kcal: null, protein: null, carbs: null, fat: null }, ingredients: [], steps: [], notes: [] };
  const warnings = [];
  let section = null;
  let sawAnything = false;
  for (const rawLine of src.split('\n')) {
    const line = rawLine.replace(/^\s*#+\s*/, '').trim();
    if (!line) continue;
    const bulleted = /^[-*•–]\s/.test(line);
    const body = bulleted ? stripBullet(line) : line;
    const inList = ['ingredients', 'steps', 'notes'].includes(section);
    // "Label: value", or a heading on its own ("## Ingredients", "Nutrition (per serving)").
    let m = body.match(/^([A-Za-z][A-Za-z ]{1,30}?)\s*:\s*(.*)$/);
    if (!m && labelOf(body.replace(/\s*\(.*\)\s*$/, '').replace(/:$/, ''))) m = [body, body.replace(/\s*\(.*\)\s*$/, '').replace(/:$/, ''), ''];
    let label = m ? labelOf(m[1]) : null;
    const MACRO = ['per', 'kcal', 'protein', 'carbs', 'fat'];
    // Bulleted lines only count as labels for the numbers, outside an ingredient/step/note list.
    if (label && bulleted && !(MACRO.includes(label) && !inList)) label = null;
    // Inside a list, "Note: be careful" or "Tip: ..." is part of the list, not a new section.
    if (label && inList && m[2].trim() && ['ingredients', 'steps', 'notes'].includes(label)) label = null;
    if (label) {
      sawAnything = true;
      const value = m[2].trim();
      if (['ingredients', 'steps', 'notes'].includes(label)) {
        section = label;
        if (value) draft[label].push(value);
        continue;
      }
      section = null;
      if (label === 'name') draft.name = value;
      else if (label === 'kind') draft.kind = kindOf(value);
      else if (label === 'style') draft.style = value;
      else if (label === 'portions') draft.portions = firstNum(value);
      else if (label === 'per') {
        const got = parseMacros(value);
        for (const k of Object.keys(got)) if (got[k] !== null) draft.per[k] = got[k];
      } else draft.per[label] = firstNum(value);
      continue;
    }
    if (section) {
      const l = stripBullet(line);
      // Sub-headings in an ingredient list ("For the sauce:") aren't things to buy.
      if (l && !(section === 'ingredients' && /:$/.test(l))) draft[section].push(l);
    } else if (!draft.name && !sawAnything && !/:$/.test(line)) {
      draft.name = line; // a bare first line is the name
      sawAnything = true;
    }
  }
  if (!sawAnything) return { error: "That doesn't look like a recipe. See the format below the box." };
  if (!draft.name) return { error: 'The recipe needs a name line, e.g. "Recipe: Chicken stir-fry".' };
  if (draft.portions === null) { draft.portions = 1; warnings.push('No portions line, so it is set to 1 portion.'); }
  else if (!Number.isInteger(draft.portions)) draft.portions = Math.max(1, Math.round(draft.portions));
  if (draft.per.kcal === null) return { error: 'Calories per portion are missing, e.g. "Per portion: 550 kcal, 45 g protein".' };
  if (draft.per.protein === null) return { error: 'Protein per portion is missing, e.g. "Per portion: 550 kcal, 45 g protein".' };
  if (!draft.ingredients.length) warnings.push('No ingredients were found, so it will not add anything to the shopping list.');
  if (!draft.steps.length) warnings.push('No steps were found.');
  const ingredients = draft.ingredients.map(parseIngredientLine).filter(Boolean);
  return { draft: { ...draft, ingredients }, warnings };
}

// The same format back out (Copy as text, and the round-trip test).
export function recipeToText(r) {
  const kind = KINDS.find((k) => k.id === r.kind)?.label.toLowerCase() || 'dish';
  const p = r.per;
  const macros = [`${Math.round(p.kcal)} kcal`, `${p.protein} g protein`, p.carbs != null ? `${p.carbs} g carbs` : null, p.fat != null ? `${p.fat} g fat` : null].filter(Boolean).join(', ');
  return [
    `Recipe: ${r.name}`,
    `Type: ${kind}`,
    r.style ? `Style: ${r.style}` : null,
    `Portions: ${r.portions}`,
    `Per portion: ${macros}`,
    '',
    'Ingredients:',
    ...r.ingredients.map((i) => `- ${i.text}`),
    '',
    'Steps:',
    ...r.steps.map((s, n) => `${n + 1}. ${s}`),
    ...(r.notes?.length ? ['', 'Notes:', ...r.notes.map((s) => `- ${s}`)] : []),
  ].filter((l) => l !== null).join('\n');
}

// Shown under the import box (kept short; docs/RECIPE-IMPORT.md has the full guide).
export const FORMAT_HELP = `Recipe: Sheet-pan chicken fajitas
Type: dish            (dish, shake or add-on)
Style: Mexican        (optional)
Portions: 4
Per portion: 520 kcal, 48 g protein, 46 g carbs, 15 g fat

Ingredients:
- 2 lb chicken breast, sliced thin
- 3 bell peppers, sliced
- Salt and pepper to taste

Steps:
1. Heat the oven to 425°F.
2. Roast everything for 20–25 minutes.

Notes:
- Optional tips, one per line.`;
