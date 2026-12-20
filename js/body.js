// Weight and waist: entries, the 7-day average trend, and the 4-week check-in.
// Pure functions, no DOM. Weight in lb, waist in inches.
import { addDays, isDateString, updatedOf } from './dates.js';

// Blank (null) until set once in Settings > Body goals: no personal numbers in the code (v1.0.2).
export const DEFAULT_BODY = {
  weightGoalMin: null, weightGoalMax: null, weightStart: null,
  waistGoalMin: null, waistGoalMax: null, waistStart: null,
};
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const hasRange = (lo, hi) => isNum(lo) && isNum(hi);
export const WAIST_EVERY_DAYS = 14;

// The plan's 4-week rule (docs/FITNESS-PLAN.md, "Check-in every 4 weeks").
// "Hasn't moved" = the 7-day average is down by less than 1 lb over 4 weeks
// (or up) and the waist is down by less than 1/4 in (or there's no waist to compare).
export const CHECK = {
  weeks: 4,
  flatWeightLb: 1,
  flatWaistIn: 0.25,
  fastLbPerWeek: 1.5,
  kcalStepLow: 150,
  kcalStepHigh: 200,
};

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const inRange = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const cleanNote = (n) => (typeof n === 'string' ? n.trim().slice(0, 200) : '');

// ---------- goals (Settings > Body goals) ----------
const BODY_LIMITS = {
  weightGoalMin: [60, 600], weightGoalMax: [60, 600], weightStart: [60, 600],
  waistGoalMin: [15, 80], waistGoalMax: [15, 80], waistStart: [15, 80],
};
// `base` is what an out-of-range value falls back to (the current goals in Settings).
export function cleanBody(raw, base = DEFAULT_BODY) {
  const b = { ...DEFAULT_BODY, ...base };
  if (raw && typeof raw === 'object') {
    for (const [k, [lo, hi]] of Object.entries(BODY_LIMITS)) if (inRange(raw[k], lo, hi)) b[k] = round1(raw[k]);
  }
  for (const [k, [lo, hi]] of Object.entries(BODY_LIMITS)) if (!inRange(b[k], lo, hi)) b[k] = null;
  if (hasRange(b.weightGoalMin, b.weightGoalMax) && b.weightGoalMin > b.weightGoalMax) [b.weightGoalMin, b.weightGoalMax] = [b.weightGoalMax, b.weightGoalMin];
  if (hasRange(b.waistGoalMin, b.waistGoalMax) && b.waistGoalMin > b.waistGoalMax) [b.waistGoalMin, b.waistGoalMax] = [b.waistGoalMax, b.waistGoalMin];
  return b;
}

// ---------- entries ----------
// Weigh-in: { id, date, at, weight, note }. Waist: { id, date, at, inches, note }.
// Any number a day; `date` follows the "day starts at" rule like everything else.
export function cleanWeighIn(e) {
  if (!e || typeof e !== 'object' || !isDateString(e.date) || !inRange(e.weight, 50, 700)) return null;
  return { id: typeof e.id === 'string' && e.id ? e.id : newId('w'), date: e.date, at: typeof e.at === 'string' ? e.at : null, weight: round1(e.weight), note: cleanNote(e.note), updatedAt: updatedOf(e) };
}
export function cleanWaist(e) {
  if (!e || typeof e !== 'object' || !isDateString(e.date) || !inRange(e.inches, 10, 90)) return null;
  return { id: typeof e.id === 'string' && e.id ? e.id : newId('x'), date: e.date, at: typeof e.at === 'string' ? e.at : null, inches: round2(e.inches), note: cleanNote(e.note), updatedAt: updatedOf(e) };
}
const byDate = (a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || ''));
export const cleanWeighIns = (raw) => (Array.isArray(raw) ? raw.map(cleanWeighIn).filter(Boolean).sort(byDate) : []);
export const cleanWaists = (raw) => (Array.isArray(raw) ? raw.map(cleanWaist).filter(Boolean).sort(byDate) : []);

let counter = 0;
function newId(prefix, now = new Date()) {
  return `${prefix}${now.getTime().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

// Text box parsing: returns a number, null for empty, or undefined for "not a number".
export function parseWeight(text) {
  const s = String(text ?? '').trim().replace(',', '.').replace(/\s*(lb|lbs)\.?$/i, '');
  if (!s) return null;
  const n = Number(s);
  return /^\d+(\.\d+)?$/.test(s) && n >= 50 && n <= 700 ? round1(n) : undefined;
}

const FRACTION = { '¼': 0.25, '½': 0.5, '¾': 0.75, '1/4': 0.25, '1/2': 0.5, '3/4': 0.75, '1/8': 0.125, '3/8': 0.375, '5/8': 0.625, '7/8': 0.875 };
export function parseInches(text) {
  let s = String(text ?? '').trim().replace(',', '.').replace(/\s*(in|inches|")\.?$/i, '');
  if (!s) return null;
  let extra = 0;
  const m = s.match(/^(\d+)\s*(¼|½|¾|[1357]\/[248])$/);
  if (m && FRACTION[m[2]] !== undefined) { s = m[1]; extra = FRACTION[m[2]]; }
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s) + extra;
  return n >= 10 && n <= 90 ? round2(n) : undefined;
}

export function addWeighIn(data, { weight, date, note }, now = new Date()) {
  if (!inRange(weight, 50, 700)) return { error: 'Weight should be a number of pounds, e.g. 192.4' };
  if (!isDateString(date)) return { error: 'Pick a date.' };
  const entry = cleanWeighIn({ id: newId('w', now), date, at: now.toISOString(), weight, note });
  return { data: { ...data, weighIns: cleanWeighIns([...(data.weighIns || []), entry]) }, entry };
}

export function addWaist(data, { inches, date, note }, now = new Date()) {
  if (!inRange(inches, 10, 90)) return { error: 'Waist should be a number of inches, e.g. 35.5' };
  if (!isDateString(date)) return { error: 'Pick a date.' };
  const entry = cleanWaist({ id: newId('x', now), date, at: now.toISOString(), inches, note });
  return { data: { ...data, waists: cleanWaists([...(data.waists || []), entry]) }, entry };
}

// kind: 'weighIns' | 'waists'
export function removeEntry(data, kind, id) {
  const list = data[kind] || [];
  return { data: { ...data, [kind]: list.filter((e) => e.id !== id) }, removed: list.find((e) => e.id === id) || null };
}
export function restoreEntry(data, kind, entry) {
  if (!entry || (data[kind] || []).some((e) => e.id === entry.id)) return data;
  const clean = kind === 'weighIns' ? cleanWeighIns : cleanWaists;
  return { ...data, [kind]: clean([...(data[kind] || []), entry]) };
}

// ---------- the 7-day average ----------
// Average of every weigh-in in the 7 days ending on `date` (that day and the 6 before).
// Null when there are none in that window (the line shows a gap there).
export function avg7(weighIns, date) {
  const from = addDays(date, -6);
  const ws = weighIns.filter((w) => w.date >= from && w.date <= date);
  return ws.length ? round1(ws.reduce((s, w) => s + w.weight, 0) / ws.length) : null;
}

// One point per day from `from` to `to`: { date, avg }.
export function trendSeries(weighIns, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, avg: avg7(weighIns, d) });
  return out;
}

// Headline for the Weight panel.
export function weightSummary(data, today) {
  const ws = (data.weighIns || []).filter((w) => w.date <= today);
  if (!ws.length) return { count: 0, avg: null, asOf: null, change: null, thisWeek: 0, latest: null };
  const last = ws[ws.length - 1];
  // If nothing in the last 7 days, show the average as of the last weigh-in.
  const asOf = avg7(ws, today) !== null ? today : last.date;
  const avg = avg7(ws, asOf);
  const weekAgo = avg7(ws, addDays(asOf, -7));
  return {
    count: ws.length, avg, asOf,
    change: weekAgo === null ? null : round1(avg - weekAgo),
    thisWeek: ws.filter((w) => w.date > addDays(today, -7)).length,
    latest: last,
  };
}

export function waistSummary(data, today) {
  const xs = (data.waists || []).filter((w) => w.date <= today);
  if (!xs.length) return { count: 0, latest: null, previous: null, change: null, nextOn: null };
  const latest = xs[xs.length - 1];
  const previous = [...xs].reverse().find((x) => x.date < latest.date) || null;
  return {
    count: xs.length, latest, previous,
    change: previous ? round2(latest.inches - previous.inches) : null,
    nextOn: addDays(latest.date, WAIST_EVERY_DAYS),
  };
}

// ---------- 4-week check-in ----------
// Compares the 7-day average now with 4 weeks ago, and the waist now with 4 weeks ago.
// Returns { state, ... } where state is:
//   'waiting' - fewer than 4 weeks of weigh-ins (readyOn says when)
//   'gap'     - no weigh-ins in this week or in the week 4 weeks ago
//   'flat'    - weight and waist haven't moved: suggest trimming 150-200 kcal
//   'fast'    - losing more than 1.5 lb a week: suggest adding 150-200 back
//   'waist'   - weight flat but waist down: keep going, no change
//   'onTrack' - moving in the plan's range: no change
export function monthlyCheck(data, today, targets) {
  const ws = (data.weighIns || []).filter((w) => w.date <= today);
  const days = CHECK.weeks * 7;
  const then = addDays(today, -days);
  if (!ws.length || ws[0].date > then) {
    return { state: 'waiting', readyOn: ws.length ? addDays(ws[0].date, days) : null };
  }
  const nowAvg = avg7(ws, today);
  const thenAvg = avg7(ws, then);
  if (nowAvg === null || thenAvg === null) return { state: 'gap', missing: nowAvg === null ? 'now' : 'then' };

  const weightChange = round1(nowAvg - thenAvg);
  const perWeek = round1(weightChange / CHECK.weeks);
  const xs = (data.waists || []).filter((w) => w.date <= today);
  const recentWaist = [...xs].reverse().find((x) => x.date > addDays(today, -WAIST_EVERY_DAYS - 1)) || null;
  // The older waist must be 3 to 5 weeks before the recent one (closest to 4 weeks), or there's no comparison.
  let olderWaist = null;
  if (recentWaist) {
    const target = addDays(recentWaist.date, -days);
    const lo = addDays(recentWaist.date, -days - 7), hi = addDays(recentWaist.date, -days + 7);
    const gap = (x) => Math.abs(Date.parse(x.date) - Date.parse(target));
    olderWaist = xs.filter((x) => x.date >= lo && x.date <= hi).sort((a, b) => gap(a) - gap(b))[0] || null;
  }
  const waistChange = recentWaist && olderWaist ? round2(recentWaist.inches - olderWaist.inches) : null;

  const base = { nowAvg, thenAvg, weightChange, perWeek, waistChange, waistFrom: olderWaist, waistTo: recentWaist };
  // No calorie target set yet: the state still comes back, just without numbers to suggest.
  const t = targets && hasRange(targets.kcalMin, targets.kcalMax) ? targets : null;
  const weightFlat = weightChange > -CHECK.flatWeightLb;
  const waistFlat = waistChange === null || waistChange > -CHECK.flatWaistIn;
  if (-perWeek > CHECK.fastLbPerWeek) {
    return { ...base, state: 'fast', suggest: t && { from: t, to: { kcalMin: t.kcalMin + CHECK.kcalStepLow, kcalMax: t.kcalMax + CHECK.kcalStepHigh } } };
  }
  if (weightFlat && waistFlat) {
    return { ...base, state: 'flat', suggest: t && { from: t, to: { kcalMin: Math.max(0, t.kcalMin - CHECK.kcalStepHigh), kcalMax: Math.max(0, t.kcalMax - CHECK.kcalStepLow) } } };
  }
  if (weightFlat) return { ...base, state: 'waist' };
  return { ...base, state: 'onTrack' };
}

// Is a 4-week check-in waiting to be looked at? (Today shows a small line; v0.4.1.)
// Check-ins fall every 28 days from the first one (4 weeks after the first weigh-in).
// Due = a comparison is possible today and the card hasn't been seen since this
// cycle began. Opening the Body tab marks it seen (markCheckSeen).
export function checkDue(data, today) {
  const ws = (data.weighIns || []).filter((w) => w.date <= today);
  if (!ws.length) return null;
  const c = monthlyCheck(data, today, data.settings?.targets);
  if (c.state === 'waiting' || c.state === 'gap') return null;
  const days = CHECK.weeks * 7;
  const first = addDays(ws[0].date, days);
  const since = Math.round((Date.UTC(...ymd(today)) - Date.UTC(...ymd(first))) / 86400000);
  const cycleStart = addDays(first, Math.floor(since / days) * days);
  if (isDateString(data.checkSeenOn) && data.checkSeenOn >= cycleStart) return null;
  return { cycleStart, state: c.state };
}
const ymd = (s) => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };

export const markCheckSeen = (data, today) => ({ ...data, checkSeenOn: today });

// Signed number for display: "+0.6", "−1.2", "0". A gain is shown like any other number.
export function signed(n, digits = 1) {
  const r = Number(n.toFixed(digits));
  if (r === 0) return '0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toLocaleString(undefined, { maximumFractionDigits: digits })}`;
}
