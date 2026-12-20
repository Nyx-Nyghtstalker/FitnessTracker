// Calendar reminders as an .ics file (v1.0.1, D-035). No server, no push: the phone's
// own Calendar app does the alerts. Pure functions, no DOM.
//
// - Repeating events (RRULE), each with an alert at its start time (VALARM).
// - Times are wall-clock times in America/New_York, with the time zone written into
//   the file (VTIMEZONE), so daylight saving is handled by Calendar.
// - Every event has a stable UID, so the same reminder always has the same identity.
//   iPhone Calendar still adds imported events as new ones, so changing times means
//   deleting the old events first (the app says so).
import { addDays, parseDate, isDateString, localDate } from './dates.js';
import { planWeek } from './workouts.js';
import { WAIST_EVERY_DAYS, CHECK } from './body.js';

export const TZID = 'America/New_York';
const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR'];
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']; // Date.getDay() order

// Workout days by ramp stage (v1.0.1): stage 1 = plan weeks 1-4
// (2 a week), stage 2 = week 5 on (3 a week).
export const WORKOUT_DAYS = { 1: ['TU', 'SA'], 2: ['MO', 'WE', 'FR'] };
export const STAGE_2_WEEK = 5;

// The reminders to pick from (times are generic defaults, set in Settings). `days` for weekly ones, `every` (days) for the others.
export const REMINDERS = [
  { id: 'wake', title: 'First meal + shake', time: '08:00', minutes: 15, days: WEEKDAYS, label: 'Mon–Fri' },
  { id: 'workout', title: 'Workout', time: '18:00', minutes: 45, days: 'workout', label: 'Workout days' },
  { id: 'main', title: 'Main meal', time: '19:00', minutes: 30, days: WEEKDAYS, label: 'Mon–Fri' },
  { id: 'packed', title: 'Packed meal', time: '12:30', minutes: 15, days: WEEKDAYS, label: 'Mon–Fri' },
  { id: 'waist', title: 'Waist measurement', time: '08:00', minutes: 10, every: WAIST_EVERY_DAYS, label: 'Every 2 weeks' },
  { id: 'check', title: '4-week check-in', time: '08:00', minutes: 15, every: CHECK.weeks * 7, label: 'Every 4 weeks' },
];

const isTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// Settings > Calendar reminders: { [id]: { on, time } }, remembered between visits.
export function cleanReminderSettings(raw) {
  const out = {};
  for (const r of REMINDERS) {
    const x = raw && typeof raw === 'object' ? raw[r.id] : null;
    out[r.id] = { on: typeof x?.on === 'boolean' ? x.on : true, time: isTime(x?.time) ? x.time : r.time };
  }
  return out;
}

// ---------- dates ----------
const compact = (date) => date.replace(/-/g, '');
const stamp = (date, time) => `${compact(date)}T${time.replace(':', '')}00`;
const dayCode = (date) => DAY_CODES[parseDate(date).getDay()];

// First date on or after `from` that falls on one of `days`.
export function firstOn(from, days) {
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    if (days.includes(dayCode(d))) return d;
  }
  return from;
}

// Next date on or after `from` in a cycle that started on `anchor` and repeats every `every` days.
export function nextInCycle(anchor, every, from) {
  if (anchor >= from) return anchor;
  const gap = Math.round((parseDate(from) - parseDate(anchor)) / 86400000);
  return addDays(anchor, Math.ceil(gap / every) * every);
}

// Plan start from Settings, or today if it isn't set.
const planStartOf = (data, today) => (data.settings?.planStart && isDateString(data.settings.planStart) ? data.settings.planStart : today);

// First day any reminder may fall on (v1.0.3): the plan start, or today once the plan has started.
export const firstDay = (data, today) => { const p = planStartOf(data, today); return p > today ? p : today; };

// When the 2-weekly and 4-weekly series start, following the app's own rules:
// waist 14 days after the last measurement; the check-in every 28 days from 4 weeks
// after the first weigh-in. With nothing logged yet, or a plan that hasn't started
// yet (v1.0.3), both count from the plan start. Never before the plan start.
export function cycleStarts(data, today) {
  const planStart = planStartOf(data, today);
  const from = firstDay(data, today);
  const started = planStart <= today;
  const waists = started ? (data.waists || []).filter((x) => x.date <= today) : [];
  const weighIns = started ? (data.weighIns || []).filter((w) => w.date <= today) : [];
  const waistAnchor = waists.length ? addDays(waists[waists.length - 1].date, WAIST_EVERY_DAYS) : planStart;
  const checkAnchor = addDays(weighIns.length ? weighIns[0].date : planStart, CHECK.weeks * 7);
  return {
    waist: nextInCycle(waistAnchor, WAIST_EVERY_DAYS, from),
    check: nextInCycle(checkAnchor, CHECK.weeks * 7, from),
  };
}

// ---------- events ----------
// One plain event per series: { uid, title, start (date), time, minutes, rrule, note }.
export function planEvents(data, today, choices = cleanReminderSettings(data.settings?.reminders)) {
  const events = [];
  const starts = cycleStarts(data, today);
  const planStart = planStartOf(data, today);
  const from = firstDay(data, today); // never before the plan start (v1.0.3)
  const week = planWeek(planStart, from);
  for (const r of REMINDERS) {
    const c = choices[r.id];
    if (!c?.on) continue;
    const base = { title: r.title, time: c.time, minutes: r.minutes };
    if (r.days === 'workout') {
      // Stage 1 runs until the day before week 5; stage 2 picks up from week 5. Both in one file,
      // so the reminders move to Mon/Wed/Fri on their own (D-035).
      const stage2From = addDays(planStart, (STAGE_2_WEEK - 1) * 7);
      if (week < STAGE_2_WEEK) {
        const until = addDays(stage2From, -1);
        events.push({ ...base, uid: 'workout-stage1', start: firstOn(from, WORKOUT_DAYS[1]), rrule: `FREQ=WEEKLY;BYDAY=${WORKOUT_DAYS[1].join(',')};UNTIL=${compact(until)}T235959Z`, note: `Plan weeks 1–4: ${WORKOUT_DAYS[1].join(', ')}` });
        events.push({ ...base, uid: 'workout-stage2', start: firstOn(stage2From, WORKOUT_DAYS[2]), rrule: `FREQ=WEEKLY;BYDAY=${WORKOUT_DAYS[2].join(',')}`, note: 'Plan week 5 on' });
      } else {
        events.push({ ...base, uid: 'workout-stage2', start: firstOn(from, WORKOUT_DAYS[2]), rrule: `FREQ=WEEKLY;BYDAY=${WORKOUT_DAYS[2].join(',')}`, note: 'Plan week 5 on' });
      }
    } else if (r.days) {
      events.push({ ...base, uid: r.id, start: firstOn(from, r.days), rrule: `FREQ=WEEKLY;BYDAY=${r.days.join(',')}` });
    } else {
      events.push({ ...base, uid: r.id, start: starts[r.id], rrule: `FREQ=DAILY;INTERVAL=${r.every}` });
    }
  }
  return events;
}

// ---------- the file ----------
// Text values: escape \ ; , and newlines (RFC 5545 3.3.11).
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Lines longer than 75 octets are folded: CRLF + one space (RFC 5545 3.1).
export function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'TZNAME:EST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const utcStamp = (now) => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildIcs(events, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FitnessTracker//Reminders 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Fitness',
    `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE,
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@fitness-tracker`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART;TZID=${TZID}:${stamp(e.start, e.time)}`,
      `DURATION:PT${e.minutes}M`,
      `RRULE:${e.rrule}`,
      `SUMMARY:${esc(e.title)}`,
      `DESCRIPTION:${esc(['From the Fitness app.', e.note].filter(Boolean).join(' '))}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(e.title)}`,
      'TRIGGER:PT0S',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export const icsFileName = (now = new Date()) => `fitness-reminders-${localDate(now)}.ics`;
