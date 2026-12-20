// New recipe, Edit recipe and Import recipe screens (Phase 6, D-029).
// The rules live in js/custom-recipes.js; this file is only the forms.
import { h } from './dom.js';
import * as C from './custom-recipes.js';

const KIND_WORD = { dish: 'dish', shake: 'shake', addon: 'add-on' };
let pendingDraft = null; // an import handed to the form with "Edit before saving"

// Text box -> number: '' is "not given" (null); anything else that isn't a number stays NaN so validation catches it.
const numOrNull = (v) => {
  const t = C.plainNumbers(String(v ?? '').trim()).replace(/\s*(kcal|g)$/i, '');
  return t === '' ? null : Number(t);
};
const show = (n) => (n == null ? '' : String(n));

function field(id, label, input, hint) {
  return h('div', { class: 'form-field' },
    h('label', { for: id }, label, hint ? h('small', { class: 'muted' }, ` ${hint}`) : null),
    input);
}

// id: a recipe id to edit, or null for a new one.
export function renderRecipeForm(app, ctx, id) {
  const data = ctx.getData();
  const existing = id ? C.findIn(data, id) : null;
  if (id && !existing) { location.hash = '#/meals'; return; }
  const start = existing || pendingDraft || { name: '', kind: 'dish', style: '', portions: 4, per: { kcal: null, protein: null, carbs: null, fat: null }, ingredients: [], steps: [], notes: [] };
  const fromImport = !existing && !!pendingDraft;
  pendingDraft = null;
  const back = existing ? `#/recipe/${existing.id}` : '#/meals';

  const input = (key, value, attrs = {}) => h('input', { id: `re-${key}`, type: 'text', autocomplete: 'off', value: show(value), ...attrs });
  const area = (key, lines, rows) => {
    const el = h('textarea', { id: `re-${key}`, rows: String(rows), autocomplete: 'off' });
    el.value = lines.join('\n');
    return el;
  };
  const err = h('p', { class: 'form-error', role: 'alert', id: 're-error', tabindex: '-1' });
  const form = h('form', { class: 'recipe-form', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const v = (k) => form.querySelector(`#re-${k}`).value;
    const draft = {
      name: v('name'), kind: v('kind'), style: v('style'), portions: numOrNull(v('portions')),
      per: { kcal: numOrNull(v('kcal')), protein: numOrNull(v('protein')), carbs: numOrNull(v('carbs')), fat: numOrNull(v('fat')) },
      ingredients: C.ingredientsFromLines(v('ingredients'), start.ingredients),
      steps: C.linesOf(v('steps')),
      notes: C.linesOf(v('notes')),
    };
    let res;
    ctx.update((d) => { res = C.saveRecipe(d, existing ? existing.id : null, draft); return res.data || d; });
    if (res.error) { err.textContent = res.error; err.focus?.(); return; }
    ctx.toast(existing ? 'Recipe saved.' : `Added ${draft.name.trim()}.`);
    location.hash = `#/recipe/${res.id}`;
  } },
  field('re-name', 'Name', input('name', start.name, { maxlength: String(C.LIMITS.name) })),
  h('div', { class: 'form-grid' },
    field('re-kind', 'Type', h('select', { id: 're-kind' }, C.KINDS.map((k) => h('option', { value: k.id, selected: k.id === start.kind }, k.label)))),
    field('re-portions', 'Portions', input('portions', start.portions, { inputmode: 'numeric' }))),
  field('re-style', 'Style', input('style', start.style, { maxlength: String(C.LIMITS.style), placeholder: 'e.g. Mexican (optional)' })),
  h('fieldset', { class: 'form-set' },
    h('legend', {}, 'Per portion'),
    h('div', { class: 'form-grid' },
      field('re-kcal', 'Calories', input('kcal', start.per?.kcal, { inputmode: 'numeric' })),
      field('re-protein', 'Protein (g)', input('protein', start.per?.protein, { inputmode: 'decimal' })),
      field('re-carbs', 'Carbs (g)', input('carbs', start.per?.carbs, { inputmode: 'decimal', placeholder: 'optional' })),
      field('re-fat', 'Fat (g)', input('fat', start.per?.fat, { inputmode: 'decimal', placeholder: 'optional' })))),
  field('re-ingredients', 'Ingredients', area('ingredients', start.ingredients.map((i) => i.text), 8), 'one per line, amount first'),
  field('re-steps', 'Steps', area('steps', start.steps, 6), 'one per line'),
  field('re-notes', 'Notes', area('notes', start.notes || [], 3), 'optional, one per line'),
  err,
  h('button', { type: 'submit', class: 'btn', id: 're-save' }, existing ? 'Save changes' : 'Save recipe'),
  h('a', { class: 'btn ghost', href: back }, 'Cancel'));

  app.append(
    h('p', { class: 'back' }, h('a', { href: back }, existing ? `‹ ${existing.name}` : '‹ Meals')),
    h('header', { class: 'page-head' },
      h('h1', {}, existing ? 'Edit recipe' : 'New recipe'),
      h('p', { class: 'muted' }, existing?.source === 'builtin' || existing?.source === 'edited'
        ? 'This is one of the plan’s recipes. Your changes are kept as your version; “Reset to original” on the recipe page brings the plan’s version back.'
        : fromImport ? 'From your import. Check it over, then save.' : 'Numbers are per portion. Meals you log keep the numbers they had, so changing a recipe later never changes past days.')),
    h('section', { class: 'panel' }, form));
}

export function renderImport(app, ctx) {
  const box = h('textarea', { id: 'import-text', rows: '14', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'import-help',
    placeholder: 'Recipe: …\nPortions: 4\nPer portion: 520 kcal, 48 g protein\n\nIngredients:\n- …\n\nSteps:\n1. …' });
  const out = h('div', { id: 'import-result', 'aria-live': 'polite' });
  const read = () => {
    const res = C.parseRecipeText(box.value);
    const checked = res.draft ? C.validateDraft(res.draft) : null;
    if (res.error || checked?.error) {
      out.replaceChildren(h('p', { class: 'form-error', role: 'alert' }, res.error || checked.error));
      return;
    }
    const d = checked.recipe;
    const shopCount = d.ingredients.filter((i) => i.shop).length;
    const macros = [`${d.per.kcal.toLocaleString()} kcal`, `${d.per.protein} g protein`, d.per.carbs != null ? `${d.per.carbs} g carbs` : null, d.per.fat != null ? `${d.per.fat} g fat` : null].filter(Boolean).join(' · ');
    out.replaceChildren(h('section', { class: 'panel import-preview' },
      h('h2', {}, 'Preview'),
      h('p', { class: 'preview-name', id: 'import-name' }, d.name),
      h('p', { class: 'muted' }, [d.style, `${d.portions} portion${d.portions === 1 ? '' : 's'}`, KIND_WORD[d.kind]].filter(Boolean).join(' · ')),
      h('p', {}, `Per portion: ${macros}`),
      h('p', { class: 'muted' }, `${d.ingredients.length} ingredient${d.ingredients.length === 1 ? '' : 's'} (${shopCount} for the shopping list) · ${d.steps.length} step${d.steps.length === 1 ? '' : 's'}${d.notes.length ? ` · ${d.notes.length} note${d.notes.length === 1 ? '' : 's'}` : ''}`),
      res.warnings.length ? h('ul', { class: 'warnings' }, res.warnings.map((w) => h('li', {}, w))) : null,
      h('button', { type: 'button', class: 'btn', id: 'import-save', onclick: () => {
        let saved;
        ctx.update((data) => { saved = C.saveRecipe(data, null, res.draft); return saved.data || data; });
        if (saved.error) { out.prepend(h('p', { class: 'form-error', role: 'alert' }, saved.error)); return; }
        ctx.toast(`Added ${d.name}.`);
        location.hash = `#/recipe/${saved.id}`;
      } }, 'Save recipe'),
      h('button', { type: 'button', class: 'btn ghost', id: 'import-edit', onclick: () => { pendingDraft = res.draft; location.hash = '#/recipe-new'; } }, 'Edit before saving')));
    out.querySelector('#import-save').focus();
  };
  app.append(
    h('p', { class: 'back' }, h('a', { href: '#/meals' }, '‹ Meals')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Import recipe'),
      h('p', { class: 'muted', id: 'import-help' }, 'Paste a recipe written in the import format (for example, one Claude wrote for you), then tap Read it.')),
    h('section', { class: 'panel' },
      h('label', { for: 'import-text', class: 'form-label' }, 'Recipe text'),
      box,
      h('button', { type: 'button', class: 'btn', id: 'import-read', onclick: read }, 'Read it')),
    out,
    h('details', { class: 'panel' },
      h('summary', {}, 'The format'),
      h('pre', { class: 'format' }, C.FORMAT_HELP),
      h('p', { class: 'muted small-print' }, 'To ask Claude for one: “Give me a recipe for … in this format”, and paste the format above. ',
        // v1.1: a plain text page with only the prompt, to open and copy on a computer.
        h('a', { href: 'recipe-prompt.txt', id: 'import-guide', target: '_blank', rel: 'noopener' }, 'The ready-made prompt, as plain text'), '.')));
}
