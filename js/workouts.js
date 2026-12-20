// Workout log: the plan's ramp-up, building a session, the session in progress,
// saving it (which fills the day's check-in), level-up hints, the knee rule and
// personal bests. Pure functions, no DOM. The plan itself is in workout-plan.js.
import { addDays, isDateString, parseDate, weekStart, localDate, updatedOf } from './dates.js';
import * as P from './workout-plan.js';
import { getCheckin, setField, COUNTS_AS_WORKOUT, DEFAULT_WEEKLY_TARGET } from './checkin.js';

export const REST_CHOICES = [60, 75, 90];
export const DEFAULT_REST = 90;
const UNITS = ['reps', 'secs', 'steps'];
const LB_MAX = 300;

let counter = 0;
const newId = (prefix, now = new Date()) => `${prefix}${now.getTime().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const daysBetween = (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000);
const ymd = (s) => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };

// ---------- settings ----------
// With no plan start yet (first run), the plan starts on the day the app is first opened;
// it can be changed in Settings > Workouts (v1.0.2: no personal date in the code).
export function cleanWorkoutSettings(s = {}, fallbackStart = localDate(new Date())) {
  return {
    planStart: isDateString(s.planStart) ? s.planStart : fallbackStart,
    restSecs: Number.isInteger(s.restSecs) && s.restSecs >= 15 && s.restSecs <= 600 ? s.restSecs : DEFAULT_REST,
    pullupBar: typeof s.pullupBar === 'boolean' ? s.pullupBar : false,
    weeklyTargetAuto: typeof s.weeklyTargetAuto === 'boolean' ? s.weeklyTargetAuto : true,
  };
}

// ---------- the ramp-up ("Making it stick") ----------
// Week 1 starts on the plan start date. Dates before it count as week 1.
export function planWeek(planStart, date) {
  const d = daysBetween(planStart, date);
  return d < 0 ? 1 : Math.floor(d / 7) + 1;
}
export const isBeforeStart = (planStart, date) => date < planStart;

export function ramp(week) {
  return {
    week,
    sets: week <= 4 ? 2 : 3,
    sessions: week <= 4 ? 2 : 3,
    finisher: week >= 5,
    carry: week >= 5,
    skills: week >= 9,
    // Push-ups, rows, squats: 4 sets after 6 weeks of 3-set training, i.e. week 11 on (v0.5.1, D-024).
    heavySets: week >= 11 ? 4 : week <= 4 ? 2 : 3,
  };
}

export function rampFor(data, date) {
  return ramp(planWeek(data.settings.planStart, date));
}

// Weekly workout target for the Mon-Sun week containing `date`: the ramp-up's
// sessions (2, then 3 from week 5), unless one is set in Settings.
export function weeklyTarget(data, date) {
  const s = data.settings;
  if (s.weeklyTargetAuto === false) return s.weeklyTarget || DEFAULT_WEEKLY_TARGET;
  return rampFor(data, addDays(weekStart(date), 6)).sessions;
}

// ---------- levels ----------
export function ladderFor(key) {
  return key === 'lsit' ? P.LSIT : P.LADDERS[key] || null;
}
export function levelOf(data, key) {
  const ladder = ladderFor(key);
  if (!ladder) return 0;
  const v = data.levels?.[key];
  return Number.isInteger(v) && v >= 0 && v < ladder.steps.length ? v : ladder.start;
}
export function setLevel(data, key, level) {
  const ladder = ladderFor(key);
  if (!ladder) return data;
  const v = Math.max(0, Math.min(ladder.steps.length - 1, level));
  return { ...data, levels: { ...(data.levels || {}), [key]: v } };
}
export function cleanLevels(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of [...Object.keys(P.LADDERS), 'lsit']) {
    const v = raw[key];
    if (Number.isInteger(v) && v >= 0 && v < ladderFor(key).steps.length) out[key] = v;
  }
  return out;
}

// The ladder key an exercise moves on ('lsit' for the L-sit), or null.
export const ladderKeyOf = (exId) => (exId === 'lsit' ? 'lsit' : P.EXERCISES[exId]?.movement || null);

// Display name and range of an exercise at a level.
export function variation(exId, level) {
  const ex = P.EXERCISES[exId];
  const key = ladderKeyOf(exId);
  if (key === 'lsit') {
    const [lo, hi] = P.LSIT.ranges[level];
    return { name: P.LSIT.steps[level], cue: P.LSIT.cues[level], lo, hi };
  }
  return { name: key ? P.LADDERS[key].steps[level] : ex.name, cue: null, lo: ex.lo ?? null, hi: ex.hi ?? null };
}

// ---------- skills roadmap ----------
export function cleanTests(raw) {
  const ids = new Set(P.SKILL_PHASES.flatMap((p) => p.tests.map((t) => t.id)));
  const out = {};
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (ids.has(k) && isDateString(v)) out[k] = v;
  return out;
}
export function markTest(data, id, date) {
  const tests = { ...(data.skillTests || {}) };
  if (date) tests[id] = date; else delete tests[id];
  return { ...data, skillTests: tests };
}
// Current phase: the first with a test not yet passed (the last phase has none: ongoing).
export function skillPhase(data) {
  const passed = data.skillTests || {};
  return P.SKILL_PHASES.find((p) => p.tests.some((t) => !passed[t.id])) || P.SKILL_PHASES[P.SKILL_PHASES.length - 1];
}

// Holds logged on the Skills page (outside a session): { id, date, at, ex, level, value }.
export function cleanHold(h) {
  const ex = P.EXERCISES[h?.ex];
  if (!ex || !ex.skill || !isDateString(h.date) || !(Number.isInteger(h.value) && h.value > 0 && h.value <= 3600)) return null;
  const level = h.ex === 'lsit' && Number.isInteger(h.level) && h.level >= 0 && h.level < P.LSIT.steps.length ? h.level : 0;
  return { id: typeof h.id === 'string' && h.id ? h.id : newId('h'), date: h.date, at: typeof h.at === 'string' ? h.at : null, ex: h.ex, level, value: h.value, updatedAt: updatedOf(h) };
}
export const cleanHolds = (raw) => (Array.isArray(raw) ? raw.map(cleanHold).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date) || String(a.at).localeCompare(String(b.at))) : []);
export function addHold(data, { ex, level, value, date }, now = new Date()) {
  const h = cleanHold({ id: newId('h', now), date, at: now.toISOString(), ex, level, value });
  if (!h) return { error: 'Enter a number of seconds (or reps), e.g. 20.' };
  return { data: { ...data, holds: cleanHolds([...(data.holds || []), h]) }, hold: h };
}
export function removeHold(data, id) {
  const list = data.holds || [];
  return { data: { ...data, holds: list.filter((h) => h.id !== id) }, removed: list.find((h) => h.id === id) || null };
}
export function restoreHold(data, hold) {
  if (!hold || (data.holds || []).some((h) => h.id === hold.id)) return data;
  return { ...data, holds: cleanHolds([...(data.holds || []), hold]) };
}

// ---------- building a session ----------
function entryFor(data, exId, sets, section) {
  const ex = P.EXERCISES[exId];
  const key = ladderKeyOf(exId);
  const level = key ? levelOf(data, key) : 0;
  const v = variation(exId, level);
  const prev = lastEntry(data, exId, level);
  const values = Array.from({ length: sets }, (_, i) => prev?.sets[i] ?? prev?.sets.at(-1) ?? v.lo ?? null);
  return {
    ex: exId, section, movement: key, level, name: v.name, unit: ex.unit, lo: v.lo, hi: v.hi,
    perSide: !!ex.perSide, target: sets,
    sets: values.map((value) => ({ value, done: false })),
    added: prev?.added ? { ...prev.added } : null,
    swap: null,
  };
}

// The exercise list for a session. opts: { workout: 'A'|'B', quick, date }.
export function planSession(data, { workout, quick = false, date }) {
  const r = rampFor(data, date);
  const bar = !!data.settings.pullupBar;
  const w = P.WORKOUTS[workout];
  const out = [];
  const setsFor = (exId) => {
    const ex = P.EXERCISES[exId];
    if (quick) return 1;
    if (ex.sets) return ex.sets;
    return ex.heavy ? r.heavySets : r.sets;
  };
  let skills = [];
  if (r.skills && !quick) {
    skills = skillPhase(data).block.filter((id) => bar || !P.EXERCISES[id].bar);
    skills.forEach((id) => out.push(entryFor(data, id, setsFor(id), 'skills')));
  }
  for (const id of w.main) {
    if (id === 'superman' && r.carry && !quick) {
      // Carry strength replaces superman holds in Workout B from week 5.
      w.carry.forEach((c) => out.push(entryFor(data, c, setsFor(c), 'carry')));
      continue;
    }
    const exId = id === 'row' && workout === 'A' && bar ? 'negatives' : id; // bar up: negatives replace rows in A
    out.push(entryFor(data, exId, setsFor(exId), 'main'));
    if (id === 'deadbug' && r.skills && !quick) out.push(entryFor(data, 'legraise', setsFor('legraise'), 'main'));
  }
  if (r.finisher && !quick) {
    for (const id of w.finisher) {
      let exId = id;
      if (id === 'chinneg' && !bar) exId = 'curls'; // until the bar is up, backpack curls
      if (id === 'hollowfin' && skills.includes('hollow')) continue; // already in the skills block
      out.push(entryFor(data, exId, setsFor(exId), 'finisher'));
    }
  }
  return out;
}

export function startDraft(data, { workout, quick = false, date }, now = new Date()) {
  const draft = {
    id: newId('s', now), date, at: now.toISOString(), workout, quick: !!quick,
    week: planWeek(data.settings.planStart, date), step: 0, warmup: [], prep: [],
    entries: planSession(data, { workout, quick, date }), knee: null, note: '',
  };
  return { ...data, sessionDraft: draft };
}

export const updateDraft = (data, fn) => (data.sessionDraft ? { ...data, sessionDraft: fn(structuredClone(data.sessionDraft)) } : data);
export const discardDraft = (data) => ({ ...data, sessionDraft: null });

// Screens of a session, in order: warm-up, wrist prep (with skills), one per exercise, finish.
export function stepsOf(draft) {
  const steps = [{ kind: 'warmup' }];
  draft.entries.forEach((e, i) => {
    if (e.section === 'skills' && !steps.some((s) => s.kind === 'prep')) steps.push({ kind: 'prep' });
    steps.push({ kind: 'exercise', index: i });
  });
  steps.push({ kind: 'finish' });
  return steps;
}

export const doneSets = (entry) => entry.sets.filter((s) => s.done && Number.isFinite(s.value)).map((s) => s.value);
export const loggedCount = (draft) => draft.entries.reduce((n, e) => n + doneSets(e).length, 0);

// Save the session in progress. Entries with no logged set are left out. A session
// with nothing logged is not saved ({ empty: true }). Fills the day's check-in.
export function finishDraft(data, now = new Date()) {
  const d = data.sessionDraft;
  if (!d) return { data, session: null };
  const entries = d.entries.map((e) => ({
    ex: e.ex, name: e.swap || e.name, movement: e.movement, level: e.level, unit: e.unit, lo: e.lo, hi: e.hi,
    perSide: e.perSide, target: e.target, sets: doneSets(e), added: e.added && e.added.lb > 0 ? e.added : null, swap: e.swap || null,
  })).filter((e) => e.sets.length);
  if (!entries.length) return { data, session: null, empty: true };
  const session = cleanSession({
    id: d.id, date: d.date, at: d.at, endedAt: now.toISOString(), workout: d.workout, quick: d.quick, week: d.week,
    knee: d.knee, note: d.note, entries,
  });
  let next = { ...data, sessionDraft: null, sessions: cleanSessions([...(data.sessions || []), session]) };
  next = fillCheckin(next, session, now);
  return { data: next, session };
}

// The check-in's Workout for that day: A, B or 10-min. Never downgrades a full
// session to 10-min, and replaces walk/rest/off (a workout happened).
export function fillCheckin(data, session, now = new Date()) {
  const kind = session.quick ? '10min' : session.workout;
  const current = getCheckin(data, session.date).workout;
  const keep = current === kind || (COUNTS_AS_WORKOUT.has(current) && current !== '10min');
  return keep ? data : setField(data, session.date, 'workout', kind, now);
}

export function removeSession(data, id) {
  const list = data.sessions || [];
  return { data: { ...data, sessions: list.filter((s) => s.id !== id) }, removed: list.find((s) => s.id === id) || null };
}
export function restoreSession(data, session) {
  if (!session || (data.sessions || []).some((s) => s.id === session.id)) return data;
  return { ...data, sessions: cleanSessions([...(data.sessions || []), session]) };
}

// ---------- cleaning for storage ----------
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
function cleanAdded(a) {
  if (!a || typeof a !== 'object') return null;
  const lb = num(a.lb, 0, LB_MAX);
  return lb ? { kind: a.kind === 'backpack' ? 'backpack' : 'vest', lb: Math.round(lb * 2) / 2 } : null;
}
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || !P.EXERCISES[e.ex]) return null;
  const sets = Array.isArray(e.sets) ? e.sets.map((v) => num(v, 0, 3600)).filter((v) => v !== null).map(Math.round) : [];
  if (!sets.length) return null;
  const ex = P.EXERCISES[e.ex];
  return {
    ex: e.ex,
    name: typeof e.name === 'string' && e.name ? e.name.slice(0, 80) : ex.name,
    movement: ladderKeyOf(e.ex),
    level: Number.isInteger(e.level) && e.level >= 0 && e.level < 10 ? e.level : 0,
    unit: UNITS.includes(e.unit) ? e.unit : ex.unit,
    lo: num(e.lo, 0, 3600), hi: num(e.hi, 0, 3600),
    perSide: !!e.perSide,
    target: Number.isInteger(e.target) && e.target >= 1 && e.target <= 10 ? e.target : sets.length,
    sets,
    added: cleanAdded(e.added),
    swap: typeof e.swap === 'string' && e.swap ? e.swap.slice(0, 80) : null,
  };
}
export function cleanSession(s) {
  if (!s || typeof s !== 'object' || !isDateString(s.date) || !P.WORKOUTS[s.workout]) return null;
  const entries = Array.isArray(s.entries) ? s.entries.map(cleanEntry).filter(Boolean) : [];
  if (!entries.length) return null;
  return {
    id: typeof s.id === 'string' && s.id ? s.id : newId('s'),
    date: s.date,
    at: typeof s.at === 'string' ? s.at : null,
    endedAt: typeof s.endedAt === 'string' ? s.endedAt : null,
    workout: s.workout,
    quick: !!s.quick,
    week: Number.isInteger(s.week) && s.week >= 1 ? s.week : null,
    knee: Number.isInteger(s.knee) && s.knee >= 0 && s.knee <= 10 ? s.knee : null,
    note: typeof s.note === 'string' ? s.note.slice(0, 1000) : '',
    entries,
    updatedAt: updatedOf(s, s.endedAt),
  };
}
const bySessionTime = (a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || ''));
export const cleanSessions = (raw) => (Array.isArray(raw) ? raw.map(cleanSession).filter(Boolean).sort(bySessionTime) : []);

// A draft is kept only if it still has the expected shape (it is rebuilt otherwise).
export function cleanDraft(d) {
  if (!d || typeof d !== 'object' || !isDateString(d.date) || !P.WORKOUTS[d.workout] || !Array.isArray(d.entries)) return null;
  const entries = d.entries.filter((e) => e && P.EXERCISES[e.ex] && Array.isArray(e.sets) && e.sets.every((s) => s && typeof s === 'object'));
  if (!entries.length) return null;
  return {
    id: typeof d.id === 'string' ? d.id : newId('s'), date: d.date, at: typeof d.at === 'string' ? d.at : new Date().toISOString(),
    workout: d.workout, quick: !!d.quick, week: Number.isInteger(d.week) ? d.week : 1,
    step: Number.isInteger(d.step) && d.step >= 0 ? d.step : 0,
    warmup: Array.isArray(d.warmup) ? d.warmup.filter(Number.isInteger) : [],
    prep: Array.isArray(d.prep) ? d.prep.filter(Number.isInteger) : [],
    entries: entries.map((e) => ({
      ...e,
      sets: e.sets.map((s) => ({ value: num(s.value, 0, 3600), done: !!s.done })),
      added: e.added && typeof e.added === 'object' ? { kind: e.added.kind === 'backpack' ? 'backpack' : 'vest', lb: num(e.added.lb, 0, LB_MAX) ?? 0 } : null,
    })),
    knee: Number.isInteger(d.knee) && d.knee >= 0 && d.knee <= 10 ? d.knee : null,
    note: typeof d.note === 'string' ? d.note.slice(0, 1000) : '',
  };
}

// ---------- history, progress and the knee rule ----------
// Latest saved entry for an exercise at a level (newest session first).
export function lastEntry(data, exId, level, { fullOnly = false } = {}) {
  const list = data.sessions || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (fullOnly && list[i].quick) continue;
    const e = list[i].entries.find((x) => x.ex === exId && x.level === level && !x.swap);
    if (e) return e;
  }
  return null;
}

// Top of the range on every planned set (and at least the planned number of sets).
export function hitTop(entry) {
  if (entry.hi == null || entry.sets.length < entry.target) return false;
  const top = entry.ex === 'lsit' ? P.LSIT.moveUpAt[entry.level] : entry.hi;
  return top != null && entry.sets.every((v) => v >= top);
}

// "Ready to level up": the last time at the current level hit the top on all sets.
// L-sit also counts 3 holds of the target on one day from the Skills page.
// Returns null, { kind: 'level', key, from, to } or { kind: 'more', key, exId, note } at the top of a ladder.
export function readiness(data, exId) {
  const key = ladderKeyOf(exId);
  const level = key ? levelOf(data, key) : 0;
  const last = lastEntry(data, exId, level, { fullOnly: true }); // a 10-minute session doesn't count
  let ready = last ? hitTop(last) : false;
  if (!ready && exId === 'lsit') {
    const top = P.LSIT.moveUpAt[level];
    const holds = (data.holds || []).filter((h) => h.ex === 'lsit' && h.level === level);
    const lastDay = holds.at(-1)?.date;
    ready = top != null && holds.filter((h) => h.date === lastDay && h.value >= top).length >= 3;
  }
  if (!ready) return null;
  const ladder = key ? ladderFor(key) : null;
  if (ladder && level < ladder.steps.length - 1) return { kind: 'level', key, exId, from: ladder.steps[level], to: ladder.steps[level + 1] };
  if (P.VEST_NOTES[exId]) return { kind: 'more', key, exId, note: P.VEST_NOTES[exId] };
  return null;
}

// Every ready hint across the plan's exercises (Train tab).
export function readyHints(data) {
  const seen = new Set();
  const out = [];
  for (const exId of Object.keys(P.EXERCISES)) {
    const r = readiness(data, exId);
    const k = r?.key || exId;
    if (r && !seen.has(k)) { seen.add(k); out.push(r); }
  }
  return out;
}

const latestSession = (data, before) => {
  const list = (data.sessions || []).filter((s) => !before || s.date <= before);
  return list.at(-1) || null;
};

// Knee rule: knee pain above 3 in the last session means the next one suggests the
// knee-friendly swaps. Never blocks anything. A flag older than 7 days (that day and
// the 6 before `today`) has expired (v0.5.1).
export const KNEE_FLAG_DAYS = 7;
export function kneeFlag(data, today) {
  const last = latestSession(data, today);
  if (!last || last.knee == null || last.knee <= P.KNEE_LIMIT) return null;
  if (last.date < addDays(today, -(KNEE_FLAG_DAYS - 1))) return null;
  return { knee: last.knee, date: last.date };
}
// Vest rule: above 3 in the last 7 days, no vest on leg work for a week.
export function vestOffLegs(data, today) {
  const from = addDays(today, -6);
  return (data.sessions || []).some((s) => s.date >= from && s.date <= today && s.knee != null && s.knee > P.KNEE_LIMIT);
}
export function kneeSwapFor(entry) {
  return P.KNEE_SWAPS[entry.movement] || null;
}

// Next workout: the other one from the last full session (A first).
export function nextWorkout(data) {
  const last = (data.sessions || []).at(-1);
  return last?.workout === 'A' ? 'B' : 'A';
}

// Personal bests per exercise and variation, from sessions and Skills-page holds.
// [{ ex, name, unit, perSide, best, bestOn, mostLb, mostLbOn }], in plan order.
export function bests(data) {
  const map = new Map();
  const add = (ex, name, unit, perSide, value, lb, date) => {
    const k = `${ex}|${name}`;
    const b = map.get(k) || { ex, name, unit, perSide, best: 0, bestOn: null, mostLb: 0, mostLbOn: null };
    if (value > b.best) { b.best = value; b.bestOn = date; }
    if (lb > b.mostLb) { b.mostLb = lb; b.mostLbOn = date; }
    map.set(k, b);
  };
  for (const s of data.sessions || []) {
    for (const e of s.entries) add(e.ex, e.name, e.unit, e.perSide, Math.max(...e.sets), e.added?.lb || 0, s.date);
  }
  for (const h of data.holds || []) {
    const ex = P.EXERCISES[h.ex];
    add(h.ex, h.ex === 'lsit' ? P.LSIT.steps[h.level] : ex.name, ex.unit, false, h.value, 0, h.date);
  }
  const order = Object.keys(P.EXERCISES);
  return [...map.values()].sort((a, b) => order.indexOf(a.ex) - order.indexOf(b.ex) || a.name.localeCompare(b.name));
}

// Best logged value for a skills test (sessions and holds).
export function bestFor(data, exId, level = null) {
  let best = 0;
  for (const s of data.sessions || []) for (const e of s.entries) if (e.ex === exId && (level === null || e.level === level)) best = Math.max(best, ...e.sets);
  for (const h of data.holds || []) if (h.ex === exId && (level === null || h.level === level)) best = Math.max(best, h.value);
  return best;
}

export function rangeText(e) {
  const u = e.unit === 'secs' ? ' sec' : e.unit === 'steps' ? ' steps' : '';
  const side = e.perSide ? (e.unit === 'reps' ? ' per side' : ' each side') : '';
  if (e.lo == null) return `${e.target} ${e.target === 1 ? 'set' : 'sets'}`;
  const r = e.lo === e.hi ? `${e.lo}` : `${e.lo}–${e.hi}`;
  return `${e.target} × ${r}${u}${side}`;
}

export const fmtDate = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
