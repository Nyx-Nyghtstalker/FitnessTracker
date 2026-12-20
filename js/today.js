// Daily check-in screen and week view. Every field is optional and saves as
// soon as it changes. Missed days are neutral grey; nothing is ever red.
import { h, fill } from './dom.js';
import * as C from './checkin.js';
import { addDays, isDateString, parseDate, weekStart } from './dates.js';
import * as M from './meals.js';
import { checkDue } from './body.js';
import { weeklyTarget } from './workouts.js';
import { backupNudge, backupNudgeText } from './storage.js';

const fmtDay = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
const shortDay = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const PREFILL_NAMES = { steps: 'steps', protein: 'protein', water: 'water', energy: 'energy', knee: 'knee pain' };
const one = (x) => (Math.round(x * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });

// ctx: { getData(), update(fn) -> data, today: 'YYYY-MM-DD', arg: hash argument }
export function renderToday(app, ctx) {
  const { today } = ctx;
  const date = isDateString(ctx.arg) && ctx.arg <= today ? ctx.arg : today;
  let weekOf = date;
  const status = h('span', { class: 'save-status muted', 'aria-live': 'polite' });
  let statusTimer;

  const save = (field, value) => {
    ctx.update((d) => C.setField(d, date, field, value));
    status.textContent = 'Saved';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.textContent = ''; }, 1500);
    renderWeek();
  };
  const current = () => C.getCheckin(ctx.getData(), date);

  // A row of toggle buttons. Tapping the selected one clears it.
  function chips(field, options, { cols, getValue, onPick } = {}) {
    const group = h('div', { class: 'chips', role: 'group', style: cols ? `--cols:${cols}` : null });
    const paint = () => {
      const v = getValue ? getValue() : current()[field];
      for (const b of group.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v)));
    };
    for (const o of options) {
      group.append(h('button', {
        type: 'button', class: 'chip', 'data-v': String(o.id),
        onclick: () => {
          if (onPick) onPick(o.id);
          else save(field, current()[field] === o.id ? null : o.id);
          paint();
        },
      }, o.label));
    }
    paint();
    group.paint = paint;
    return group;
  }

  // Text box that saves valid input as you type, and flags (not saves) bad input.
  function textField(field, parse, { badHint, ...attrs }) {
    const hint = h('small', { class: 'field-hint' });
    const input = h('input', {
      ...attrs, value: current()[field] ?? '',
      oninput: () => {
        const v = parse(input.value);
        const bad = v === undefined;
        input.setAttribute('aria-invalid', String(bad));
        hint.textContent = bad ? badHint : '';
        if (!bad) save(field, v);
      },
    });
    return { input, hint };
  }

  const c = current();
  const steps = textField('steps', C.parseSteps, {
    id: 'f-steps', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'e.g. 8000', badHint: 'Whole number of steps.',
  });
  const water = textField('water', C.parseWater, {
    id: 'f-water', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', badHint: 'Liters, e.g. 2.5',
  });
  const nudgeWater = (delta) => {
    const now = current().water ?? 0;
    const next = Math.max(0, Math.min(20, Math.round((now + delta) * 4) / 4));
    water.input.value = String(next);
    water.input.setAttribute('aria-invalid', 'false');
    water.hint.textContent = '';
    save('water', next);
  };

  const stretchHint = h('small', { class: 'field-hint muted' });
  const paintStretchHint = () => {
    stretchHint.textContent = C.stretchedOn(ctx.getData(), date).auto ? 'Filled in from your stretch timer.' : '';
  };
  const stretched = chips('stretched', [{ id: true, label: 'Yes' }, { id: false, label: 'No' }], {
    getValue: () => C.stretchedOn(ctx.getData(), date).value,
    onPick: (v) => {
      const set = current().stretched;
      save('stretched', set === v ? null : v);
      paintStretchHint();
    },
  });
  paintStretchHint();

  let noteTimer;
  const note = h('textarea', {
    id: 'f-note', rows: '2', placeholder: 'Optional', maxlength: '2000',
    oninput: () => { clearTimeout(noteTimer); noteTimer = setTimeout(() => save('note', note.value), 400); },
    onblur: () => { clearTimeout(noteTimer); if (note.value !== current().note) save('note', note.value); },
  });
  note.value = c.note;

  const field = (label, control, extra) =>
    h('div', { class: 'field' }, h('div', { class: 'field-label' }, label, extra || null), control);

  // One-tap check-in (v1.1): fill the empty fields from the last check-in.
  const prefill = () => {
    const data = ctx.getData();
    const last = C.lastCheckinBefore(data, date);
    if (!last) return null;
    const cur = current();
    const fields = C.PREFILL_FIELDS.filter((f) => cur[f] == null && last.checkin[f] != null);
    if (!fields.length) return null;
    const names = fields.map((f) => PREFILL_NAMES[f]);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    return h('div', { class: 'prefill', id: 'prefill' },
      h('button', { type: 'button', class: 'btn ghost', id: 'prefill-btn', onclick: () => {
        const before = ctx.getData().checkins?.[date] || null;
        ctx.update((d) => C.prefillFromLast(d, date).data);
        ctx.redraw();
        ctx.toast('Filled in from your last check-in.', { label: 'Undo', fn: () => { ctx.update((d) => C.restoreCheckin(d, date, before)); ctx.redraw(); } });
      } }, `Same as ${shortDay(last.date)}`),
      h('small', { class: 'muted' }, `Fills ${list}. Then change only what\u2019s different.`));
  };

  // Backup nudge (v1.1): a gentle line after 7 days without a backup. Tap saves one; × hides it for a week.
  const nudge = date === today ? backupNudge(ctx.getData()) : null;
  const nudgeEl = nudge && ctx.backup ? h('div', { class: 'nudge', id: 'backup-nudge' },
    h('button', { type: 'button', class: 'nudge-go', id: 'backup-nudge-go', onclick: () => ctx.backup() }, backupNudgeText(nudge)),
    h('button', { type: 'button', class: 'nudge-off', 'aria-label': 'Not now', onclick: () => {
      ctx.update((d) => ({ ...d, backupNudgeOffAt: new Date().toISOString() }));
      document.getElementById('backup-nudge')?.remove();
    } }, '×')) : null;

  // Launchpad (v1.1): the three things done most, one tap each.
  const launch = (id, href, icon, label) => h('a', { class: 'launch', id, href }, h('span', { class: 'icon', 'aria-hidden': 'true' }, icon), label);
  const launchpad = date === today ? h('nav', { class: 'launchpad', 'aria-label': 'Quick start' },
    launch('go-meal', '#/meals', '🍽️', 'Log meal'),
    launch('go-workout', ctx.getData().sessionDraft ? '#/session' : '#/train', '💪', ctx.getData().sessionDraft ? 'Resume workout' : 'Start workout'),
    launch('go-stretch', '#/stretch', '🧘', 'Stretch')) : null;

  const weekEl = h('section', { class: 'panel week-view', 'aria-label': 'Week view' });
  // Collapsed to one line by default so the check-in stays near the top; tap to open.
  const foodEl = h('details', { class: 'panel food', id: 'food' });

  app.append(...[
    h('header', { class: 'page-head' },
      h('h1', {}, date === today ? 'Today' : fmtDay(date)),
      date === today ? h('p', { class: 'day-of' }, fmtDay(date)) : null,
      h('p', { class: 'muted' },
        date === today ? 'Every field is optional. Saves as you go. ' : h('a', { href: '#/today' }, 'Back to today'),
        status)),
    // First run (v1.0.2): the personal numbers start blank and are set once in Settings.
    date === today && !ctx.getData().settings.setupDone
      ? h('a', { class: 'check-due', id: 'setup-due', href: '#/settings' }, 'First time here? Set up your plan in Settings')
      : null,
    // Only when a 4-week check-in is waiting (v0.4.1); tapping opens the Body tab card.
    date === today && checkDue(ctx.getData(), today)
      ? h('a', { class: 'check-due', id: 'check-due', href: '#/body' }, '4-week check-in ready')
      : null,
    nudgeEl,
    launchpad,
    // The check-in sits right under the launchpad (v1.1); the food line follows it.
    h('section', { class: 'panel checkin', id: 'checkin' },
      prefill(),
      field('Workout', h('div', {}, chips('workout', C.WORKOUTS, { cols: 3 }),
        (ctx.getData().sessions || []).some((s) => s.date === date && (s.quick ? '10min' : s.workout) === c.workout)
          ? h('small', { class: 'field-hint muted', id: 'workout-auto' }, 'Filled in from your workout log.') : null)),
      field(h('label', { for: 'f-steps' }, 'Steps'), h('div', {}, steps.input, steps.hint)),
      field('Protein', chips('protein', C.PROTEIN, { cols: 3 })),
      field(h('label', { for: 'f-water' }, 'Water'),
        h('div', {},
          h('div', { class: 'stepper' },
            h('button', { type: 'button', class: 'chip', 'aria-label': 'Less water', onclick: () => nudgeWater(-0.25) }, '−'),
            water.input, h('span', { class: 'unit' }, 'L'),
            h('button', { type: 'button', class: 'chip', 'aria-label': 'More water', onclick: () => nudgeWater(0.25) }, '+')),
          water.hint)),
      field('Stretched', h('div', {}, stretched, stretchHint)),
      field('Energy', chips('energy', [1, 2, 3, 4, 5].map((n) => ({ id: n, label: String(n) })), { cols: 5 }),
        h('small', { class: 'muted' }, ' 1 low · 5 great')),
      field('Knee pain', chips('knee', Array.from({ length: 11 }, (_, n) => ({ id: n, label: String(n) })), { cols: 6 }),
        h('small', { class: 'muted' }, ' 0 none · 10 worst')),
      field(h('label', { for: 'f-note' }, 'Note'), note)),
    foodEl,
    weekEl,
  ].filter(Boolean));
  renderWeek();
  renderFood();
  ctx.refresh = () => { renderFood(); renderWeek(); };

  // Calories and protein as the main numbers, carbs and fat as a small line.
  // A met range looks done; going above the calorie range is shown plainly, never red.
  function renderFood() {
    const data = ctx.getData();
    const t = M.dayTotals(data, date);
    const tg = data.settings.targets;
    const meter = (label, value, unit, min, max, aboveIsDone) => {
      if (!M.hasTarget(min, max)) {
        return h('div', { class: 'meter', 'data-meter': label.toLowerCase() },
          h('div', { class: 'meter-top' },
            h('span', { class: 'meter-label' }, label),
            h('span', { class: 'meter-val' }, h('strong', {}, Math.round(value).toLocaleString()), ` ${unit}`)),
          h('small', { class: 'muted' }, 'No target yet: ', h('a', { href: '#/settings' }, 'set one in Settings')));
      }
      const p = M.rangeProgress(value, min, max);
      const done = p.state === 'inRange' || (p.state === 'above' && aboveIsDone);
      const cls = done ? 'done' : p.state;
      return h('div', { class: `meter ${cls}`, 'data-meter': label.toLowerCase() },
        h('div', { class: 'meter-top' },
          h('span', { class: 'meter-label' }, label),
          h('span', { class: 'meter-val' }, h('strong', {}, Math.round(value).toLocaleString()), ` ${unit}`, done ? h('span', { class: 'tick', 'aria-label': 'target met' }, ' ✓') : null)),
        h('div', { class: 'bar-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(min), 'aria-valuenow': String(Math.min(Math.round(value), min)), 'aria-label': `${label} towards ${min}` },
          h('div', { class: 'bar-fill', style: `width:${Math.round(p.ratio * 100)}%` })),
        h('small', { class: 'muted' }, `Target ${min.toLocaleString()}–${max.toLocaleString()} ${unit}`
          + (p.state === 'below' ? ` · ${Math.round(min - value).toLocaleString()} to go` : '')));
    };
    // One-line summary: "760 kcal to go · 55 g protein to go"; a met range shows the number with ✓.
    const toGo = (value, min, max, unit, aboveIsDone) => {
      if (!M.hasTarget(min, max)) return `${Math.round(value).toLocaleString()} ${unit}`;
      const p = M.rangeProgress(value, min, max);
      if (p.state === 'below') return `${Math.round(min - value).toLocaleString()} ${unit} to go`;
      return `${Math.round(value).toLocaleString()} ${unit}${p.state === 'inRange' || aboveIsDone ? ' ✓' : ''}`;
    };
    fill(foodEl,
      h('summary', { class: 'food-sum' },
        h('span', { class: 'food-sum-label' }, date === today ? 'Food today' : 'Food'),
        h('span', { class: 'food-sum-val', id: 'food-sum-val' },
          toGo(t.kcal, tg.kcalMin, tg.kcalMax, 'kcal', false), ' · ', toGo(t.protein, tg.proteinMin, tg.proteinMax, 'g protein', true))),
      h('div', { class: 'food-head' }, h('span', { class: 'muted small-print' }, `${t.count} item${t.count === 1 ? '' : 's'} logged`),
        date === today ? h('a', { class: 'chip link-chip', href: '#/meals' }, '+ Log food') : null),
      meter('Calories', t.kcal, 'kcal', tg.kcalMin, tg.kcalMax, false),
      meter('Protein', t.protein, 'g', tg.proteinMin, tg.proteinMax, true),
      h('p', { class: 'macro-line muted' }, `Carbs ${Math.round(t.carbs)} g · Fat ${Math.round(t.fat)} g`,
        t.macrosComplete ? '' : ' (some quick-add items had no carbs/fat)'),
      t.items.length
        ? h('ul', { class: 'food-items' }, t.items.map((m) => h('li', {},
          h('span', {}, m.name, m.recipeId && m.portion !== 1 ? h('span', { class: 'muted' }, ` × ${m.portion === 0.5 ? '½' : m.portion === 1.5 ? '1½' : m.portion}`) : null),
          h('span', { class: 'muted' }, `${m.kcal} kcal · ${Math.round(m.protein)} g`),
          h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${m.name}`, onclick: () => {
            let removed;
            ctx.update((d) => { const r = M.removeMeal(d, m.id); removed = r.removed; return r.data; });
            renderFood();
            ctx.toast(`Removed ${m.name}`, { label: 'Undo', fn: () => { ctx.update((d) => M.restoreMeal(d, removed)); renderFood(); } });
          } }, '×'))))
        : h('p', { class: 'muted' }, 'Nothing logged yet.'),
    );
  }

  function renderWeek() {
    const data = ctx.getData();
    const w = C.weekSummary(data, weekOf, today, weeklyTarget(data, weekOf));
    const atThisWeek = w.start >= weekStart(today);
    const rows = [];
    const row = (label, value, bar) =>
      rows.push(h('li', {}, h('div', { class: 'sum-row' }, h('span', {}, label), h('span', { class: 'sum-val' }, value)), bar || null));

    const walks = w.walks ? ` · ${w.walks} walk${w.walks > 1 ? 's' : ''}` : '';
    row('Workouts', `${w.workouts} of ${w.target}${w.workouts >= w.target ? ' ✓' : ''}${walks}`,
      h('div', { class: 'bar-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(w.target), 'aria-valuenow': String(Math.min(w.workouts, w.target)) },
        h('div', { class: 'bar-fill', style: `width:${Math.round(w.workoutProgress * 100)}%` })));
    row('Stretched', `${w.stretchedDays} of ${w.daysSoFar} day${w.daysSoFar === 1 ? '' : 's'}`);
    if (w.protein.logged) row('Protein', `hit ${w.protein.hit}, close ${w.protein.close} of ${w.protein.logged}`);
    if (w.avgSteps != null) row('Steps', `${Math.round(w.avgSteps).toLocaleString()} a day`);
    if (w.avgWater != null) row('Water', `${one(w.avgWater)} L a day`);
    if (w.avgEnergy != null) row('Energy', `${one(w.avgEnergy)} / 5`);
    if (w.avgKnee != null) row('Knee pain', `${one(w.avgKnee)} / 10`);

    const rangeLabel = `${parseDate(w.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${parseDate(w.end).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
    fill(weekEl,
      h('div', { class: 'week-head' },
        h('button', { type: 'button', class: 'chip nav-btn', 'aria-label': 'Previous week', onclick: () => { weekOf = addDays(w.start, -7); renderWeek(); } }, '‹'),
        h('h2', {}, atThisWeek ? 'This week' : rangeLabel),
        h('button', { type: 'button', class: 'chip nav-btn', 'aria-label': 'Next week', disabled: atThisWeek, onclick: () => { weekOf = addDays(w.start, 7); renderWeek(); } }, '›')),
      h('div', { class: 'week-grid' },
        w.days.map((d) => {
          const kind = d.checkin.workout;
          const cls = ['wday',
            d.future ? 'future' : '',
            d.date === date ? 'sel' : '',
            C.COUNTS_AS_WORKOUT.has(kind) ? 'w-count' : kind === 'walk' ? 'w-walk' : kind ? 'w-rest' : 'w-none'].join(' ');
          const label = C.WORKOUTS.find((x) => x.id === kind);
          const desc = `${fmtDay(d.date)}: ${label ? label.label : d.hasCheckin ? 'checked in' : 'nothing logged'}${d.stretched ? ', stretched' : ''}`;
          return h('button', {
            type: 'button', class: cls, disabled: d.future, 'aria-label': desc,
            onclick: () => { location.hash = d.date === today ? '#/today' : `#/today/${d.date}`; },
          },
          h('span', { class: 'wd' }, d.weekday),
          h('span', { class: 'mark' }, label ? label.short : d.hasCheckin ? '•' : ''),
          h('span', { class: 'num' }, d.dayOfMonth),
          h('span', { class: 'sdot' + (d.stretched ? ' on' : '') }));
        })),
      h('p', { class: 'legend muted' },
        h('span', { class: 'lg w-count' }), 'workout ', h('span', { class: 'lg w-walk' }), 'walk ',
        h('span', { class: 'lg sd' }), 'stretched'),
      h('ul', { class: 'summary' }, rows),
    );
  }
}
