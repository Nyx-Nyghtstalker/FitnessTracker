import { ROUTINES, findRoutine } from './routines.js';
import * as T from './timer.js';
import * as S from './storage.js';
import { VERSION } from './version.js';
import { h } from './dom.js';
import { renderToday } from './today.js';
import { hourLabel, localDate } from './dates.js';
import { renderMeals, renderRecipe, renderShopping, renderCalibration } from './meals-ui.js';
import { renderRecipeForm, renderImport } from './recipe-edit-ui.js';
import { cleanTargets } from './meals.js';
import { renderBody, renderPhotos, bodyGoalsSection } from './body-ui.js';
import { createDevice } from './device.js';
import * as V from './voices.js';
import { renderTrain, renderLevels, renderSkills, renderHistory } from './train-ui.js';
import { renderSession, stopSession } from './session-ui.js';
import * as W from './workouts.js';
import * as K from './calendar.js';
import * as Y from './sync.js';
import * as P from './photos.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
let data = S.load(localStorage);
let saved = structuredClone(data); // the data as last saved, to see what changed (merge sync, v1.1)
let player = null; // active routine session, see startPlayer()

// Every save stamps what changed since the last one (js/sync.js), so a later merge
// knows which copy is newer.
function persist() {
  data = Y.stampChanges(saved, data);
  try {
    S.save(localStorage, data);
    saved = structuredClone(data);
  } catch {
    toast("Couldn't save. Your phone may be out of space.");
  }
}

// Replace the data wholesale (restore, merge, undo): nothing in it counts as a new change.
function setData(next) {
  data = next;
  saved = structuredClone(next);
}

// A short message at the bottom. With an action (e.g. Undo) it stays a bit longer.
function toast(msg, action) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, h('span', {}, msg),
    action ? h('button', { type: 'button', class: 'toast-action', onclick: () => { t.remove(); action.fn(); } }, action.label) : null);
  document.body.append(t);
  setTimeout(() => t.remove(), action ? 6000 : 3500);
}

const minutes = (secs) => Math.max(1, Math.round(secs / 60));
const clock = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------- routing ----------
function route() {
  const hash = location.hash || '#/today';
  const [, page, arg] = hash.split('/');
  if (page !== 'play' && player) stopPlayer();
  if (page !== 'session') stopSession(device);
  nav.hidden = page === 'play' || page === 'session';
  const tab = ['recipe', 'recipe-edit', 'recipe-new', 'recipe-import', 'shopping', 'calibration'].includes(page) ? 'meals' : page === 'photos' ? 'body'
    : ['stretch', 'levels', 'skills', 'history', 'session'].includes(page) ? 'train' : page === 'merge' ? 'settings' : page || 'today';
  for (const a of nav.querySelectorAll('a')) a.setAttribute('aria-current', a.dataset.page === tab ? 'page' : 'false');
  app.replaceChildren();
  window.scrollTo(0, 0);
  renderedDay = S.today(data);
  if (page === 'play' && findRoutine(arg)) return startPlayer(findRoutine(arg));
  if (page === 'settings') return renderSettings();
  if (page === 'merge') return renderMergeScreen();
  const ctx = {
    arg,
    today: renderedDay,
    getData: () => data,
    update: (fn) => { data = fn(data); persist(); return data; },
    toast,
    device,
    redraw: route,
    backup: exportBackup,
  };
  if (page === 'train' || page === 'stretch') {
    renderTrain(app, ctx);
    renderStretchList(true);
    if (page === 'stretch') document.getElementById('stretch')?.scrollIntoView();
    return;
  }
  if (page === 'session') return renderSession(app, ctx);
  if (page === 'levels') return renderLevels(app, ctx);
  if (page === 'skills') return renderSkills(app, ctx);
  if (page === 'history') return renderHistory(app, ctx);
  if (page === 'meals') return renderMeals(app, ctx);
  if (page === 'recipe') return renderRecipe(app, ctx, arg);
  if (page === 'recipe-edit') return renderRecipeForm(app, ctx, arg);
  if (page === 'recipe-new') return renderRecipeForm(app, ctx, null);
  if (page === 'recipe-import') return renderImport(app, ctx);
  if (page === 'shopping') return renderShopping(app, ctx);
  if (page === 'calibration') return renderCalibration(app, ctx);
  if (page === 'body') return renderBody(app, ctx);
  if (page === 'photos') return renderPhotos(app, ctx);
  return renderToday(app, ctx);
}
window.addEventListener('hashchange', route);

// ---------- stretch list (on the Train tab, below the workouts) ----------
function renderStretchList(embedded = false) {
  const week = S.lastSevenDays(data);
  const recent = [...data.stretchLog].reverse().slice(0, 5);
  app.append(...[
    embedded
      ? h('header', { class: 'stretch-head', id: 'stretch' }, h('h2', {}, 'Stretch'), h('p', { class: 'muted' }, 'Tap a routine to start.'))
      : h('header', { class: 'page-head' }, h('h1', {}, 'Stretch'), h('p', { class: 'muted' }, 'Tap a routine to start.')),
    h('section', { class: 'week', 'aria-label': 'Stretching in the last 7 days' },
      week.map((d) =>
        h('div', { class: 'day' + (d.stretched ? ' on' : ''), title: d.date },
          h('span', { class: 'dot', 'aria-label': d.stretched ? `${d.date}: stretched` : `${d.date}: no stretch logged` }),
          h('span', { class: 'wd' }, d.weekday)))),
    h('ul', { class: 'cards' },
      ROUTINES.map((r) => {
        const secs = T.totalSeconds(T.expandRoutine(r));
        return h('li', {},
          h('a', { class: 'card', href: `#/play/${r.id}`, onclick: primeForPlayback },
            h('span', { class: 'card-top' }, h('strong', {}, r.name), h('span', { class: 'pill' }, `${minutes(secs)} min`)),
            h('span', { class: 'muted' }, r.blurb)));
      })),
    recent.length
      ? h('section', { class: 'recent' }, h('h2', {}, 'Recent'),
          h('ul', {}, recent.map((e) =>
            h('li', {}, h('span', {}, findRoutine(e.routineId)?.name || e.routineId),
              h('span', { class: 'muted' }, `${e.date.slice(5).replace('-', '/')} · ${minutes(e.seconds)} min`)))))
      : null,
  ].filter(Boolean));
}

// ---------- player ----------
function startPlayer(routine) {
  const steps = T.expandRoutine(routine);
  player = { routine, timer: T.start(T.createTimer(steps), Date.now()), lastIndex: -1, lastSecond: null, logged: false };
  audio.unlock(); // may be too late on iOS; primeForPlayback() already ran in the tap itself
  wakeLock.on();
  app.append(h('div', { class: 'player', id: 'player' }));
  player.interval = setInterval(tick, 200);
  tick();
}

function stopPlayer() {
  clearInterval(player.interval);
  wakeLock.off();
  window.speechSynthesis?.cancel?.();
  player = null;
}

function tick() {
  if (!player) return;
  const now = Date.now();
  const { timer, stepsPassed } = T.advance(player.timer, now);
  player.timer = timer;
  if (timer.status === 'done') return finish(true);
  const step = timer.steps[timer.index];
  const remain = T.remainingMs(timer, now);
  const sec = Math.ceil(remain / 1000);
  if (timer.index !== player.lastIndex) {
    if (player.lastIndex !== -1 && stepsPassed) audio.beep(step.kind === 'move' ? 880 : 660, 0.15, 2);
    if (data.settings.speak) say(step.kind === 'move' ? step.name + (step.side ? `, ${step.side}` : '') : `${step.name}. ${step.upNext}`);
    player.lastIndex = timer.index;
    renderPlayer();
  } else if (sec !== player.lastSecond && timer.status === 'running' && step.kind === 'move' && sec <= 3 && sec > 0) {
    audio.beep(520, 0.08, 1);
  }
  player.lastSecond = sec;
  updateRing(remain, step.seconds * 1000);
}

function renderPlayer() {
  const el = document.getElementById('player');
  if (!el) return;
  const { timer, routine } = player;
  const step = timer.steps[timer.index];
  const moves = timer.steps.filter((s) => s.kind === 'move');
  const moveNo = timer.steps.slice(0, timer.index + 1).filter((s) => s.kind === 'move').length;
  const next = timer.steps.slice(timer.index + 1).find((s) => s.kind === 'move');
  const running = timer.status === 'running';
  el.className = 'player ' + step.kind;
  el.replaceChildren(
    h('div', { class: 'player-top' },
      h('button', { class: 'link', onclick: () => finish(false) }, 'End'),
      h('span', { class: 'muted' }, routine.name),
      h('span', { class: 'muted' }, `${Math.max(moveNo, 1)} / ${moves.length}`)),
    h('div', { class: 'step' },
      h('p', { class: 'kind' }, step.kind === 'prep' ? step.name : step.side || 'Stretch'),
      h('h1', {}, step.kind === 'prep' ? step.upNext : step.name),
      step.cue ? h('p', { class: 'cue' }, step.cue) : null,
      step.note ? h('p', { class: 'note' }, step.note) : null,
      routine.note ? h('p', { class: 'routine-note' }, routine.note) : null),
    h('div', { class: 'ring-wrap' },
      h('div', { class: 'ring', 'aria-hidden': 'true' }),
      h('div', { class: 'time', id: 'time', 'aria-live': 'off' })),
    h('p', { class: 'next muted' }, next && step.kind === 'move' ? `Next: ${next.name}` : '\u00a0'),
    h('div', { class: 'controls' },
      h('button', { class: 'ctl', 'aria-label': 'Back', onclick: () => control(T.back) }, '⏮'),
      h('button', { class: 'ctl big', 'aria-label': running ? 'Pause' : 'Resume', onclick: togglePause }, running ? '❚❚' : '▶'),
      h('button', { class: 'ctl', 'aria-label': 'Skip', onclick: () => control(T.skip) }, '⏭')),
  );
  // Built from markup so the SVG gets the right namespace.
  el.querySelector('.ring').innerHTML =
    '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="track"/><circle cx="60" cy="60" r="52" class="bar" pathLength="100"/></svg>';
}

function updateRing(remain, total) {
  const bar = document.querySelector('#player .bar');
  const time = document.getElementById('time');
  if (bar) bar.style.strokeDashoffset = String(100 - (remain / total) * 100);
  if (time) time.textContent = clock(remain);
}

function control(fn) {
  audio.unlock();
  player.timer = fn(player.timer, Date.now());
  if (player.timer.status === 'done') return finish(true);
  player.lastIndex = -1; // force re-render
  tick();
}

function togglePause() {
  audio.unlock();
  const now = Date.now();
  if (player.timer.status === 'running') {
    player.timer = T.pause(player.timer, now);
    wakeLock.off();
  } else {
    player.timer = T.resume(player.timer, now);
    wakeLock.on();
  }
  renderPlayer();
  tick();
}

// Guilt-free: finishing or stopping both get a kind message. Any real
// stretching (30 s or more, skipped time excluded) is logged.
function finish(completed) {
  if (!player || player.logged) return;
  const seconds = T.movedSeconds(player.timer, Date.now());
  const routine = player.routine;
  player.logged = true;
  const counted = seconds >= 30;
  if (counted) {
    data = S.addStretch(data, { routineId: routine.id, seconds, finished: completed });
    persist();
  }
  if (completed) audio.beep(988, 0.25, 3);
  clearInterval(player.interval);
  wakeLock.off();
  const el = document.getElementById('player');
  el.className = 'player done';
  el.replaceChildren(
    h('div', { class: 'step' },
      h('p', { class: 'kind' }, completed ? 'Done' : 'Stopped'),
      h('h1', {}, completed && counted ? 'Nice work.' : counted ? 'That still counts.' : 'No problem.'),
      h('p', { class: 'cue' },
        counted ? `${minutes(seconds)} min of ${routine.name.toLowerCase()} logged for today.` : 'Nothing logged. Come back whenever.')),
    h('div', { class: 'done-actions' },
      h('a', { class: 'btn', href: '#/stretch' }, 'Back to routines'),
      h('button', { class: 'btn ghost', onclick: () => route() }, 'Do it again')),
  );
}

let renderedDay = null; // the day the current screen was drawn for

// Coming back to the app: if the day has rolled over (by the "day starts at"
// setting), redraw Today/Stretch so they don't stay on yesterday. The stretch
// player and Settings are left alone.
function recheckDay() {
  if (document.visibilityState !== 'visible') return;
  if (player && player.timer.status === 'running') {
    wakeLock.on();
    tick();
  }
  const page = (location.hash || '#/today').split('/')[1];
  if (['today', 'train', 'stretch', 'meals', 'calibration', 'body', 'history', 'skills'].includes(page) && S.today(data) !== renderedDay) route();
}
document.addEventListener('visibilitychange', recheckDay);
window.addEventListener('pageshow', recheckDay);

// ---------- sound, speech, wake lock (all optional, fail quietly) ----------
// iOS only allows audio, speech and wake lock to start inside a real tap, so
// the routine card calls this synchronously in its click handler.
function primeForPlayback() {
  audio.unlock();
  if (data.settings.speak) say('');
  wakeLock.on();
}

const device = createDevice(() => data.settings);
const { audio, say, wakeLock } = device;
// iOS can load its voice list late: refill the Settings picker whenever it changes.
device.voices.onChange(() => document.getElementById('voice-pick')?.refill?.());

// ---------- settings & backup ----------
function renderSettings() {
  const toggle = (key, label, hint) =>
    h('label', { class: 'row' },
      h('span', {}, label, hint ? h('small', { class: 'muted block' }, hint) : null),
      h('input', {
        type: 'checkbox', role: 'switch', checked: data.settings[key],
        onchange: (e) => { data.settings[key] = e.target.checked; persist(); },
      }));
  const last = data.lastBackupAt ? new Date(data.lastBackupAt) : null;
  const daysSince = last ? Math.floor((Date.now() - last) / 86400000) : null;
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: onImportFile });
  const mergeInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'merge-file', onchange: onMergeFile });
  app.append(
    h('header', { class: 'page-head' }, h('h1', {}, 'Settings')),
    // Spread, not null: native append would print "null".
    ...(data.settings.setupDone ? [] : [h('section', { class: 'panel hint', id: 'setup' },
      h('h2', {}, 'First-time setup'),
      h('p', {}, 'The app comes with no personal numbers. Fill these in once, below:'),
      h('ul', {},
        h('li', {}, h('a', { href: '#/settings', onclick: (e) => jump(e, 'day-start') }, 'Day starts at'), ' (Check-in)'),
        h('li', {}, h('a', { href: '#/settings', onclick: (e) => jump(e, 'plan-start') }, 'Plan start'), ' (Workouts)'),
        h('li', {}, h('a', { href: '#/settings', onclick: (e) => jump(e, 'calendar-reminders') }, 'Reminder times'), ' (Calendar reminders)'),
        h('li', {}, h('a', { href: '#/settings', onclick: (e) => jump(e, 't-kcalMin') }, 'Calories and protein'), ' (Food targets)'),
        h('li', {}, h('a', { href: '#/settings', onclick: (e) => jump(e, 'b-weightGoalMin') }, 'Starting weight and waist, and goals'), ' (Body goals)')),
      h('p', { class: 'muted small-print' }, 'Anything left blank just isn\u2019t shown. You can change all of it later.'),
      h('button', { type: 'button', class: 'btn', id: 'setup-done', onclick: () => {
        data.settings.setupDone = true; persist();
        document.getElementById('setup')?.remove();
        toast('Setup saved.');
      } }, 'Done'))]),
    h('section', { class: 'panel' },
      h('h2', {}, 'Backup'),
      h('p', { class: 'muted' },
        'Your data lives only on this phone. iPhone can clear web app data, so save a backup to Files or iCloud Drive now and then. Progress photos have their own backup (Body > Progress photos).'),
      h('p', {}, last ? `Last backup: ${daysSince === 0 ? 'today' : daysSince === 1 ? 'yesterday' : `${daysSince} days ago`}.` : 'No backup yet.'),
      h('button', { class: 'btn', onclick: exportBackup }, 'Save backup'),
      h('div', { class: 'btn-pair' },
        h('button', { class: 'btn ghost', id: 'restore-btn', onclick: () => fileInput.click() }, 'Restore from backup'),
        h('button', { class: 'btn ghost', id: 'merge-btn', onclick: () => mergeInput.click() }, 'Merge backup')),
      h('p', { class: 'muted small-print', id: 'merge-note' }, 'Restore replaces everything here with the file. Merge lets you tick which parts of the file to bring in, then adds what this device doesn\u2019t have and, where both have the same entry, keeps the newer one. Merge never deletes anything, so you can move data between your phone and computer both ways. A photo backup can be merged here too.'),
      fileInput,
      mergeInput,
      localStorage.getItem(S.UNDO_KEY)
        ? h('button', { class: 'btn link', id: 'undo-restore', onclick: onUndoImport }, 'Undo last restore or merge')
        : null),
    h('section', { class: 'panel' },
      h('h2', {}, 'Check-in'),
      h('label', { class: 'row' },
        h('span', {}, 'Day starts at', h('small', { class: 'muted block' }, 'Check-ins and stretches before this time count for the day before.')),
        h('select', { id: 'day-start', onchange: (e) => { data.settings.dayStartHour = Number(e.target.value); persist(); } },
          Array.from({ length: 24 }, (_, hr) => h('option', { value: String(hr), selected: hr === data.settings.dayStartHour }, hourLabel(hr))))),
      h('label', { class: 'row' },
        h('span', {}, 'Weekly target follows the plan', h('small', { class: 'muted block' }, '2 workouts a week in weeks 1–4, then 3.')),
        h('input', { type: 'checkbox', role: 'switch', id: 'target-auto', checked: data.settings.weeklyTargetAuto,
          onchange: (e) => { data.settings.weeklyTargetAuto = e.target.checked; persist(); document.getElementById('target-row').hidden = e.target.checked; } })),
      h('div', { class: 'row', id: 'target-row', hidden: data.settings.weeklyTargetAuto },
        h('span', {}, 'Weekly workout target', h('small', { class: 'muted block' }, 'A, B and 10-min sessions count.')),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', class: 'chip', 'aria-label': 'Lower target', onclick: () => setTarget(-1) }, '−'),
          h('span', { class: 'target-val', id: 'target-val' }, data.settings.weeklyTarget),
          h('button', { type: 'button', class: 'chip', 'aria-label': 'Raise target', onclick: () => setTarget(1) }, '+')))),
    h('section', { class: 'panel', id: 'workout-settings' },
      h('h2', {}, 'Workouts'),
      h('label', { class: 'row' },
        h('span', {}, 'Plan start', h('small', { class: 'muted block' }, 'Week 1 of the ramp-up starts here.')),
        h('input', { type: 'date', id: 'plan-start', class: 'date-in', value: data.settings.planStart,
          onchange: (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { data.settings.planStart = e.target.value; persist(); } else e.target.value = data.settings.planStart; } })),
      h('div', { class: 'row' },
        h('span', {}, 'Rest between sets', h('small', { class: 'muted block' }, 'The plan says 60–90 seconds.')),
        h('div', { class: 'chips rest-chips', role: 'group', 'aria-label': 'Rest between sets', style: '--cols:3' },
          W.REST_CHOICES.map((sec) => h('button', { type: 'button', class: 'chip', 'data-rest': String(sec), 'aria-pressed': String(data.settings.restSecs === sec),
            onclick: (e) => {
              data.settings.restSecs = sec; persist();
              for (const b of e.target.parentElement.children) b.setAttribute('aria-pressed', String(b === e.target));
            } }, `${sec} s`)))),
      toggle('pullupBar', 'Pull-up bar is up', 'Adds dead hangs and negatives, and swaps rows for negatives in Workout A.')),
    calendarSection(),
    h('section', { class: 'panel' },
      h('h2', {}, 'Food targets'),
      targetRow('Calories a day', 'kcal', 'kcalMin', 'kcalMax'),
      targetRow('Protein a day', 'g', 'proteinMin', 'proteinMax'),
      h('p', { class: 'muted small-print', id: 'targets-note' }, 'A range: anything inside it counts as met.')),
    bodyGoalsSection(() => data, (body) => { data.settings.body = body; persist(); }),
    h('section', { class: 'panel' },
      h('h2', {}, 'Timer'),
      toggle('sound', 'Beeps', "Muted when your iPhone's silent switch is on."),
      toggle('speak', 'Say stretch names aloud'),
      voicePicker()),
    h('section', { class: 'panel' },
      h('h2', {}, 'About'),
      h('p', { class: 'muted' }, `Version ${VERSION}`),
      h('p', { class: 'muted', id: 'storage-status' }, ''),
      h('p', { class: 'muted' }, 'Stretches here are general suggestions, not medical advice. Stop anything that hurts.')),
  );
  storageStatus();
}

// ---------- spoken voice (v1.0.3, D-037) ----------
function voicePicker() {
  const select = h('select', { id: 'voice-pick', 'aria-label': 'Voice',
    onchange: (e) => { data.settings.voice = e.target.value || null; persist(); } });
  const status = h('small', { class: 'muted block', id: 'voice-status' }, '');
  select.refill = () => {
    const list = device.voices.list();
    const saved = data.settings.voice;
    const best = list[0];
    select.replaceChildren(
      h('option', { value: '', selected: !saved }, best ? `Best available (${V.voiceLabel(best).split(' · ')[0]})` : 'Phone default'),
      ...list.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === saved }, V.voiceLabel(v))));
    // The saved voice is gone (deleted from the phone): say so; speech falls back to the best one.
    const missing = saved && list.length && !list.some((v) => v.voiceURI === saved);
    status.textContent = !list.length ? 'Loading voices… (none offered yet)' : missing ? 'Your chosen voice is no longer on this phone, so the best available one is used.' : '';
  };
  select.refill();
  return h('div', { class: 'voice-pick' },
    h('label', { class: 'row', for: 'voice-pick' },
      h('span', {}, 'Voice', status),
      select),
    h('button', { type: 'button', class: 'btn', id: 'voice-test', onclick: () => say('Hip flexor stretch, left side. Up next: hamstring stretch.', select.value || data.settings.voice) }, 'Test voice'),
    h('p', { class: 'muted small-print', id: 'voice-note' }, 'For a more natural voice, download an Enhanced or Premium voice in iPhone Settings > Accessibility > Spoken Content > Voices > English.'));
}

// ---------- calendar reminders (v1.0.1, D-035) ----------
function calendarSection() {
  const week = W.planWeek(data.settings.planStart, S.today(data));
  const daysNote = (r) => (r.id === 'workout'
    ? (week < K.STAGE_2_WEEK ? 'Tue and Sat now, then Mon, Wed and Fri from plan week 5' : 'Mon, Wed and Fri')
    : r.label);
  const set = (id, patch) => {
    data.settings.reminders = K.cleanReminderSettings({ ...data.settings.reminders, [id]: { ...data.settings.reminders[id], ...patch } });
    persist();
  };
  const rows = K.REMINDERS.map((r) => {
    const c = data.settings.reminders[r.id];
    return h('div', { class: 'row reminder-row', 'data-reminder': r.id },
      h('label', { class: 'reminder-pick' },
        h('input', { type: 'checkbox', id: `rem-${r.id}`, checked: c.on, onchange: (e) => set(r.id, { on: e.target.checked }) }),
        h('span', {}, r.title, h('small', { class: 'muted block' }, `${daysNote(r)} · ${r.minutes} min`))),
      h('input', { type: 'time', class: 'date-in time-in', id: `rem-${r.id}-time`, value: c.time, 'aria-label': `${r.title} time`,
        onchange: (e) => { if (/^\d\d:\d\d$/.test(e.target.value)) set(r.id, { time: e.target.value }); else e.target.value = data.settings.reminders[r.id].time; } }));
  });
  const file = () => {
    const now = new Date();
    const events = K.planEvents(data, localDate(now));
    if (!events.length) { toast('Tick at least one reminder first.'); return null; }
    const name = K.icsFileName(now);
    return { name, file: new File([K.buildIcs(events, now)], name, { type: 'text/calendar' }), count: events.length };
  };
  const download = () => {
    const f = file();
    if (!f) return;
    const url = URL.createObjectURL(f.file);
    h('a', { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(`Calendar file ready (${f.count} repeating event${f.count === 1 ? '' : 's'}).`);
  };
  const saveToFiles = async () => {
    const f = file();
    if (!f) return;
    try {
      if (navigator.canShare?.({ files: [f.file] })) await navigator.share({ files: [f.file], title: f.name });
      else return download();
      toast('Now open the file in the Files app and tap Add All.');
    } catch (err) {
      if (err?.name !== 'AbortError') toast("Couldn't make the calendar file.");
    }
  };
  return h('section', { class: 'panel', id: 'calendar-reminders' },
    h('h2', {}, 'Calendar reminders'),
    h('p', { class: 'muted' }, 'Puts repeating events with an alert in your iPhone Calendar, so you get reminded even when the app is closed. Times are New York time. Tick the ones you want and set the times.'),
    rows,
    h('button', { type: 'button', class: 'btn', id: 'cal-add', onclick: download }, 'Add reminders to Calendar'),
    h('button', { type: 'button', class: 'btn ghost', id: 'cal-files', onclick: saveToFiles }, 'Save to Files'),
    h('p', { class: 'muted small-print' }, 'If “Add reminders to Calendar” does nothing (it can happen in a home-screen app), use Save to Files, then tap the file in the Files app and choose Add All.'),
    h('p', { class: 'muted small-print', id: 'cal-change-note' }, 'Changing times later: in Calendar, delete the old Fitness events first (tap one > Delete Event > Delete All Future Events), then add the new file. Otherwise you get both.'));
}

// Settings > First-time setup: scroll to a field (the hash stays #/settings).
function jump(e, id) {
  e.preventDefault();
  const el = document.getElementById(id);
  el?.scrollIntoView({ block: 'center' });
  el?.focus?.({ preventScroll: true });
}

const showNum = (v) => (Number.isFinite(v) ? String(v) : '');
function targetRow(label, unit, minKey, maxKey) {
  const input = (key, aria) => h('input', {
    type: 'text', inputmode: 'numeric', class: 'num-in', id: `t-${key}`, 'aria-label': aria, value: showNum(data.settings.targets[key]),
    onchange: (e) => {
      const n = Number(String(e.target.value).replace(/[,\s]/g, ''));
      if (Number.isInteger(n) && n >= 0 && n <= 10000) {
        data.settings.targets = cleanTargets({ ...data.settings.targets, [key]: n });
        persist();
      }
      // Show what was kept (also re-orders the range if it was entered backwards).
      document.getElementById(`t-${minKey}`).value = showNum(data.settings.targets[minKey]);
      document.getElementById(`t-${maxKey}`).value = showNum(data.settings.targets[maxKey]);
    },
  });
  return h('div', { class: 'row' }, h('span', {}, label),
    h('div', { class: 'range-in' }, input(minKey, `${label} from`), h('span', { class: 'muted' }, 'to'), input(maxKey, `${label} to`), h('span', { class: 'muted' }, unit)));
}

function setTarget(delta) {
  data.settings.weeklyTarget = Math.max(1, Math.min(7, data.settings.weeklyTarget + delta));
  persist();
  document.getElementById('target-val').textContent = data.settings.weeklyTarget;
}

async function storageStatus() {
  const el = document.getElementById('storage-status');
  if (!el || !navigator.storage?.persisted) return;
  try {
    const ok = await navigator.storage.persisted();
    el.textContent = ok ? 'Storage: protected from automatic clean-up.' : 'Storage: not protected. Keep backups.';
  } catch { /* ignore */ }
}

async function exportBackup() {
  const now = new Date();
  const json = JSON.stringify(S.makeBackup(data, now), null, 2);
  const name = S.backupFileName(now);
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    data.lastBackupAt = now.toISOString();
    persist();
    toast('Backup ready.');
    route();
  } catch (err) {
    if (err?.name !== 'AbortError') toast("Couldn't make the backup file.");
  }
}

async function onImportFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const { exportedAt, data: incoming } = S.parseBackup(text);
    const when = exportedAt ? new Date(exportedAt).toLocaleString() : 'an unknown date';
    if (!confirm(`Replace the data on this phone with the backup from ${when}?\n\n(${Object.keys(incoming.checkins).length} check-ins, ${incoming.meals.length} meals, ${incoming.weighIns.length} weigh-ins, ${incoming.waists.length} waist measurements, ${incoming.sessions.length} workouts, ${incoming.stretchLog.length} stretch sessions. You can undo this.)`)) return;
    setData(S.importBackup(localStorage, text).data);
    toast('Backup restored.');
    route();
  } catch (err) {
    toast(err.message || "Couldn't read that file.");
  }
}

function onUndoImport() {
  const restored = S.undoImport(localStorage);
  if (restored) {
    setData(restored);
    toast('Undone. Your data is back as it was.');
  }
  route();
}

// ---------- merge sync (v1.1, D-039; selection screen v1.1.1) ----------
// Picking a file opens #/merge: a checkbox per section, the summary for the ticked ones,
// then Merge. The file's contents wait in `pendingMerge` (only for this visit).
let pendingMerge = null;

async function onMergeFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    let kind = null;
    try { kind = JSON.parse(text)?.kind; } catch { /* parseBackup explains */ }
    if (kind === P.PHOTO_BACKUP_KIND) {
      const { exportedAt, photos } = P.parsePhotoBackup(text);
      let existing;
      try { existing = await P.allPhotos(); } catch { toast('Photo storage isn\u2019t available here.'); return; }
      pendingMerge = { photos: true, exportedAt, existing, plan: Y.planPhotoMerge(existing, photos) };
    } else {
      const { exportedAt, data: incoming } = S.parseBackup(text);
      pendingMerge = { photos: false, exportedAt, incoming, counts: Y.sectionCounts(Y.mergeData(data, incoming)) };
    }
    location.hash = '#/merge';
  } catch (err) {
    toast(err.message || "Couldn't read that file.");
  }
}

function renderMergeScreen() {
  const pm = pendingMerge;
  if (!pm) { location.replace('#/settings'); return; }
  const when = pm.exportedAt ? new Date(pm.exportedAt).toLocaleString() : 'an unknown date';
  // What each section would bring: { added, updated }, or null when the file has none of it.
  const counts = (id) => {
    const s = Y.SECTIONS.find((x) => x.id === id);
    if (pm.photos) return s.photos ? { added: pm.plan.add.length, updated: pm.plan.replace.length } : null;
    if (s.photos) return null;
    return Y.sectionHasData(pm.incoming, id) ? pm.counts[id] : null;
  };
  const boxes = [];
  const summary = h('p', { class: 'merge-summary', id: 'merge-summary', 'aria-live': 'polite' });
  const apply = h('button', { type: 'button', class: 'btn', id: 'merge-apply', onclick: () => applyMerge(ticked()) }, 'Merge');
  const ticked = () => boxes.filter((b) => b.checked && !b.disabled).map((b) => b.dataset.section);
  const paint = () => {
    let a = 0;
    let u = 0;
    for (const id of ticked()) { const c = counts(id); a += c.added; u += c.updated; }
    summary.textContent = !ticked().length ? 'Nothing ticked.' : a || u ? `${a} added, ${u} updated.` : 'Nothing new in the ticked sections.';
    apply.disabled = !(a || u);
  };
  const rows = Y.SECTIONS.map((s) => {
    const c = counts(s.id);
    const box = h('input', { type: 'checkbox', id: `merge-s-${s.id}`, 'data-section': s.id, disabled: !c, checked: !!c && !s.startOff, onchange: paint });
    boxes.push(box);
    const detail = !c ? (s.photos ? 'Photos have their own backup file: pick it with Merge backup.' : 'Not in this file.')
      : c.added || c.updated ? `${c.added} added, ${c.updated} updated` : 'Nothing new';
    return h('label', { class: 'row merge-row', for: `merge-s-${s.id}` },
      h('span', {}, s.label, h('small', { class: 'muted block' }, detail,
        s.id === 'settings' ? '. Voice, beeps and spoken names always stay as they are on each device.' : '')),
      box);
  });
  const setAll = (on) => { for (const b of boxes) if (!b.disabled) b.checked = on; paint(); };
  app.append(
    h('p', { class: 'back' }, h('a', { href: '#/settings', id: 'merge-cancel' }, '\u2039 Settings')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Merge backup'),
      h('p', { class: 'muted' }, `From the ${pm.photos ? 'photo backup' : 'backup'} of ${when}. Tick what to bring in. Unticked sections stay exactly as they are here. Nothing here is deleted, and you can undo the merge.`)),
    h('section', { class: 'panel', id: 'merge-screen' },
      h('div', { class: 'btn-pair' },
        h('button', { type: 'button', class: 'btn ghost', id: 'merge-all', onclick: () => setAll(true) }, 'Select all'),
        h('button', { type: 'button', class: 'btn ghost', id: 'merge-none', onclick: () => setAll(false) }, 'Select none')),
      rows,
      summary,
      apply,
      h('a', { class: 'btn ghost', href: '#/settings' }, 'Cancel')));
  paint();
}

async function applyMerge(sections) {
  const pm = pendingMerge;
  if (!pm || !sections.length) return;
  if (pm.photos) return applyPhotoMerge(pm);
  try {
    const result = Y.mergeData(data, pm.incoming, { sections });
    setData(S.applyMerged(localStorage, result.data));
    pendingMerge = null;
    location.hash = '#/settings';
    toast(`Merged: ${result.totalAdded} added, ${result.totalUpdated} updated.`, { label: 'Undo', fn: onUndoImport });
  } catch (err) {
    toast(err?.name === 'QuotaExceededError' ? 'The phone is out of space, so nothing was merged.' : (err.message || 'Couldn\u2019t merge that file.'));
  }
}

// A photo backup: add missing photos, and where both have the same date and pose keep the newer.
async function applyPhotoMerge(pm) {
  const { plan, existing } = pm;
  const before = existing.filter((p) => plan.replace.some((r) => r.id === p.id));
  pendingMerge = null;
  location.hash = '#/settings';
  try {
    for (const p of [...plan.add, ...plan.replace]) await P.savePhoto(p, p.bytes);
  } catch (err) {
    toast(err?.name === 'QuotaExceededError' ? 'The phone is out of space for photos.' : 'Couldn\u2019t save every photo.');
    return;
  }
  toast(`Photos merged: ${plan.add.length} added, ${plan.replace.length} updated.`, { label: 'Undo', fn: async () => {
    try {
      for (const p of plan.add) await P.deletePhoto(p.id);
      for (const p of before) await P.savePhoto(p, p.bytes);
      toast('Photo merge undone.');
    } catch { toast('Couldn\u2019t undo every photo.'); }
  } });
}

// ---------- service worker & storage protection ----------
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  const registering = navigator.serviceWorker.register('./sw.js').catch(() => null);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.querySelector('.update-bar')) return; // first install: nothing to announce
    const bar = h('button', { type: 'button', class: 'update-bar', onclick: () => location.reload() }, 'New version ready. Tap to reload.');
    document.body.append(bar);
  });
  // A home-screen app is often resumed rather than reopened, and the browser only looks
  // for a new sw.js on a page load. So also look when the app comes back into view,
  // at most once an hour (v1.0, D-034).
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 3600000) return;
    lastCheck = Date.now();
    registering.then((reg) => reg?.update()).catch(() => {});
  });
}
navigator.storage?.persist?.().catch(() => {});

route();
