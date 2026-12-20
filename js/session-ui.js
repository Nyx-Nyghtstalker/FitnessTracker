// A workout in progress: warm-up, (wrist prep), one screen per exercise, finish.
// Built for one hand: big steppers, a big tick per set, Back/Next at the bottom.
// Everything is saved to the draft as it changes, so closing the app loses nothing.
import { h, fill } from './dom.js';
import * as W from './workouts.js';
import * as P from './workout-plan.js';

const SECTION = { skills: 'Skills', main: 'Main', carry: 'Carry strength', finisher: 'Arms and abs finisher' };
const clock = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

// Timers live outside the screen so a redraw doesn't reset them.
const rest = { endsAt: 0, total: 0, timer: null, doneUntil: 0 };
let onVisible = null; // re-takes the wake lock when coming back to the app
let hold = null; // stopwatch for a hold: { idx, si, startedAt, timer }

export function stopSession(device) {
  clearInterval(rest.timer);
  rest.timer = null;
  rest.endsAt = 0;
  if (hold) clearInterval(hold.timer);
  hold = null;
  if (onVisible) document.removeEventListener('visibilitychange', onVisible);
  onVisible = null;
  device?.wakeLock.off();
}

// ctx: { getData(), update(fn), today, toast(), device: { audio, wakeLock } }
export function renderSession(app, ctx) {
  const { device } = ctx;
  if (!ctx.getData().sessionDraft) { location.replace('#/train'); return; }
  const root = h('div', { class: 'session' });
  const restBar = h('div', { class: 'rest-bar', id: 'rest-bar', 'aria-live': 'polite', hidden: true });
  const navRow = h('div', { class: 'session-nav' });
  const footer = h('div', { class: 'session-foot' }, restBar, navRow);
  app.append(root, footer);
  device.wakeLock.on();
  if (onVisible) document.removeEventListener('visibilitychange', onVisible);
  onVisible = () => { if (document.visibilityState === 'visible') { device.wakeLock.on(); if (rest.timer) tickRest(); } };
  document.addEventListener('visibilitychange', onVisible);

  const data = () => ctx.getData();
  const draft = () => data().sessionDraft;
  const change = (fn) => { ctx.update((d) => W.updateDraft(d, fn)); draw(); };
  const go = (i) => {
    if (hold) stopHold(false);
    ctx.update((d) => W.updateDraft(d, (x) => { x.step = i; return x; }));
    window.scrollTo(0, 0);
    draw();
  };

  // ---------- rest timer ----------
  function startRest() {
    rest.total = data().settings.restSecs;
    rest.endsAt = Date.now() + rest.total * 1000;
    rest.doneUntil = 0;
    clearInterval(rest.timer);
    rest.timer = setInterval(tickRest, 250);
    tickRest();
  }
  function tickRest() {
    const left = Math.ceil((rest.endsAt - Date.now()) / 1000);
    if (rest.endsAt && left <= 0) {
      rest.endsAt = 0;
      rest.doneUntil = Date.now() + 4000;
      device.audio.beep(880, 0.15, 3);
    }
    if (!rest.endsAt && Date.now() > rest.doneUntil) {
      clearInterval(rest.timer);
      rest.timer = null;
      restBar.hidden = true;
      return;
    }
    restBar.hidden = false;
    if (!rest.endsAt) {
      fill(restBar, h('strong', { class: 'rest-time' }, 'Rest done'), h('span', { class: 'muted' }, 'Next set when you\u2019re ready.'));
      return;
    }
    const time = restBar.querySelector('.rest-time');
    if (time) { time.textContent = clock(left); return; }
    fill(restBar,
      h('span', { class: 'rest-label' }, 'Rest'),
      h('strong', { class: 'rest-time' }, clock(left)),
      h('div', { class: 'rest-btns' },
        h('button', { type: 'button', class: 'chip', 'aria-label': '15 seconds less', onclick: () => { rest.endsAt -= 15000; restBar.replaceChildren(); tickRest(); } }, '−15'),
        h('button', { type: 'button', class: 'chip', 'aria-label': '15 seconds more', onclick: () => { rest.endsAt += 15000; restBar.replaceChildren(); tickRest(); } }, '+15'),
        h('button', { type: 'button', class: 'chip', id: 'rest-skip', onclick: () => { rest.endsAt = 0; rest.doneUntil = 0; tickRest(); } }, 'Skip')));
  }
  if (rest.timer) tickRest();

  // ---------- hold stopwatch ----------
  function startHold(idx, si) {
    device.audio.unlock();
    hold = { idx, si, startedAt: Date.now(), timer: setInterval(() => {
      const el = document.getElementById(`set-${idx}-${si}`);
      if (el) el.value = String(Math.floor((Date.now() - hold.startedAt) / 1000));
    }, 200) };
    draw();
  }
  function stopHold(save = true) {
    const { idx, si, startedAt, timer } = hold;
    clearInterval(timer);
    hold = null;
    const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    if (save) {
      change((x) => { x.entries[idx].sets[si] = { value: secs, done: true }; return x; });
      startRest();
    } else draw();
  }

  // ---------- screens ----------
  function draw() {
    const d = draft();
    if (!d) return;
    const steps = W.stepsOf(d);
    const i = Math.min(Math.max(0, d.step), steps.length - 1);
    const step = steps[i];
    const exCount = d.entries.length;
    const exNo = step.kind === 'exercise' ? step.index + 1 : null;
    fill(root,
      h('div', { class: 'session-top' },
        step.kind === 'finish' ? h('span') : h('button', { type: 'button', class: 'link', id: 'session-end', onclick: () => go(steps.length - 1) }, 'End'),
        h('span', { class: 'muted' }, `${P.WORKOUTS[d.workout].name}${d.quick ? ' · 10-min' : ''} · week ${d.week}`),
        h('span', { class: 'muted', id: 'session-pos' }, exNo ? `${exNo} / ${exCount}` : '')),
      step.kind === 'warmup' ? checklistView('Warm-up', '5 minutes', P.WARMUP, P.WARMUP_NOTE, 'warmup')
        : step.kind === 'prep' ? checklistView('Wrist and shoulder prep', 'Before the skills block', P.SKILL_PREP, P.SKILL_PREP_NOTE, 'prep')
          : step.kind === 'exercise' ? exerciseView(d, step.index, steps, i)
            : finishView(d));
    const next = steps[i + 1];
    const nextLabel = step.kind === 'warmup' ? 'Start exercises' : next?.kind === 'finish' ? 'Finish' : 'Next';
    fill(navRow,
      i > 0 ? h('button', { type: 'button', class: 'btn ghost nav-back', id: 'session-back', onclick: () => go(i - 1) }, '‹ Back') : null,
      next ? h('button', { type: 'button', class: 'btn nav-next', id: 'session-next', onclick: () => { device.audio.unlock(); go(i + 1); } }, `${nextLabel} ›`) : null);
  }

  function checklistView(title, sub, items, note, key) {
    const d = draft();
    return h('div', { class: 'session-body' },
      h('p', { class: 'kind' }, sub),
      h('h1', {}, title),
      h('ul', { class: 'checklist' }, items.map((t, n) => {
        const on = d[key].includes(n);
        return h('li', {}, h('button', { type: 'button', class: 'check-item', 'aria-pressed': String(on),
          onclick: () => change((x) => { x[key] = on ? x[key].filter((k) => k !== n) : [...x[key], n]; return x; }) },
        h('span', { class: 'tickbox', 'aria-hidden': 'true' }, on ? '✓' : ''), t));
      })),
      h('p', { class: 'muted small-print' }, note));
  }

  function exerciseView(d, idx, steps, i) {
    const e = d.entries[idx];
    const ex = P.EXERCISES[e.ex];
    const key = e.movement;
    const ladder = key ? W.ladderFor(key) : null;
    const v = W.variation(e.ex, e.level);
    const flag = W.kneeFlag(data(), ctx.today);
    const swap = W.kneeSwapFor(e);
    const ready = !e.swap && W.levelOf(data(), key) === e.level ? W.readiness(data(), e.ex) : null;
    const nextStep = steps[i + 1];
    const nextName = nextStep?.kind === 'exercise' ? (d.entries[nextStep.index].swap || d.entries[nextStep.index].name) : null;

    const setLevelHere = (lvl) => {
      ctx.update((dd) => W.setLevel(dd, key, lvl));
      change((x) => {
        for (const en of x.entries) if (en.movement === key) {
          const nv = W.variation(en.ex, lvl);
          Object.assign(en, { level: lvl, name: nv.name, lo: nv.lo, hi: nv.hi });
        }
        return x;
      });
    };

    return h('div', { class: 'session-body exercise', 'data-ex': e.ex },
      h('p', { class: 'kind' }, SECTION[e.section], ladder && !e.swap ? ` · ${ex.name}` : ''),
      h('h1', { id: 'ex-name' }, e.swap || e.name),
      h('p', { class: 'target' }, W.rangeText(e)),
      h('p', { class: 'cue' }, e.swap ? 'Knee-friendly swap for today.' : v.cue || ex.note),
      v.cue && ex.note && !e.swap ? h('p', { class: 'muted small-print' }, ex.note) : null,
      ladder && !e.swap ? h('div', { class: 'level-row' },
        h('span', { class: 'muted' }, `Level ${e.level + 1} of ${ladder.steps.length}`),
        h('button', { type: 'button', class: 'chip', id: 'level-down', disabled: e.level === 0, onclick: () => setLevelHere(e.level - 1) }, 'Easier'),
        h('button', { type: 'button', class: 'chip', id: 'level-up', disabled: e.level >= ladder.steps.length - 1, onclick: () => setLevelHere(e.level + 1) }, 'Harder')) : null,
      ready?.kind === 'level' ? h('div', { class: 'hint ready', id: 'ready-hint' },
        h('p', {}, `Last time: the top of the range on every set. Ready to level up?`),
        h('button', { type: 'button', class: 'btn small', onclick: () => setLevelHere(e.level + 1) }, `Move up to ${ready.to}`),
        h('small', { class: 'muted block' }, 'Your call. Staying put is fine too.')) : null,
      ready?.kind === 'more' ? h('div', { class: 'hint ready', id: 'ready-hint' }, h('p', {}, `Last time: the top of the range on every set. ${ready.note}`)) : null,
      flag && swap ? h('div', { class: 'hint knee', id: 'knee-hint' },
        h('p', {}, `Knee pain was ${flag.knee}/10 last session. Knee-friendly option: ${swap}.`),
        e.swap
          ? h('button', { type: 'button', class: 'btn ghost small', id: 'swap-off', onclick: () => change((x) => { x.entries[idx].swap = null; return x; }) }, `Back to ${e.name}`)
          : h('button', { type: 'button', class: 'btn ghost small', id: 'swap-on', onclick: () => change((x) => { x.entries[idx].swap = swap; return x; }) }, 'Use it today'),
        h('small', { class: 'muted block' }, 'A suggestion only. Nothing is blocked.')) : null,
      flag && P.KNEE_NOTES[e.ex] ? h('p', { class: 'hint knee' }, P.KNEE_NOTES[e.ex]) : null,
      h('ol', { class: 'sets' }, e.sets.map((s, si) => setRow(e, idx, s, si))),
      weightBox(e, idx, ex),
      nextName ? h('p', { class: 'muted next-up' }, `Next: ${nextName}`) : null);
  }

  function setRow(e, idx, s, si) {
    const stepBy = e.unit === 'reps' ? 1 : 5;
    const holding = hold && hold.idx === idx && hold.si === si;
    const unit = e.unit === 'secs' ? 'sec' : e.unit === 'steps' ? 'steps' : 'reps';
    const input = h('input', {
      type: 'text', inputmode: 'numeric', class: 'set-val', id: `set-${idx}-${si}`, autocomplete: 'off',
      'aria-label': `Set ${si + 1}, ${unit}`, value: s.value == null ? '' : String(s.value), readonly: holding || null,
      // Saved as you type, without redrawing (iOS doesn't blur the box when a button is tapped).
      oninput: () => {
        const n = Number(input.value.trim());
        const ok = input.value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 3600;
        input.setAttribute('aria-invalid', String(!ok));
        if (ok) ctx.update((d) => W.updateDraft(d, (x) => { x.entries[idx].sets[si].value = n; return x; }));
      },
    });
    const bump = (delta) => change((x) => {
      const cur = x.entries[idx].sets[si].value ?? (delta > 0 ? 0 : e.lo ?? 0);
      x.entries[idx].sets[si].value = Math.max(0, cur + delta);
      return x;
    });
    const toggleDone = () => {
      device.audio.unlock();
      const cur = draft().entries[idx].sets[si];
      if (!cur.done && cur.value == null) { input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      change((x) => { x.entries[idx].sets[si].done = !cur.done; return x; });
      if (!cur.done) startRest();
    };
    return h('li', { class: 'set-row' + (s.done ? ' done' : '') },
      h('span', { class: 'set-no' }, `Set ${si + 1}`),
      h('div', { class: 'set-step' },
        h('button', { type: 'button', class: 'step-btn', 'aria-label': `Set ${si + 1}: ${stepBy} less`, disabled: holding || null, onclick: () => bump(-stepBy) }, '−'),
        input,
        h('button', { type: 'button', class: 'step-btn', 'aria-label': `Set ${si + 1}: ${stepBy} more`, disabled: holding || null, onclick: () => bump(stepBy) }, '+')),
      e.unit === 'secs'
        ? h('button', { type: 'button', class: 'hold-btn' + (holding ? ' on' : ''), 'aria-label': holding ? `Stop the hold for set ${si + 1}` : `Time a hold for set ${si + 1}`,
          disabled: (hold && !holding) || null, onclick: () => (holding ? stopHold(true) : startHold(idx, si)) }, holding ? '■' : '▶')
        : null,
      h('button', { type: 'button', class: 'done-btn', 'aria-pressed': String(s.done), 'aria-label': `Set ${si + 1} done`, disabled: holding || null, onclick: toggleDone }, '✓'));
  }

  function weightBox(e, idx, ex) {
    if (ex.skill && !ex.weight) return h('p', { class: 'muted small-print' }, P.NO_VEST_NOTE);
    const legOff = ex.leg && W.vestOffLegs(data(), ctx.today);
    const notes = [
      P.VEST_NOTES[e.ex] ? h('small', { class: 'muted block' }, P.VEST_NOTES[e.ex]) : null,
      legOff ? h('small', { class: 'muted block', id: 'vest-knee' }, 'Knee rule: knee pain was above 3 this week, so the plan says no vest on leg work for a week.') : null,
    ];
    if (!e.added) {
      return h('div', { class: 'weight-box' },
        h('button', { type: 'button', class: 'btn ghost small', id: 'add-weight',
          onclick: () => change((x) => { x.entries[idx].added = { kind: ex.weight === 'backpack' ? 'backpack' : 'vest', lb: 10 }; return x; }) }, '+ Added weight'),
        notes);
    }
    const lb = h('input', { type: 'text', inputmode: 'decimal', class: 'set-val lb-val', id: 'weight-lb', 'aria-label': 'Added weight in pounds', value: String(e.added.lb),
      onchange: () => {
        const n = Number(lb.value.replace(',', '.').trim());
        const ok = Number.isFinite(n) && n >= 0 && n <= 300;
        lb.setAttribute('aria-invalid', String(!ok));
        if (ok) change((x) => { x.entries[idx].added.lb = Math.round(n * 2) / 2; return x; });
      } });
    const bump = (delta) => change((x) => { x.entries[idx].added.lb = Math.max(0, Math.min(300, x.entries[idx].added.lb + delta)); return x; });
    return h('div', { class: 'weight-box on' },
      h('div', { class: 'chips', role: 'group', 'aria-label': 'What adds the weight', style: '--cols:2' },
        ['vest', 'backpack'].map((k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(e.added.kind === k), 'data-kind': k,
          onclick: () => change((x) => { x.entries[idx].added.kind = k; return x; }) }, k === 'vest' ? 'Vest' : 'Backpack'))),
      h('div', { class: 'set-step weight-step' },
        h('button', { type: 'button', class: 'step-btn', 'aria-label': '5 lb less', onclick: () => bump(-5) }, '−'),
        lb, h('span', { class: 'muted' }, 'lb'),
        h('button', { type: 'button', class: 'step-btn', 'aria-label': '5 lb more', onclick: () => bump(5) }, '+')),
      h('button', { type: 'button', class: 'link', id: 'remove-weight', onclick: () => change((x) => { x.entries[idx].added = null; return x; }) }, 'No added weight'),
      notes);
  }

  function finishView(d) {
    const logged = W.loggedCount(d);
    const exercises = d.entries.filter((e) => W.doneSets(e).length).length;
    // Exercises that hit the top on every planned set today.
    const ups = d.quick ? [] : d.entries.filter((e) => !e.swap && e.movement && W.hitTop({ ...e, sets: W.doneSets(e) }))
      .map((e) => ({ e, ladder: W.ladderFor(e.movement) }))
      .filter(({ e, ladder }) => e.level < ladder.steps.length - 1 && W.levelOf(data(), e.movement) === e.level);
    let noteTimer;
    const note = h('textarea', { id: 'session-note', rows: '2', maxlength: '1000', placeholder: 'Optional',
      oninput: () => { clearTimeout(noteTimer); noteTimer = setTimeout(() => ctx.update((dd) => W.updateDraft(dd, (x) => { x.note = note.value; return x; })), 300); },
      onblur: () => { clearTimeout(noteTimer); ctx.update((dd) => W.updateDraft(dd, (x) => { x.note = note.value; return x; })); } });
    note.value = d.note;
    return h('div', { class: 'session-body finish' },
      h('p', { class: 'kind' }, 'Finish'),
      h('h1', {}, logged ? 'Nice work.' : 'Nothing logged yet.'),
      h('p', { class: 'cue', id: 'finish-summary' }, logged
        ? `${logged} set${logged === 1 ? '' : 's'} across ${exercises} exercise${exercises === 1 ? '' : 's'}.${d.quick ? ' The 10-minute version counts.' : ''}`
        : 'Tick a set to log it, or discard this session. No problem either way.'),
      h('div', { class: 'field' },
        h('div', { class: 'field-label' }, 'Knee pain', h('small', { class: 'muted' }, ' 0 none · 10 worst')),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Knee pain', style: '--cols:6' },
          Array.from({ length: 11 }, (_, n) => h('button', { type: 'button', class: 'chip', 'data-knee': String(n), 'aria-pressed': String(d.knee === n),
            onclick: () => change((x) => { x.knee = x.knee === n ? null : n; return x; }) }, String(n)))),
        d.knee != null && d.knee > P.KNEE_LIMIT ? h('small', { class: 'muted block', id: 'knee-note' }, 'Noted. Next session will suggest knee-friendly swaps, and no vest on leg work for a week. If it\u2019s worse tomorrow morning, go easier.') : null),
      h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'session-note' }, 'Note'), note),
      ups.length ? h('div', { class: 'hint ready', id: 'finish-ups' },
        h('p', {}, 'Top of the range on every set today. Move up next time?'),
        h('ul', {}, ups.map(({ e, ladder }) => h('li', { class: 'up-row' },
          h('span', {}, `${e.name} → ${ladder.steps[e.level + 1]}`),
          h('button', { type: 'button', class: 'chip', onclick: (ev) => {
            ctx.update((dd) => W.setLevel(dd, e.movement, e.level + 1));
            ev.target.replaceWith(h('span', { class: 'muted' }, 'Moved up ✓'));
          } }, 'Move up')))),
        h('small', { class: 'muted block' }, 'Your call. You can change levels any time under Train > Levels.')) : null,
      logged ? h('button', { type: 'button', class: 'btn', id: 'save-session', onclick: save }, 'Save session') : null,
      h('button', { type: 'button', class: 'btn link', id: 'discard-session', onclick: discard }, 'Discard this session'));
  }

  function save() {
    // Keep a note typed in the last 300 ms.
    const typed = document.getElementById('session-note')?.value;
    if (typed != null) ctx.update((dd) => W.updateDraft(dd, (x) => { x.note = typed; return x; }));
    let res;
    ctx.update((dd) => { res = W.finishDraft(dd); return res.data; });
    if (!res.session) return draw();
    stopSession(device);
    const s = res.session;
    const kind = s.quick ? '10-min' : `Workout ${s.workout}`;
    fill(root,
      h('div', { class: 'session-body saved' },
        h('p', { class: 'kind' }, 'Saved'),
        h('h1', {}, 'Done. That counts.'),
        h('p', { class: 'cue', id: 'saved-msg' }, `${kind} is in your history, and the check-in for ${W.fmtDate(s.date)} shows it.`),
        h('a', { class: 'btn', href: '#/train' }, 'Back to Train'),
        h('a', { class: 'btn ghost', href: '#/today' }, 'Today')));
    fill(footer);
  }

  function discard() {
    if (W.loggedCount(draft()) && !confirm('Discard this session? The sets you logged won\u2019t be saved.')) return;
    stopSession(device);
    ctx.update((d) => W.discardDraft(d));
    location.hash = '#/train';
  }

  draw();
}
