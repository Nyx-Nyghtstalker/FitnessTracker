// Meals tab, recipe page, shopping list and calorie calibration screens.
import { h, fill } from './dom.js';
import * as M from './meals.js';
import * as C from './custom-recipes.js';
import { parseDate, addDays } from './dates.js';
import { signed } from './body.js';

const fmtDay = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const kcalStr = (n) => `${Math.round(n).toLocaleString()} kcal`;
const g = (n) => `${Math.round(n)} g`;
const PORTION_LABEL = { 0.5: '½', 1: '1', 1.5: '1½' };
const KIND_TITLE = { dish: 'Dishes', shake: 'Shakes', addon: 'Add-ons' };
const SOURCE_TAG = { edited: 'edited', custom: 'mine' };
const fmtG = (n) => (n == null ? '–' : Math.round(n));

// ctx: { getData(), update(fn), today, toast(msg, action) }

function logButtons(ctx, recipe, after) {
  return h('div', { class: 'log-btns', role: 'group', 'aria-label': `Log ${recipe.name}` },
    h('span', { class: 'log-lbl muted', 'aria-hidden': 'true' }, 'Log'),
    M.PORTIONS.map((p) => h('button', {
      type: 'button', class: 'chip log-btn', 'data-portion': String(p),
      'aria-label': `Log ${PORTION_LABEL[p]} portion of ${recipe.name}`,
      onclick: () => {
        let entry;
        ctx.update((d) => {
          const r = M.logRecipe(d, { recipe, per: recipe.per, portion: p, date: ctx.today });
          entry = r.entry;
          return r.data;
        });
        ctx.toast(`Logged ${PORTION_LABEL[p]} × ${recipe.name}`, undoAction(ctx, entry));
        after?.();
      },
    }, PORTION_LABEL[p])));
}

export function undoAction(ctx, entry) {
  return { label: 'Undo', fn: () => { ctx.update((d) => M.removeMeal(d, entry.id).data); ctx.refresh?.(); } };
}

function starButton(ctx, recipe, after) {
  const btn = h('button', { type: 'button', class: 'star', onclick: () => {
    ctx.update((d) => M.toggleFavorite(d, recipe.id));
    paint();
    after?.();
  } });
  const paint = () => {
    const on = M.isFavorite(ctx.getData(), recipe.id);
    btn.textContent = on ? '★' : '☆';
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? `Remove ${recipe.name} from favorites` : `Add ${recipe.name} to favorites`);
  };
  paint();
  return btn;
}

function recipeRow(ctx, recipe, rerender) {
  const n = recipe.per;
  const tag = SOURCE_TAG[recipe.source];
  return h('li', { class: 'recipe-row', 'data-recipe': recipe.id },
    h('div', { class: 'recipe-top' },
      h('a', { href: `#/recipe/${recipe.id}`, class: 'recipe-name' }, recipe.name, tag ? h('span', { class: 'tag' }, tag) : null),
      starButton(ctx, recipe, rerender)),
    h('div', { class: 'recipe-bottom' },
      h('span', { class: 'muted' }, n ? `${kcalStr(n.kcal)} · ${g(n.protein)} protein` : ''),
      logButtons(ctx, recipe, rerender)));
}

// ---------- Meals tab ----------
export function renderMeals(app, ctx) {
  const wrap = h('div');
  app.append(wrap);
  const draw = () => {
    const data = ctx.getData();
    const t = M.dayTotals(data, ctx.today);
    const recipes = C.allRecipes(data);
    const favs = recipes.filter((r) => M.isFavorite(data, r.id));
    const recents = M.recentItems(data, 6);
    fill(wrap,
      h('header', { class: 'page-head' },
        h('h1', {}, 'Meals'),
        h('p', { class: 'muted', id: 'meals-today' }, `Logging to ${fmtDay(ctx.today)}: ${kcalStr(t.kcal)} · ${g(t.protein)} protein so far.`)),
      h('div', { class: 'meal-links' },
        h('a', { class: 'btn ghost small', href: '#/shopping' }, 'Shopping list'),
        h('a', { class: 'btn ghost small', href: '#/calibration' }, 'Calorie check'),
        h('a', { class: 'btn ghost small', href: '#/recipe-new', id: 'new-recipe' }, 'New recipe'),
        h('a', { class: 'btn ghost small', href: '#/recipe-import', id: 'import-recipe' }, 'Import recipe')),
      repeatYesterday(ctx, draw),
      quickAdd(ctx, draw),
      favs.length ? h('section', { class: 'panel' }, h('h2', {}, 'Favorites'), h('ul', { class: 'recipes' }, favs.map((r) => recipeRow(ctx, r, draw)))) : null,
      recents.length ? h('section', { class: 'panel' }, h('h2', {}, 'Recent'),
        h('ul', { class: 'recipes' }, recents.map((item) => h('li', { class: 'recipe-row recent-row' },
          h('div', { class: 'recipe-top' },
            h('span', { class: 'recipe-name' }, item.name, item.recipeId ? h('span', { class: 'muted' }, ` × ${PORTION_LABEL[item.portion] || item.portion}`) : null),
            h('button', { type: 'button', class: 'chip log-btn', 'aria-label': `Log ${item.name} again`, onclick: () => {
              let res;
              ctx.update((d) => { res = M.relog(d, item, { recipes, date: ctx.today }); return res.data || d; });
              if (res.entry) ctx.toast(`Logged ${item.name} again`, undoAction(ctx, res.entry));
              draw();
            } }, 'Log again')),
          h('span', { class: 'muted' }, `${kcalStr(item.kcal)} · ${g(item.protein)} protein`))))) : null,
      ['dish', 'shake', 'addon'].map((kind) => {
        const list = recipes.filter((r) => r.kind === kind);
        return list.length ? h('section', { class: 'panel' }, h('h2', {}, KIND_TITLE[kind]), h('ul', { class: 'recipes' }, list.map((r) => recipeRow(ctx, r, draw)))) : null;
      }),
      h('p', { class: 'muted small-print' }, 'Numbers are per portion. The plan’s recipes use USDA FoodData Central values (your brands may differ a little); “mine” and “edited” recipes use your numbers.'),
    );
  };
  ctx.refresh = draw;
  draw();
}

// "Repeat yesterday" (v1.1): one tap logs everything from the day before again.
// "Yesterday" follows Settings > Day starts at, like every other date in the app.
function repeatYesterday(ctx, after) {
  const from = addDays(ctx.today, -1);
  const t = M.dayTotals(ctx.getData(), from);
  if (!t.count) return null;
  return h('div', { class: 'repeat-day' },
    h('button', { type: 'button', class: 'btn ghost', id: 'repeat-yesterday', onclick: () => {
      let res;
      ctx.update((d) => { res = M.repeatDay(d, { from, to: ctx.today }); return res.data; });
      const ids = res.entries.map((e) => e.id);
      ctx.toast(`Logged yesterday\u2019s ${ids.length} item${ids.length === 1 ? '' : 's'} again`, {
        label: 'Undo', fn: () => { ctx.update((d) => M.removeMeals(d, ids)); ctx.refresh?.(); },
      });
      after?.();
    } }, `Repeat yesterday (${t.count} item${t.count === 1 ? '' : 's'}, ${kcalStr(t.kcal)})`));
}

function quickAdd(ctx, after) {
  const err = h('p', { class: 'field-hint', role: 'alert' });
  const field = (id, label, attrs) => h('label', { class: 'qa-field', for: id }, h('span', {}, label), h('input', { id, type: 'text', autocomplete: 'off', ...attrs }));
  const form = h('form', { class: 'quick-add', onsubmit: (e) => {
    e.preventDefault();
    const v = (id) => form.querySelector(`#${id}`).value;
    let res;
    ctx.update((d) => {
      res = M.logCustom(d, { name: v('qa-name'), kcal: v('qa-kcal'), protein: v('qa-protein'), carbs: v('qa-carbs'), fat: v('qa-fat') }, ctx.today);
      return res.data || d;
    });
    if (res.error) { err.textContent = res.error; return; }
    err.textContent = '';
    form.reset();
    ctx.toast(`Logged ${res.entry.name}`, undoAction(ctx, res.entry));
    after?.();
  } },
  field('qa-name', 'What was it?', { placeholder: 'e.g. Chipotle bowl', maxlength: '120' }),
  h('div', { class: 'qa-grid' },
    field('qa-kcal', 'Calories', { inputmode: 'numeric', placeholder: '0' }),
    field('qa-protein', 'Protein (g)', { inputmode: 'decimal', placeholder: '0' }),
    field('qa-carbs', 'Carbs (g)', { inputmode: 'decimal', placeholder: 'optional' }),
    field('qa-fat', 'Fat (g)', { inputmode: 'decimal', placeholder: 'optional' })),
  err,
  h('button', { type: 'submit', class: 'btn' }, 'Log it'));
  return h('details', { class: 'panel quick-add-wrap' }, h('summary', {}, 'Quick add (eating out)'), form);
}

// ---------- recipe page ----------
export function renderRecipe(app, ctx, id) {
  const r = C.findIn(ctx.getData(), id);
  if (!r) { location.hash = '#/meals'; return; }
  const n = r.per;
  const portionsWord = r.portions === 1 ? 'Makes 1' : `Makes ${r.portions} portions`;
  fill(app, // fill() skips the parts that are null; native append would print "null"
    h('p', { class: 'back' }, h('a', { href: '#/meals' }, '‹ Meals')),
    h('header', { class: 'page-head recipe-head' },
      h('div', { class: 'recipe-top' }, h('h1', {}, r.name), starButton(ctx, r)),
      h('p', { class: 'muted' }, [r.style, portionsWord, r.source === 'edited' ? 'your edited version' : r.source === 'custom' ? 'your recipe' : null].filter(Boolean).join(' · '))),
    r.flag ? h('p', { class: 'panel flag' }, r.flag) : null,
    h('section', { class: 'panel' },
      h('h2', {}, 'Per portion'),
      h('div', { class: 'macros' },
        h('div', {}, h('strong', {}, Math.round(n.kcal).toLocaleString()), h('span', {}, 'kcal')),
        h('div', {}, h('strong', {}, Math.round(n.protein)), h('span', {}, 'g protein')),
        h('div', {}, h('strong', {}, fmtG(n.carbs)), h('span', {}, 'g carbs')),
        h('div', {}, h('strong', {}, fmtG(n.fat)), h('span', {}, 'g fat'))),
      r.planEstimate && (r.planEstimate.kcal || r.planEstimate.protein)
        ? h('p', { class: 'muted small-print' }, `Plan's rough estimate: ${[r.planEstimate.kcal ? `~${r.planEstimate.kcal} kcal` : '', r.planEstimate.protein ? `~${r.planEstimate.protein} g protein` : ''].filter(Boolean).join(', ')}.`)
        : null,
      logButtons(ctx, r)),
    r.ingredients.length ? h('section', { class: 'panel' }, h('h2', {}, 'Ingredients'), h('ul', { class: 'ingredients' }, r.ingredients.map((i) => h('li', {}, i.text)))) : null,
    r.steps.length ? h('section', { class: 'panel' }, h('h2', {}, 'Steps'), h('ol', { class: 'steps' }, r.steps.map((s) => h('li', {}, s)))) : null,
    r.notes?.length ? h('section', { class: 'panel' }, h('h2', {}, 'Notes'), h('ul', { class: 'notes' }, r.notes.map((s) => h('li', {}, s)))) : null,
    recipeActions(ctx, r),
  );
}

// Edit for every recipe; Reset to original for an edited built-in; Delete for my own; Copy as text.
function recipeActions(ctx, r) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(C.recipeToText(r));
      ctx.toast('Copied in the import format.');
    } catch { ctx.toast("Couldn't copy on this device."); }
  };
  return h('section', { class: 'panel recipe-actions' },
    h('h2', {}, 'This recipe'),
    h('a', { class: 'btn ghost', href: `#/recipe-edit/${r.id}`, id: 'edit-recipe' }, 'Edit'),
    r.source === 'edited' ? h('button', { type: 'button', class: 'btn ghost', id: 'reset-recipe', onclick: () => {
      if (!confirm(`Reset "${r.name}" to the plan's original? Your changes to it will be lost. Meals you've logged keep their numbers.`)) return;
      ctx.update((d) => C.resetRecipe(d, r.id));
      ctx.toast('Back to the original.');
      ctx.redraw();
    } }, 'Reset to original') : null,
    r.source === 'custom' ? h('button', { type: 'button', class: 'btn ghost', id: 'delete-recipe', onclick: () => {
      if (!confirm(`Delete "${r.name}"? Meals you've logged keep their numbers.`)) return;
      let res;
      ctx.update((d) => { res = C.deleteRecipe(d, r.id); return res.data; });
      location.hash = '#/meals';
      ctx.toast(`Deleted ${r.name}.`, { label: 'Undo', fn: () => { ctx.update((d) => C.restoreRecipe(d, res.removed, res)); location.hash = `#/recipe/${r.id}`; } });
    } }, 'Delete') : null,
    navigator.clipboard ? h('button', { type: 'button', class: 'btn link', id: 'copy-recipe', onclick: copy }, 'Copy as text') : null);
}

// ---------- shopping list ----------
export function renderShopping(app, ctx) {
  const wrap = h('div');
  app.append(wrap);
  const draw = () => {
    const data = ctx.getData();
    const shopping = M.cleanShopping(data.shopping);
    const recipes = C.allRecipes(data);
    const sections = M.buildShoppingList(shopping, recipes);
    const picked = Object.keys(shopping.counts).length;
    const stepper = (r) => {
      const n = shopping.counts[r.id] || 0;
      const set = (v) => { ctx.update((d) => M.setShoppingCount(d, r.id, v)); draw(); };
      const unit = r.kind === 'dish' ? (n === 1 ? 'batch' : 'batches') : n === 1 ? 'shake' : r.kind === 'shake' ? 'shakes' : 'servings';
      return h('li', { class: 'pick-row' + (n ? ' on' : ''), 'data-recipe': r.id },
        h('span', {}, r.name, r.portions > 1 ? h('small', { class: 'muted block' }, `${r.portions} portions a batch`) : null),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', class: 'chip', 'aria-label': `Fewer ${r.name}`, disabled: !n, onclick: () => set(n - 1) }, '−'),
          h('span', { class: 'target-val', 'aria-label': `${n} ${unit}` }, n),
          h('button', { type: 'button', class: 'chip', 'aria-label': `More ${r.name}`, onclick: () => set(n + 1) }, '+')));
    };
    const visible = sections.map((s) => ({ ...s, items: s.items.filter((i) => !(shopping.hidePantry && i.pantry)) })).filter((s) => s.items.length);
    const hiddenCount = sections.reduce((a, s) => a + s.items.filter((i) => i.pantry).length, 0);
    fill(wrap,
      h('p', { class: 'back' }, h('a', { href: '#/meals' }, '‹ Meals')),
      h('header', { class: 'page-head' }, h('h1', {}, 'Shopping list'), h('p', { class: 'muted' }, 'Pick the dishes for the week. The list adds everything up.')),
      h('details', { class: 'panel', open: picked === 0 },
        h('summary', {}, picked ? `Dishes picked: ${picked}` : 'Pick dishes'),
        ['dish', 'shake', 'addon'].map((kind) => h('div', {},
          h('h2', {}, KIND_TITLE[kind]),
          h('ul', { class: 'picks' }, recipes.filter((r) => r.kind === kind).map(stepper))))),
      sections.length
        ? h('section', { class: 'panel shop-list' },
          h('label', { class: 'row' },
            h('span', {}, 'Hide pantry items', h('small', { class: 'muted block' }, hiddenCount ? `${hiddenCount} item${hiddenCount === 1 ? '' : 's'} you probably have (spices, sauces, oil)` : 'None on this list')),
            h('input', { type: 'checkbox', role: 'switch', id: 'hide-pantry', checked: shopping.hidePantry,
              onchange: (e) => { ctx.update((d) => M.updateShopping(d, { hidePantry: e.target.checked })); draw(); } })),
          visible.map((s) => h('div', { class: 'shop-section' },
            h('h2', {}, s.label),
            h('ul', {}, s.items.map((i) => {
              const ticked = shopping.ticked.includes(i.key);
              return h('li', { class: 'shop-item' + (ticked ? ' ticked' : '') },
                h('label', {},
                  h('input', { type: 'checkbox', checked: ticked, 'data-key': i.key,
                    onchange: () => { ctx.update((d) => M.toggleTick(d, i.key)); draw(); } }),
                  h('span', { class: 'shop-name' }, i.name, i.pantry ? h('span', { class: 'tag' }, 'pantry') : null),
                  h('span', { class: 'shop-qty muted' }, i.hasQty ? M.formatQty(i.qty, i.unit) : '')),
                h('small', { class: 'muted shop-from' }, i.from.join(', ')));
            })))),
          h('div', { class: 'shop-actions' },
            h('button', { type: 'button', class: 'btn ghost small', onclick: () => { ctx.update((d) => M.updateShopping(d, { ticked: [] })); draw(); } }, 'Untick all'),
            h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
              if (confirm('Clear the dishes and ticks from this list?')) { ctx.update((d) => M.updateShopping(d, { counts: {}, ticked: [] })); draw(); }
            } }, 'Start a new list')))
        : h('p', { class: 'muted panel' }, 'Nothing picked yet.'),
    );
  };
  draw();
}

// ---------- calorie calibration ----------
export function renderCalibration(app, ctx) {
  const data = ctx.getData();
  const weeks = M.calorieWeeks(data, ctx.today, 6);
  const last7 = M.recentAverage(data, ctx.today, 7);
  const last28 = M.recentAverage(data, ctx.today, 28);
  const anyWeight = weeks.some((w) => w.avgWeight !== null);
  const avgLine = (label, a) => h('div', { class: 'sum-row' }, h('span', {}, label),
    h('span', { class: 'sum-val' }, a.daysLogged ? `${a.kcal.toLocaleString()} kcal a day (${a.daysLogged} day${a.daysLogged === 1 ? '' : 's'} logged)` : 'nothing logged'));
  app.append(
    h('p', { class: 'back' }, h('a', { href: '#/meals' }, '‹ Meals')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Calorie check'),
      h('p', { class: 'muted' }, 'Your plan suggests logging food for 2–3 weeks to check that your calories give about 0.5–1.5 lb a week of loss. Only days with something logged count.')),
    h('section', { class: 'panel' }, h('ul', { class: 'summary' }, h('li', {}, avgLine('Last 7 days', last7)), h('li', {}, avgLine('Last 28 days', last28)))),
    h('section', { class: 'panel' },
      h('h2', {}, 'By week'),
      h('table', { class: 'calib' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Week of'), h('th', {}, 'Calories a day'), h('th', {}, 'Days logged'), h('th', {}, 'Weight (avg)'))),
        h('tbody', {}, weeks.map((w, i) => h('tr', {},
          h('td', {}, fmtDay(w.start)),
          h('td', {}, w.avgKcal === null ? '–' : w.avgKcal.toLocaleString()),
          h('td', {}, String(w.daysLogged)),
          h('td', { class: 'weight-col' }, w.avgWeight === null ? '–' : `${w.avgWeight} lb`,
            w.avgWeight !== null && weeks[i + 1]?.avgWeight != null ? h('small', { class: 'muted block' }, `${signed(w.avgWeight - weeks[i + 1].avgWeight)} lb`) : null))))),
      h('p', { class: 'muted small-print' }, anyWeight
        ? 'Weight is the average of that week’s weigh-ins, with the change from the week before underneath. Compare it with the calories beside it: about 0.5–1.5 lb a week down is the plan’s range.'
        : 'Add weigh-ins on the Body tab and each week’s average weight shows here, next to the calories.')),
  );
}

