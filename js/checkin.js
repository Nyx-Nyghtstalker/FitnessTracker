// Daily check-in: data rules and the week summary. No DOM.
import { addDays, isDateString, parseDate, weekStart, updatedOf } from './dates.js';

export const WORKOUTS = [
  { id: 'A', label: 'A', short: 'A' },
  { id: 'B', label: 'B', short: 'B' },
  { id: '10min', label: '10-min', short: '10' },
  { id: 'walk', label: 'Walk', short: 'W' },
  { id: 'rest', label: 'Rest', short: 'R' },
  { id: 'off', label: 'Off', short: 'Off' },
];
// Decided 2026-12-19: A, B and the 10-minute bad-day session count toward
// the weekly target. Walks are shown separately. Rest and off never count.
export const COUNTS_AS_WORKOUT = new Set(['A', 'B', '10min']);
export const PROTEIN = [
  { id: 'hit', label: 'Hit' },
  { id: 'close', label: 'Close' },
  { id: 'missed', label: 'Missed' },
];
export const DEFAULT_WEEKLY_TARGET = 3;

export const FIELDS = ['workout', 'steps', 'protein', 'water', 'stretched', 'energy', 'knee', 'note'];

export function emptyCheckin() {
  return { workout: null, steps: null, protein: null, water: null, stretched: null, energy: null, knee: null, note: '' };
}

const intIn = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

// Keep only valid values; anything odd becomes "not filled in".
export function cleanCheckin(raw) {
  const c = emptyCheckin();
  if (!raw || typeof raw !== 'object') return c;
  if (WORKOUTS.some((w) => w.id === raw.workout)) c.workout = raw.workout;
  c.steps = intIn(raw.steps, 0, 200000);
  if (PROTEIN.some((p) => p.id === raw.protein)) c.protein = raw.protein;
  if (typeof raw.water === 'number' && raw.water >= 0 && raw.water <= 20) c.water = Math.round(raw.water * 100) / 100;
  if (typeof raw.stretched === 'boolean') c.stretched = raw.stretched;
  c.energy = intIn(raw.energy, 1, 5);
  c.knee = intIn(raw.knee, 0, 10);
  if (typeof raw.note === 'string') c.note = raw.note.slice(0, 2000);
  if (typeof raw.updatedAt === 'string') c.updatedAt = raw.updatedAt;
  // When each field was last changed (v1.1.1): a merge picks each field from the
  // device that changed it last. Fields with no stamp fall back to updatedAt.
  if (raw.fieldAt && typeof raw.fieldAt === 'object') {
    const at = {};
    for (const f of FIELDS) if (typeof raw.fieldAt[f] === 'string' && raw.fieldAt[f]) at[f] = raw.fieldAt[f];
    if (Object.keys(at).length) c.fieldAt = at;
  }
  return c;
}

// The time a field of a check-in last changed: its own stamp, else the day's updatedAt.
export const fieldTime = (c, f) => c?.fieldAt?.[f] || c?.updatedAt || '';
export const isBlank = (f, v) => (f === 'note' ? !String(v ?? '').trim() : v == null);

export function isEmpty(c) {
  return FIELDS.every((f) => (f === 'note' ? !c.note.trim() : c[f] == null));
}

export function cleanCheckins(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [date, entry] of Object.entries(raw)) {
    if (!isDateString(date)) continue;
    const c = cleanCheckin(entry);
    if (!isEmpty(c)) out[date] = { ...c, updatedAt: updatedOf({ ...c, date }) }; // v1.1: every day has a timestamp (merge sync)
  }
  return out;
}

// ---------- one-tap check-in (v1.1) ----------
// The fields that tend to repeat day to day. Workout, stretched and the note are left
// alone: they differ most days, and workout and stretched fill in by themselves.
export const PREFILL_FIELDS = ['steps', 'protein', 'water', 'energy', 'knee'];

// The most recent check-in before `date` that has any of the prefill fields.
export function lastCheckinBefore(data, date) {
  const days = Object.keys(data.checkins || {}).filter((d) => d < date).sort().reverse();
  for (const d of days) {
    const c = getCheckin(data, d);
    if (PREFILL_FIELDS.some((f) => c[f] != null)) return { date: d, checkin: c };
  }
  return null;
}

// Copy the last check-in's values into the empty fields of `date`. Never overwrites
// what is already filled in. Returns { data, from, fields } (fields: what was filled).
export function prefillFromLast(data, date, now = new Date()) {
  const last = lastCheckinBefore(data, date);
  if (!last) return { data, from: null, fields: [] };
  const cur = getCheckin(data, date);
  const fields = PREFILL_FIELDS.filter((f) => cur[f] == null && last.checkin[f] != null);
  let next = data;
  for (const f of fields) next = setField(next, date, f, last.checkin[f], now);
  return { data: next, from: last.date, fields };
}

// Put the day's check-in back as it was before a prefill (for Undo).
export function restoreCheckin(data, date, before, now = new Date()) {
  const checkins = { ...(data.checkins || {}) };
  if (!before) delete checkins[date];
  else checkins[date] = { ...before, updatedAt: now.toISOString() };
  return { ...data, checkins };
}

export function getCheckin(data, date) {
  return cleanCheckin(data.checkins?.[date]);
}

// Set one field (null clears it). Returns new data; drops the day if it ends up empty.
export function setField(data, date, field, value, now = new Date()) {
  if (!FIELDS.includes(field)) throw new Error(`Unknown field ${field}`);
  const before = getCheckin(data, date);
  const next = cleanCheckin({ ...before, [field]: value });
  const checkins = { ...(data.checkins || {}) };
  if (isEmpty(next)) { delete checkins[date]; return { ...data, checkins }; }
  const iso = now.toISOString();
  // Stamp this field now; fields from before v1.1.1 keep the day's old time, so they
  // don't look newly changed just because another field was.
  const fieldAt = { ...(before.fieldAt || {}) };
  for (const f of FIELDS) if (!fieldAt[f] && !isBlank(f, before[f]) && before.updatedAt) fieldAt[f] = before.updatedAt;
  fieldAt[field] = iso;
  checkins[date] = { ...next, fieldAt, updatedAt: iso };
  return { ...data, checkins };
}

// Stretched: what was set, otherwise "yes" if the stretch timer logged a session that day.
export function stretchedOn(data, date) {
  const set = getCheckin(data, date).stretched;
  if (set !== null) return { value: set, auto: false };
  const logged = (data.stretchLog || []).some((e) => e.date === date);
  return { value: logged ? true : null, auto: logged };
}

// Text box parsers: accept "2,5" as well as "2.5", and "8,000" / "8 000" steps.
export function parseWater(text) {
  const t = String(text).trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 20 ? Math.round(n * 100) / 100 : undefined;
}

export function parseSteps(text) {
  const t = String(text).trim().replace(/[\s,.']/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 200000 ? n : undefined;
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// Summary of the Monday-to-Sunday week containing `date`.
// Partial credit everywhere: counts "so far", never a pass/fail.
export function weekSummary(data, date, today, target = DEFAULT_WEEKLY_TARGET) {
  const start = weekStart(date);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const c = getCheckin(data, d);
    days.push({
      date: d,
      weekday: parseDate(d).toLocaleDateString(undefined, { weekday: 'narrow' }),
      dayOfMonth: parseDate(d).getDate(),
      future: d > today,
      isToday: d === today,
      hasCheckin: !!data.checkins?.[d],
      checkin: c,
      stretched: stretchedOn(data, d).value === true,
    });
  }
  const sofar = days.filter((d) => !d.future);
  const cs = sofar.map((d) => d.checkin);
  const pick = (f) => cs.map((c) => c[f]).filter((v) => v != null);
  const workouts = cs.filter((c) => COUNTS_AS_WORKOUT.has(c.workout)).length;
  return {
    start,
    end: addDays(start, 6),
    days,
    daysSoFar: sofar.length,
    target,
    workouts,
    workoutProgress: Math.min(1, workouts / target),
    walks: cs.filter((c) => c.workout === 'walk').length,
    protein: {
      hit: cs.filter((c) => c.protein === 'hit').length,
      close: cs.filter((c) => c.protein === 'close').length,
      logged: pick('protein').length,
    },
    stretchedDays: sofar.filter((d) => d.stretched).length,
    avgWater: avg(pick('water')),
    avgSteps: avg(pick('steps')),
    avgEnergy: avg(pick('energy')),
    avgKnee: avg(pick('knee')),
    checkinDays: sofar.filter((d) => d.hasCheckin).length,
  };
}
