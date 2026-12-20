// Train tab: start or resume a workout, the ramp-up week, knee and level-up hints,
// and links to Levels, Skills roadmap and History. Stretch routines sit below
// (drawn by app.js). Plain numbers everywhere, no streaks.
import { h, fill } from './dom.js';
import * as W from './workouts.js';
import * as P from './workout-plan.js';
import { weekSummary } from './checkin.js';
import { parseDate } from './dates.js';

const fmtLong = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const unitText = (unit, n) => (unit === 'secs' ? `${n} s` : unit === 'steps' ? `${n} steps` : `${n} rep${n === 1 ? '' : 's'}`);

// ctx: { getData(), update(fn), today, toast(), device }
export function renderTrain(app, ctx) {
  const data = ctx.getData();
  const s = data.settings;
  const before = W.isBeforeStart(s.planStart, ctx.today);
  const r = W.rampFor(data, ctx.today);
  const target = W.weeklyTarget(data, ctx.today);
  const done = weekSummary(data, ctx.today, ctx.today, target).workouts;
  const draft = data.sessionDraft;
  const next = W.nextWorkout(data);
  const other = next === 'A' ? 'B' : 'A';
  const flag = W.kneeFlag(data, ctx.today);
  const hints = W.readyHints(data);

  const start = (workout, quick) => () => {
    ctx.device.audio.unlock(); // inside the tap, so the rest timer can beep on iOS
    ctx.device.wakeLock.on();
    ctx.update((d) => W.startDraft(d, { workout, quick, date: ctx.today }));
    location.hash = '#/session';
  };
  const contents = (workout) => {
    const list = W.planSession(data, { workout, date: ctx.today });
    const parts = [`${list.length} exercises`, `about ${r.week <= 4 ? 25 : r.skills ? 55 : 40} min`];
    if (r.skills) parts.push('skills block first');
    if (r.finisher) parts.push('arms and abs finisher');
    if (workout === 'B' && r.carry) parts.push('carry strength');
    return parts.join(' · ');
  };

  app.append(...[
    h('header', { class: 'page-head' }, h('h1', {}, 'Train'),
      h('p', { class: 'muted', id: 'ramp-line' }, before
        ? `Your plan starts ${fmtLong(s.planStart)} (Settings > Workouts). Until then you can still log a session.`
        : `Week ${r.week} of the plan · ${r.sets} sets each${r.heavySets > r.sets ? ` (${r.heavySets} for push-ups, rows and squats)` : ''} · ${done} of ${target} workouts this week`)),
    draft
      ? h('section', { class: 'panel start', id: 'resume' },
        h('h2', {}, 'In progress'),
        h('p', {}, `${P.WORKOUTS[draft.workout].name}${draft.quick ? ' (10-minute version)' : ''}, started ${new Date(draft.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. ${W.loggedCount(draft)} sets logged.`),
        h('a', { class: 'btn', href: '#/session', onclick: () => { ctx.device.audio.unlock(); ctx.device.wakeLock.on(); } }, 'Resume'),
        h('button', { type: 'button', class: 'btn link', onclick: () => {
          if (W.loggedCount(draft) && !confirm('Discard the session in progress? Its sets won\u2019t be saved.')) return;
          ctx.update((d) => W.discardDraft(d));
          ctx.redraw();
        } }, 'Discard it'))
      : h('section', { class: 'panel start', id: 'start' },
        h('button', { type: 'button', class: 'btn big-start', 'data-start': next, onclick: start(next, false) },
          h('span', { class: 'block' }, `Start Workout ${next}`), h('small', { class: 'block start-sub' }, contents(next))),
        h('button', { type: 'button', class: 'btn ghost', 'data-start': other, onclick: start(other, false) }, `Workout ${other} instead`),
        h('button', { type: 'button', class: 'btn ghost', 'data-start': `${next}-quick`, onclick: start(next, true) }, '10-minute version'),
        h('p', { class: 'muted small-print' }, 'Bad day? The 10-minute version is the warm-up and one set of each exercise. It counts.')),
    flag ? h('section', { class: 'panel hint knee', id: 'train-knee' },
      h('p', {}, `Knee pain was ${flag.knee}/10 last session (${W.fmtDate(flag.date)}). This session suggests knee-friendly swaps for squats and lunges, and no vest on leg work for a week. Nothing is blocked.`)) : null,
    hints.length ? h('section', { class: 'panel', id: 'train-ready' },
      h('h2', {}, 'Ready to level up'),
      h('ul', { class: 'ready-list' }, hints.map((x) => h('li', {},
        x.kind === 'level'
          ? [h('span', {}, `${x.from} → `, h('strong', {}, x.to)),
            h('button', { type: 'button', class: 'chip', onclick: (ev) => { ctx.update((d) => W.setLevel(d, x.key, W.levelOf(d, x.key) + 1)); ev.target.replaceWith(h('span', { class: 'muted' }, 'Moved up ✓')); } }, 'Move up')]
          : h('span', {}, `${P.EXERCISES[x.exId].name}: top of the range. `, h('span', { class: 'muted' }, x.note))))),
      h('p', { class: 'muted small-print' }, 'Top of the range on every set last time. Your call; staying put is fine.')) : null,
    h('ul', { class: 'cards train-links' },
      h('li', {}, linkCard('#/levels', 'Levels', `Push-up: ${P.LADDERS.push.steps[W.levelOf(data, 'push')]} · Squat: ${P.LADDERS.squat.steps[W.levelOf(data, 'squat')]} …`)),
      h('li', {}, linkCard('#/skills', 'Skills roadmap', `Phase ${W.skillPhase(data).id}: ${W.skillPhase(data).name} · L-sit: ${P.LSIT.steps[W.levelOf(data, 'lsit')]}`)),
      h('li', {}, linkCard('#/history', 'History', data.sessions.length ? `${data.sessions.length} session${data.sessions.length === 1 ? '' : 's'}, last ${W.fmtDate(data.sessions.at(-1).date)}` : 'No sessions yet'))),
  ].filter(Boolean));
}

const linkCard = (href, title, sub) => h('a', { class: 'card', href },
  h('span', { class: 'card-top' }, h('strong', {}, title), h('span', { 'aria-hidden': 'true' }, '›')), h('span', { class: 'muted' }, sub));
const back = () => h('p', { class: 'back' }, h('a', { href: '#/train' }, '‹ Train'));

// ---------- Levels ----------
export function renderLevels(app, ctx) {
  const wrap = h('div');
  const ladders = [...Object.entries(P.LADDERS), ['lsit', P.LSIT]];
  const draw = () => {
    const data = ctx.getData();
    fill(wrap, ladders.map(([key, ladder]) => {
      const lvl = W.levelOf(data, key);
      const set = (v) => { ctx.update((d) => W.setLevel(d, key, v)); draw(); };
      return h('section', { class: 'panel ladder', 'data-ladder': key },
        h('h2', {}, ladder.name),
        h('ol', { class: 'steps-list' }, ladder.steps.map((name, n) => h('li', { class: n === lvl ? 'current' : n < lvl ? 'past' : '' },
          name, n === lvl ? h('span', { class: 'tag' }, 'now') : null))),
        h('div', { class: 'level-row' },
          h('button', { type: 'button', class: 'chip', disabled: lvl === 0, onclick: () => set(lvl - 1) }, 'Easier'),
          h('button', { type: 'button', class: 'chip', disabled: lvl >= ladder.steps.length - 1, onclick: () => set(lvl + 1) }, 'Harder')));
    }));
  };
  app.append(back(),
    h('header', { class: 'page-head' }, h('h1', {}, 'Levels'),
      h('p', { class: 'muted' }, 'Start where you can do the bottom of the rep range with good form. When you hit the top of the range on every set, the app suggests moving up; you decide. Going back down is fine any time.')),
    wrap);
  draw();
}

// ---------- Skills roadmap ----------
let holdEx = null; // remembered while the app is open
let watch = null; // the Skills-page hold stopwatch
const stopWatch = () => { if (watch) clearInterval(watch.t); watch = null; };
window.addEventListener('hashchange', stopWatch);
export function renderSkills(app, ctx) {
  const wrap = h('div');
  const draw = () => {
    const data = ctx.getData();
    const phase = W.skillPhase(data);
    const lsit = W.levelOf(data, 'lsit');
    const lsitReady = W.readiness(data, 'lsit');
    fill(wrap,
      h('section', { class: 'panel', id: 'skill-phase', 'data-phase': String(phase.id) },
        h('h2', {}, `Now: phase ${phase.id}, ${phase.name}`),
        h('p', {}, phase.practise),
        h('p', { class: 'muted small-print' }, 'Skill work goes first in each workout from week 9, 10–15 minutes while you\u2019re fresh. Every session starts with the wrist and shoulder prep. Progress by the tests, not the calendar.')),
      lsitPanel(data, lsit, lsitReady, draw),
      holdPanel(data, phase, draw),
      P.SKILL_PHASES.map((p) => phasePanel(data, p, phase, draw)),
      h('section', { class: 'panel' }, h('h2', {}, 'Handstand safety'),
        h('p', { class: 'muted' }, 'Practise facing the wall first, learn to bail out by turning sideways and stepping down, and use a carpet or mat with clear space around you. Never with the vest.')));
  };
  app.append(back(), h('header', { class: 'page-head' }, h('h1', {}, 'Skills roadmap')), wrap);
  draw();

  function lsitPanel(data, lvl, ready, redraw) {
    const set = (v) => { ctx.update((d) => W.setLevel(d, 'lsit', v)); redraw(); };
    return h('section', { class: 'panel ladder', id: 'lsit' },
      h('h2', {}, 'L-sit steps'),
      h('ol', { class: 'steps-list' }, P.LSIT.steps.map((name, n) => h('li', { class: n === lvl ? 'current' : n < lvl ? 'past' : '' },
        h('span', {}, name, n === lvl ? h('span', { class: 'tag' }, 'now') : null),
        h('small', { class: 'muted block' }, `${P.LSIT.cues[n]} ${n === 0 ? 'Work up to 3 × 30 s.' : `3 × ${P.LSIT.ranges[n][0]}–${P.LSIT.ranges[n][1]} s.`}`)))),
      ready?.kind === 'level' ? h('div', { class: 'hint ready', id: 'lsit-ready' }, h('p', {}, `3 holds at the target. Ready for ${ready.to}?`),
        h('button', { type: 'button', class: 'btn small', onclick: () => set(lvl + 1) }, 'Move up')) : null,
      h('div', { class: 'level-row' },
        h('button', { type: 'button', class: 'chip', disabled: lvl === 0, onclick: () => set(lvl - 1) }, 'Easier'),
        h('button', { type: 'button', class: 'chip', disabled: lvl >= P.LSIT.steps.length - 1, onclick: () => set(lvl + 1) }, 'Harder')),
      h('p', { class: 'muted small-print' }, 'Move up a step when you can hold 3 sets of 20 seconds. Stretching the hamstrings after workouts and lying leg raises in Workout B help.'));
  }

  function holdPanel(data, phase, redraw) {
    const options = Object.entries(P.EXERCISES).filter(([, ex]) => ex.skill);
    if (!holdEx || !P.EXERCISES[holdEx]) holdEx = phase.block[0];
    const ex = P.EXERCISES[holdEx];
    const lsit = W.levelOf(data, 'lsit');
    const value = h('input', { type: 'text', inputmode: 'numeric', class: 'set-val', id: 'hold-value', 'aria-label': ex.unit === 'secs' ? 'Seconds' : 'Reps', autocomplete: 'off' });
    const hint = h('small', { class: 'field-hint', role: 'alert' });
    stopWatch(); // a redraw replaces the box it was writing to
    const watchBtn = h('button', { type: 'button', class: 'hold-btn', id: 'hold-watch', 'aria-label': 'Time a hold', hidden: ex.unit !== 'secs' || null, onclick: () => {
      if (watch) { value.value = String(Math.max(1, Math.round((Date.now() - watch.at) / 1000))); stopWatch(); watchBtn.textContent = '▶'; watchBtn.classList.remove('on'); return; }
      watch = { at: Date.now(), t: setInterval(() => { value.value = String(Math.floor((Date.now() - watch.at) / 1000)); }, 200) };
      watchBtn.textContent = '■'; watchBtn.classList.add('on');
    } }, '▶');
    const add = () => {
      if (watch) watchBtn.click();
      const n = Number(value.value.trim());
      const res = W.addHold(ctx.getData(), { ex: holdEx, level: holdEx === 'lsit' ? lsit : 0, value: Number.isInteger(n) ? n : NaN, date: ctx.today });
      if (res.error) { hint.textContent = res.error; value.setAttribute('aria-invalid', 'true'); return; }
      ctx.update(() => res.data);
      ctx.toast(`Logged ${unitText(ex.unit, n)}`, { label: 'Undo', fn: () => { ctx.update((d) => W.removeHold(d, res.hold.id).data); redraw(); } });
      redraw();
    };
    const recent = [...(data.holds || [])].reverse().slice(0, 8);
    return h('section', { class: 'panel', id: 'hold-log' },
      h('h2', {}, 'Log a hold'),
      h('select', { id: 'hold-ex', 'aria-label': 'Skill', class: 'wide-select', onchange: (e) => { holdEx = e.target.value; redraw(); } },
        options.map(([id, o]) => h('option', { value: id, selected: id === holdEx }, id === 'lsit' ? `L-sit: ${P.LSIT.steps[lsit]}` : o.name))),
      h('div', { class: 'entry-row' },
        h('div', { class: 'set-step' }, value, h('span', { class: 'muted' }, ex.unit === 'secs' ? 'sec' : 'reps')),
        watchBtn,
        h('button', { type: 'button', class: 'btn small', id: 'hold-add', onclick: add }, 'Add')),
      hint,
      recent.length ? h('ul', { class: 'entry-list' }, recent.map((x) => h('li', {},
        h('span', {}, x.ex === 'lsit' ? P.LSIT.steps[x.level] : P.EXERCISES[x.ex].name, h('small', { class: 'muted block' }, W.fmtDate(x.date))),
        h('span', { class: 'entry-val' }, unitText(P.EXERCISES[x.ex].unit, x.value)),
        h('button', { type: 'button', class: 'remove', 'aria-label': 'Remove this hold', onclick: () => {
          let removed;
          ctx.update((d) => { const r = W.removeHold(d, x.id); removed = r.removed; return r.data; });
          ctx.toast('Hold removed', { label: 'Undo', fn: () => { ctx.update((d) => W.restoreHold(d, removed)); redraw(); } });
          redraw();
        } }, '×')))) : h('p', { class: 'muted small-print' }, 'Holds from your workouts count too.'));
  }

  function phasePanel(data, p, current, redraw) {
    const passed = data.skillTests || {};
    return h('section', { class: 'panel phase' + (p.id === current.id ? ' current' : ''), 'data-phase': String(p.id) },
      h('h2', {}, `${p.id}. ${p.name}`, h('span', { class: 'muted phase-time' }, ` · ${p.timing}`)),
      h('p', { class: 'muted' }, p.practise),
      p.tests.length
        ? h('ul', { class: 'tests' }, p.tests.map((t) => {
          const best = W.bestFor(data, t.ex, t.level ?? null);
          const on = !!passed[t.id];
          return h('li', {},
            h('label', { class: 'test-row' },
              h('input', { type: 'checkbox', 'data-test': t.id, checked: on, onchange: (e) => { ctx.update((d) => W.markTest(d, t.id, e.target.checked ? ctx.today : null)); redraw(); } }),
              h('span', {}, t.label,
                h('small', { class: 'muted block' }, [on ? `Passed ${W.fmtDate(passed[t.id])}` : 'Move on when', best ? ` · best ${unitText(P.EXERCISES[t.ex].unit, best)}` : ''].join('')))));
        }))
        : h('p', { class: 'muted small-print' }, 'Ongoing: no test to pass.'));
  }
}

// ---------- History ----------
export function renderHistory(app, ctx) {
  const wrap = h('div');
  const draw = () => {
    const data = ctx.getData();
    const list = [...data.sessions].reverse();
    const best = W.bests(data);
    fill(wrap,
      h('section', { class: 'panel', id: 'bests' },
        h('h2', {}, 'Bests'),
        best.length
          ? h('ul', { class: 'entry-list bests' }, best.map((b) => h('li', {},
            h('span', {}, b.name, b.name !== P.EXERCISES[b.ex].name && !P.EXERCISES[b.ex].movement ? h('small', { class: 'muted block' }, P.EXERCISES[b.ex].name) : null),
            h('span', { class: 'entry-val' }, `${unitText(b.unit, b.best)}${b.perSide ? (b.unit === 'reps' ? ' per side' : ' each side') : ''}`,
              b.mostLb ? h('small', { class: 'muted block' }, `most added: ${b.mostLb} lb`) : null))))
          : h('p', { class: 'muted' }, 'Your best set for each exercise shows here after your first session.')),
      h('section', { class: 'panel', id: 'sessions' },
        h('h2', {}, 'Sessions'),
        list.length
          ? h('ul', { class: 'session-list' }, list.map((s) => h('li', {}, h('details', {},
            h('summary', {}, h('strong', {}, W.fmtDate(s.date)), ` · ${P.WORKOUTS[s.workout].name}${s.quick ? ' (10-min)' : ''}`,
              h('small', { class: 'muted block' }, [s.week ? `Week ${s.week}` : null, `${s.entries.length} exercise${s.entries.length === 1 ? '' : 's'}`, s.knee != null ? `knee ${s.knee}/10` : null].filter(Boolean).join(' · '))),
            h('ul', { class: 'session-entries' }, s.entries.map((e) => h('li', {},
              h('span', {}, e.name), h('span', { class: 'muted' }, `${e.sets.join(', ')} ${e.unit === 'secs' ? 's' : e.unit}${e.perSide ? (e.unit === 'reps' ? ' per side' : ' each side') : ''}${e.added ? ` · +${e.added.lb} lb ${e.added.kind}` : ''}`)))),
            s.note ? h('p', { class: 'muted' }, s.note) : null,
            h('button', { type: 'button', class: 'btn link', onclick: () => {
              let removed;
              ctx.update((d) => { const r = W.removeSession(d, s.id); removed = r.removed; return r.data; });
              ctx.toast('Session removed', { label: 'Undo', fn: () => { ctx.update((d) => W.restoreSession(d, removed)); draw(); } });
              draw();
            } }, 'Remove this session')))))
          : h('p', { class: 'muted' }, 'No sessions yet. Start one from the Train tab.')));
  };
  app.append(back(), h('header', { class: 'page-head' }, h('h1', {}, 'History'),
    h('p', { class: 'muted' }, 'Plain numbers: your best set per exercise and every session. Removing a session doesn\u2019t change the check-in.')), wrap);
  draw();
}
