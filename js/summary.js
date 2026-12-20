// Monthly summary for the Body tab (Phase 6, D-031): the last full calendar month
// in plain numbers. No streaks, no pass/fail, nothing red. Pure functions, no DOM.
import { addDays, parseDate, localDate } from './dates.js';
import { getCheckin, COUNTS_AS_WORKOUT, FIELDS, stretchedOn } from './checkin.js';
import { dayTotals } from './meals.js';
import { avg7 } from './body.js';

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

// The calendar month before the one `today` is in: { from, to, label }.
export function lastFullMonth(today) {
  const d = parseDate(today);
  const first = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const last = new Date(d.getFullYear(), d.getMonth(), 0);
  return { from: localDate(first), to: localDate(last), days: last.getDate(), label: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
}

// The check-in fields that count toward "how complete" (the note is extra, not expected).
const COUNTED = FIELDS.filter((f) => f !== 'note');

// Share of a day's check-in fields that were filled in, 0..1. Stretched counts when the timer filled it.
export function completeness(data, date) {
  const c = getCheckin(data, date);
  const filled = COUNTED.filter((f) => (f === 'stretched' ? stretchedOn(data, date).value !== null : c[f] != null)).length;
  return filled / COUNTED.length;
}

export function monthSummary(data, today) {
  const m = lastFullMonth(today);
  const days = [];
  for (let d = m.from; d <= m.to; d = addDays(d, 1)) days.push(d);

  // Workouts: A, B and the 10-minute session count, as in the week view; walks are shown apart.
  const cs = days.map((d) => getCheckin(data, d));
  const workouts = cs.filter((c) => COUNTS_AS_WORKOUT.has(c.workout)).length;
  const walks = cs.filter((c) => c.workout === 'walk').length;

  // Check-ins: how many days had one, and on those days how much was filled in.
  const checkinDays = days.filter((d) => data.checkins?.[d]);
  const avgComplete = checkinDays.length
    ? Math.round((checkinDays.reduce((s, d) => s + completeness(data, d), 0) / checkinDays.length) * 100)
    : null;

  // Food: average of the days with something logged (unlogged days are unknown, not zero).
  const food = days.map((d) => dayTotals(data, d)).filter((t) => t.count);
  const avgKcal = food.length ? Math.round(food.reduce((s, t) => s + t.kcal, 0) / food.length) : null;
  const avgProtein = food.length ? Math.round(food.reduce((s, t) => s + t.protein, 0) / food.length) : null;

  // Weight: the 7-day average going into the month vs at its end. If there's no average
  // just before the month, start from the first weigh-in in it.
  const ws = (data.weighIns || []).filter((w) => w.date <= m.to);
  const inMonth = ws.filter((w) => w.date >= m.from);
  let weight = null;
  if (inMonth.length) {
    const end = avg7(ws, m.to) ?? avg7(ws, inMonth[inMonth.length - 1].date);
    const before = avg7(ws, addDays(m.from, -1));
    const start = before ?? avg7(ws.filter((w) => w.date >= m.from), inMonth[0].date);
    weight = { start, end, change: round1(end - start), count: inMonth.length, fromBefore: before !== null };
  }

  // Waist: the last measurement before the month (or the first in it) to the last in it.
  const xs = (data.waists || []).filter((x) => x.date <= m.to);
  const xin = xs.filter((x) => x.date >= m.from);
  let waist = null;
  if (xin.length) {
    const prior = [...xs].reverse().find((x) => x.date < m.from) || null;
    const from = prior || xin[0];
    const to = xin[xin.length - 1];
    waist = { start: from.inches, end: to.inches, change: from === to ? null : round2(to.inches - from.inches), count: xin.length };
  }

  const hasAny = workouts + walks > 0 || checkinDays.length > 0 || food.length > 0 || !!weight || !!waist;
  return {
    ...m, hasAny,
    workouts, walks,
    checkinDays: checkinDays.length, avgComplete,
    foodDays: food.length, avgKcal, avgProtein,
    weight, waist,
  };
}
