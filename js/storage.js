// All app data lives in one JSON blob in localStorage on the phone.
// Backup = that blob wrapped with a small header, exported as a .json file.
import { cleanVoice } from './voices.js';
import { localDate, logicalDay, addDays, parseDate, isDateString, DEFAULT_DAY_START_HOUR, isValidStartHour, updatedOf } from './dates.js';
import { cleanCheckins, DEFAULT_WEEKLY_TARGET } from './checkin.js';
import { cleanMeals, cleanShopping, cleanTargets } from './meals.js';
import { cleanWeighIns, cleanWaists, cleanBody } from './body.js';
import { cleanWorkoutSettings, cleanSessions, cleanLevels, cleanHolds, cleanTests, cleanDraft } from './workouts.js';
import { cleanCustomRecipes, cleanRecipeEdits } from './custom-recipes.js';
import { cleanReminderSettings } from './calendar.js';

export { localDate };

export const STORAGE_KEY = 'fitnessTracker.v1';
export const UNDO_KEY = 'fitnessTracker.v1.beforeImport';
// Schema history: 1 = stretch log (v0.1); 2 = adds daily check-ins (v0.2);
// 3 = adds meals, favorites, shopping list and food targets (v0.3);
// 4 = adds weigh-ins, waist measurements and body goals (v0.4). Photos are not
// in here: they live in IndexedDB and have their own backup (js/photos.js).
// 5 = adds the workout log: sessions, levels, skill holds and tests, the session in
// progress, and workout settings (v0.5).
// 6 = adds my own recipes and edits to the built-in ones (v1.0, D-029).
// 7 = merge sync (v1.1, D-039): every entry has a stable id and an updatedAt time
// (stretch sessions gain an id made from when they happened), and `stamps` records when
// each setting, level, skill test and shopping-list count last changed.
export const SCHEMA = 7;
export const APP_ID = 'FitnessTracker';

export function defaultData() {
  return {
    schema: SCHEMA,
    stretchLog: [], // { id, date: 'YYYY-MM-DD', at: ISO time, routineId, seconds, finished, updatedAt }
    checkins: {}, // 'YYYY-MM-DD' -> { workout, steps, protein, water, stretched, energy, knee, note, updatedAt }
    meals: [], // { id, date, at, recipeId|null, name, portion, kcal, protein, carbs, fat } (numbers as eaten)
    favorites: [], // recipe ids
    shopping: { counts: {}, ticked: [], hidePantry: false }, // counts: recipe id -> batches
    weighIns: [], // { id, date, at, weight (lb), note }
    waists: [], // { id, date, at, inches, note }
    settings: { sound: true, speak: false, weeklyTarget: DEFAULT_WEEKLY_TARGET, dayStartHour: DEFAULT_DAY_START_HOUR, targets: cleanTargets(), body: cleanBody(), ...cleanWorkoutSettings(), reminders: cleanReminderSettings(), setupDone: false, voice: null },
    checkSeenOn: null, // last day the 4-week check-in card was seen (v0.4.1)
    sessions: [], // saved workouts, see js/workouts.js cleanSession()
    levels: {}, // ladder key -> level index (missing = the plan's starting level)
    holds: [], // skill holds logged on the Skills page: { id, date, at, ex, level, value }
    skillTests: {}, // skills roadmap test id -> date marked passed
    sessionDraft: null, // the workout in progress (survives closing the app)
    customRecipes: [], // my own recipes, see js/custom-recipes.js (ids start with "my-")
    recipeEdits: {}, // built-in recipe id -> my edited version ("Reset to original" deletes it)
    lastBackupAt: null,
    backupNudgeOffAt: null, // when the "time for a backup" line on Today was last dismissed (v1.1)
    stamps: {}, // 'settings.dayStartHour' etc. -> ISO time it last changed (v1.1, merge sync; js/sync.js)
  };
}

const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
function cleanStamps(raw) {
  const out = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw)) if (isoOrNull(v)) out[k] = v;
  return out;
}

// Stretch sessions had no id before schema 7. The id is made from when it happened,
// so the same session gets the same id on every device (merge sync).
function cleanStretch(e) {
  if (!isLogEntry(e)) return null;
  const at = typeof e.at === 'string' ? e.at : null;
  return {
    id: typeof e.id === 'string' && e.id ? e.id : `st-${at || e.date}-${e.routineId}`,
    date: e.date, at, routineId: e.routineId,
    seconds: Number.isFinite(e.seconds) ? e.seconds : 0,
    finished: !!e.finished,
    updatedAt: updatedOf(e),
  };
}

// Fill in anything missing so older or partial data never crashes the app.
// This is also the migration: older data simply gains the empty newer parts
// (schema 1 -> checkins; schema 2 -> meals, favorites, shopping, targets;
// schema 3 -> weigh-ins, waists, body goals; schema 4 -> the workout log;
// schema 5 -> custom recipes and recipe edits; schema 6 -> ids and updatedAt times on
// every entry, filled in by the clean functions, and empty stamps).
export function normalize(raw) {
  const base = defaultData();
  if (!raw || typeof raw !== 'object') return base;
  const settings = { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) };
  if (!(Number.isInteger(settings.weeklyTarget) && settings.weeklyTarget >= 1 && settings.weeklyTarget <= 7)) {
    settings.weeklyTarget = DEFAULT_WEEKLY_TARGET;
  }
  if (!isValidStartHour(settings.dayStartHour)) settings.dayStartHour = DEFAULT_DAY_START_HOUR;
  settings.targets = cleanTargets(settings.targets);
  settings.body = cleanBody(settings.body);
  Object.assign(settings, cleanWorkoutSettings(settings));
  settings.reminders = cleanReminderSettings(settings.reminders); // calendar reminders (v1.0.1)
  settings.setupDone = settings.setupDone === true; // first-run setup finished (v1.0.2)
  settings.voice = cleanVoice(settings.voice); // spoken voice, a voiceURI or null = best available (v1.0.3)
  return {
    ...base,
    ...raw,
    schema: SCHEMA,
    stretchLog: Array.isArray(raw.stretchLog) ? dedupe(raw.stretchLog.map(cleanStretch).filter(Boolean)) : [],
    checkins: cleanCheckins(raw.checkins),
    meals: cleanMeals(raw.meals),
    favorites: Array.isArray(raw.favorites) ? [...new Set(raw.favorites.filter((f) => typeof f === 'string'))] : [],
    shopping: cleanShopping(raw.shopping),
    weighIns: cleanWeighIns(raw.weighIns),
    waists: cleanWaists(raw.waists),
    checkSeenOn: isDateString(raw.checkSeenOn) ? raw.checkSeenOn : null,
    sessions: cleanSessions(raw.sessions),
    levels: cleanLevels(raw.levels),
    holds: cleanHolds(raw.holds),
    skillTests: cleanTests(raw.skillTests),
    sessionDraft: cleanDraft(raw.sessionDraft),
    customRecipes: cleanCustomRecipes(raw.customRecipes),
    recipeEdits: cleanRecipeEdits(raw.recipeEdits),
    settings,
    lastBackupAt: isoOrNull(raw.lastBackupAt),
    backupNudgeOffAt: isoOrNull(raw.backupNudgeOffAt),
    stamps: cleanStamps(raw.stamps),
  };
}

const dedupe = (list) => {
  const seen = new Set();
  return list.filter((e) => !seen.has(e.id) && seen.add(e.id));
};

function isLogEntry(e) {
  return e && typeof e === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.routineId === 'string';
}

export function load(store) {
  try {
    const text = store.getItem(STORAGE_KEY);
    return text ? normalize(JSON.parse(text)) : defaultData();
  } catch {
    return defaultData();
  }
}

export function save(store, data) {
  store.setItem(STORAGE_KEY, JSON.stringify(data));
}

// Which day it is right now, using the "day starts at" setting.
export function today(data, now = new Date()) {
  return logicalDay(now, data.settings?.dayStartHour ?? DEFAULT_DAY_START_HOUR);
}

export function addStretch(data, { routineId, seconds, finished }, now = new Date()) {
  const entry = cleanStretch({ date: today(data, now), at: now.toISOString(), routineId, seconds, finished });
  return { ...data, stretchLog: [...data.stretchLog, entry] };
}

// Last 7 days, oldest first: [{ date, stretched }]. Missed days are just `false`
// (shown neutral grey); there is no streak to break.
export function lastSevenDays(data, now = new Date()) {
  const days = new Set(data.stretchLog.map((e) => e.date));
  const end = today(data, now);
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(end, -i);
    out.push({ date, stretched: days.has(date), weekday: parseDate(date).toLocaleDateString(undefined, { weekday: 'narrow' }) });
  }
  return out;
}

export function makeBackup(data, now = new Date()) {
  return { app: APP_ID, schema: SCHEMA, exportedAt: now.toISOString(), data };
}

export function backupFileName(now = new Date()) {
  return `fitness-backup-${localDate(now)}.json`;
}

// Throws an Error with a plain-language message if the file isn't a backup.
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a backup (it couldn't be read as JSON).");
  }
  if (parsed && parsed.app === APP_ID && parsed.kind === 'photos') {
    throw new Error("That's the photo backup. Restore it from Body > Progress photos.");
  }
  if (!parsed || parsed.app !== APP_ID || typeof parsed.data !== 'object' || parsed.data === null) {
    throw new Error("That file isn't a Fitness Tracker backup.");
  }
  if (typeof parsed.schema !== 'number' || parsed.schema > SCHEMA) {
    throw new Error('That backup is from a newer version of the app. Update the app first, then import it.');
  }
  return { exportedAt: parsed.exportedAt || null, data: normalize(parsed.data) };
}

// Replace current data with the backup, keeping the old data under UNDO_KEY.
export function importBackup(store, text) {
  const { exportedAt, data } = parseBackup(text);
  const current = store.getItem(STORAGE_KEY);
  if (current) store.setItem(UNDO_KEY, current);
  save(store, data);
  return { exportedAt, data };
}

// Merge (v1.1): save the already-merged data (js/sync.js mergeData), keeping the old
// data under UNDO_KEY, so "Undo" works the same as after a restore.
// If the save fails (phone out of space), the undo copy is put back as it was and the error rethrown.
export function applyMerged(store, merged) {
  const current = store.getItem(STORAGE_KEY);
  const oldUndo = store.getItem(UNDO_KEY);
  if (current) store.setItem(UNDO_KEY, current);
  else store.removeItem(UNDO_KEY); // never leave an older restore's copy for Undo to bring back
  try {
    save(store, merged);
  } catch (err) {
    if (oldUndo === null) store.removeItem(UNDO_KEY); else store.setItem(UNDO_KEY, oldUndo);
    throw err;
  }
  return merged;
}

// ---------- backup nudge on Today (v1.1) ----------
export const BACKUP_NUDGE_DAYS = 7;
const DAY_MS = 86400000;

// The day of the oldest thing logged, or null with nothing logged yet.
function firstLoggedDay(data) {
  const dates = [
    ...Object.keys(data.checkins || {}),
    ...['meals', 'weighIns', 'waists', 'sessions', 'holds', 'stretchLog'].flatMap((k) => (data[k] || []).map((e) => e.date)),
  ].filter(isDateString).sort();
  return dates[0] || null;
}

// null (nothing to show) or { days, never }. Shown when the last backup is 7 or more days
// old, or there has never been one and the oldest entry is 7 or more days old. Dismissing
// it hides it for another 7 days.
export function backupNudge(data, now = new Date()) {
  const off = data.backupNudgeOffAt ? Date.parse(data.backupNudgeOffAt) : NaN;
  if (now - off < BACKUP_NUDGE_DAYS * DAY_MS) return null;
  const last = data.lastBackupAt ? Date.parse(data.lastBackupAt) : NaN;
  if (Number.isFinite(last)) {
    const days = Math.floor((now - last) / DAY_MS);
    return days >= BACKUP_NUDGE_DAYS ? { days, never: false } : null;
  }
  const first = firstLoggedDay(data);
  if (!first) return null;
  const days = Math.floor((now - parseDate(first)) / DAY_MS);
  return days >= BACKUP_NUDGE_DAYS ? { days, never: true } : null;
}

export function backupNudgeText(n) {
  if (n.never) return 'You haven\u2019t saved a backup yet. Tap to save one.';
  const weeks = Math.floor(n.days / 7);
  return `It\u2019s been ${weeks <= 1 ? 'a week' : `${weeks} weeks`} since your last backup. Tap to save one.`;
}

export function undoImport(store) {
  const previous = store.getItem(UNDO_KEY);
  if (!previous) return null;
  store.setItem(STORAGE_KEY, previous);
  store.removeItem(UNDO_KEY);
  return load(store);
}
