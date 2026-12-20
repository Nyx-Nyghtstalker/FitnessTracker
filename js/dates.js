// Calendar-date helpers. Dates are 'YYYY-MM-DD' strings in the phone's local
// time zone, so an evening entry lands on the right day.

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const isDateString = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// When an entry last changed (v1.1, merge sync: the newer copy wins). Older data has no
// updatedAt, so it falls back to when the entry was made, then to the start of its day.
export function updatedOf(e, ...fallbacks) {
  for (const v of [e?.updatedAt, ...fallbacks, e?.at]) if (typeof v === 'string' && v) return v;
  return isDateString(e?.date) ? `${e.date}T00:00:00.000Z` : '1970-01-01T00:00:00.000Z';
}

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  return localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

// Monday of the week containing `s` (weeks run Monday to Sunday).
export function weekStart(s) {
  const day = parseDate(s).getDay(); // 0 = Sunday
  return addDays(s, -((day + 6) % 7));
}

// "A day" can start at any hour (Settings > Check-in), for people who work late or
// overnight; the default is midnight. The day is named after the calendar date it
// started on: with a 12:00 start, 2 AM on the 20th still belongs to the 19th.
export const DEFAULT_DAY_START_HOUR = 0;

export function logicalDay(now = new Date(), startHour = DEFAULT_DAY_START_HOUR) {
  // Built from parts (not by subtracting milliseconds) so clock changes don't shift it.
  return localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - startHour, now.getMinutes()));
}

export function isValidStartHour(h) {
  return Number.isInteger(h) && h >= 0 && h <= 23;
}

export function hourLabel(h) {
  if (h === 0) return '12:00 AM (midnight)';
  if (h === 12) return '12:00 PM (noon)';
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
}
