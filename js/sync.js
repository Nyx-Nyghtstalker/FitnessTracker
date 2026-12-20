// Merge sync between devices (v1.1, D-039; sections and field-by-field check-ins v1.1.1).
// Pure functions, no DOM.
//
// "Merge backup" combines a backup file with the data already here instead of
// replacing it, for the sections ticked on the selection screen only:
// - entries only in the file are added;
// - for an entry on both sides (same id), the newer copy wins, by its updatedAt time;
// - check-ins merge field by field: each field keeps the value from the device that
//   changed it last, a field filled on one side and empty on the other is kept, and a
//   merge never empties a field;
// - nothing is ever deleted (something deleted on one device comes back from the
//   other's backup);
// - unticked sections are left exactly as they are.
// Settings, levels, skill tests and shopping-list counts have no entries of their
// own, so stampChanges() records when each one last changed (data.stamps), and the
// newer one wins there too. Device-only settings never merge.
import { normalize, defaultData, SCHEMA } from './storage.js';
import { FIELDS as CHECKIN_FIELDS, fieldTime, isBlank } from './checkin.js';

// Lists of entries with an id, and recipe edits keyed by recipe id.
export const LISTS = ['meals', 'weighIns', 'waists', 'sessions', 'holds', 'stretchLog', 'customRecipes'];
export const KEYED = ['checkins', 'recipeEdits'];
// Maps whose keys are stamped one by one in data.stamps as '<name>.<key>'.
const STAMPED = [
  { name: 'settings', get: (d) => d.settings, set: (d, v) => { d.settings = v; } },
  { name: 'levels', get: (d) => d.levels, set: (d, v) => { d.levels = v; } },
  { name: 'skillTests', get: (d) => d.skillTests, set: (d, v) => { d.skillTests = v; } },
  { name: 'shopping.counts', get: (d) => d.shopping?.counts, set: (d, v) => { d.shopping = { ...d.shopping, counts: v }; } },
];
// Settings tied to one device, never merged (v1.1.1): the chosen voice (a voice this
// device has), and the timer's beeps and spoken names (this device's speaker).
export const DEVICE_ONLY_SETTINGS = new Set(['voice', 'sound', 'speak']);

// The selection screen's sections, in order. `parts` are the data each one covers.
// Every section starts ticked except Settings. Photos come from a photo backup file.
export const SECTIONS = [
  { id: 'checkins', label: 'Check-ins', parts: ['checkins'] },
  { id: 'meals', label: 'Meals log', parts: ['meals'] },
  { id: 'recipes', label: 'Custom and edited recipes', parts: ['customRecipes', 'recipeEdits'] },
  { id: 'favorites', label: 'Favorites', parts: ['favorites'] },
  { id: 'shopping', label: 'Shopping list', parts: ['shopping'] },
  { id: 'weighIns', label: 'Weigh-ins', parts: ['weighIns'] },
  { id: 'waists', label: 'Waist', parts: ['waists'] },
  { id: 'photos', label: 'Photos', parts: [], photos: true },
  { id: 'workouts', label: 'Workouts and stretches', parts: ['sessions', 'levels', 'stretchLog'] },
  { id: 'skills', label: 'Skills', parts: ['holds', 'skillTests'] },
  { id: 'settings', label: 'Settings', parts: ['settings'], startOff: true },
];
export const DEFAULT_SECTIONS = SECTIONS.filter((s) => !s.startOff).map((s) => s.id);
const ALL_SECTIONS = SECTIONS.map((s) => s.id);

export const LABELS = {
  checkins: ['check-in', 'check-ins'],
  meals: ['meal', 'meals'],
  weighIns: ['weigh-in', 'weigh-ins'],
  waists: ['waist measurement', 'waist measurements'],
  sessions: ['workout', 'workouts'],
  holds: ['skill hold', 'skill holds'],
  stretchLog: ['stretch session', 'stretch sessions'],
  customRecipes: ['recipe of mine', 'recipes of mine'],
  recipeEdits: ['recipe edit', 'recipe edits'],
  favorites: ['favorite', 'favorites'],
  settings: ['setting', 'settings'],
  levels: ['exercise level', 'exercise levels'],
  skillTests: ['skill test', 'skill tests'],
  shopping: ['shopping-list item', 'shopping-list items'],
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutTime = (e) => { if (!e || typeof e !== 'object') return e; const { updatedAt, ...rest } = e; return rest; };
const sameContent = (a, b) => same(withoutTime(a), withoutTime(b));
const newer = (a, b) => String(a || '') > String(b || '');
// Does the incoming copy win? The newer updatedAt; on a tie (e.g. two legacy copies),
// the larger content string, so every device picks the same winner whichever way it merges.
const wins = (theirs, mine) => newer(theirs.updatedAt, mine.updatedAt)
  || (String(theirs.updatedAt || '') === String(mine.updatedAt || '') && JSON.stringify(withoutTime(theirs)) > JSON.stringify(withoutTime(mine)));
const maxIso = (a, b) => (newer(b, a) ? b : a) || null;

// ---------- stamping (called on every save, js/app.js persist()) ----------
// `prev` is the data as last saved, `next` what is about to be saved. Entries that
// changed get a fresh updatedAt (unless the code already set a new one), check-in fields
// that changed get a field stamp, and changed settings, levels, skill tests and shopping
// counts get a stamp. Returns new data.
export function stampChanges(prev, next, now = new Date()) {
  if (!prev) return next;
  const iso = now.toISOString();
  const out = { ...next, stamps: { ...(next.stamps || {}) } };
  for (const name of LISTS) {
    const before = new Map((prev[name] || []).map((e) => [e.id, e]));
    const list = next[name] || [];
    if (list === prev[name]) continue;
    out[name] = list.map((e) => {
      const old = before.get(e.id);
      if (old && sameContent(old, e)) return e;
      if (old && e.updatedAt === old.updatedAt) return { ...e, updatedAt: iso }; // edited, time not set yet
      return e.updatedAt ? e : { ...e, updatedAt: iso };
    });
  }
  for (const name of KEYED) {
    const before = prev[name] || {};
    const map = next[name] || {};
    if (map === before) continue;
    const copy = {};
    for (const [k, e] of Object.entries(map)) {
      const old = before[k];
      let entry = (old && sameContent(old, e)) || (e.updatedAt && (!old || e.updatedAt !== old.updatedAt)) ? e : { ...e, updatedAt: iso };
      if (name === 'checkins' && !(old && sameContent(old, e))) {
        // A field that changed without its own new stamp gets one now.
        const fieldAt = { ...(entry.fieldAt || {}) };
        let touched = false;
        for (const f of CHECKIN_FIELDS) {
          if (!same(old?.[f] ?? null, e[f] ?? null) && fieldAt[f] === old?.fieldAt?.[f]) { fieldAt[f] = entry.updatedAt || iso; touched = true; }
        }
        if (touched) entry = { ...entry, fieldAt };
      }
      copy[k] = entry;
    }
    out[name] = copy;
  }
  for (const s of STAMPED) {
    const a = s.get(prev) || {};
    const b = s.get(next) || {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!same(a[k], b[k])) out.stamps[`${s.name}.${k}`] = iso;
    }
  }
  if (!!prev.shopping?.hidePantry !== !!next.shopping?.hidePantry) out.stamps['shopping.hidePantry'] = iso;
  return out;
}

// ---------- check-ins, field by field (v1.1.1) ----------
// Returns the merged day, or null if nothing changes here.
export function mergeCheckin(mine, theirs) {
  const out = { ...mine, fieldAt: { ...(mine.fieldAt || {}) } };
  let changed = false;
  for (const f of CHECKIN_FIELDS) {
    const tv = theirs[f];
    const mv = mine[f];
    if (isBlank(f, tv)) continue; // a merge never empties a field
    const tt = fieldTime(theirs, f);
    const mt = fieldTime(mine, f);
    if (isBlank(f, mv)) { out[f] = tv; out.fieldAt[f] = tt; changed = true; continue; }
    if (same(tv, mv)) continue;
    // Changed last on the other device (a tie goes to the larger value, so both ways agree).
    if (newer(tt, mt) || (tt === mt && JSON.stringify(tv) > JSON.stringify(mv))) { out[f] = tv; out.fieldAt[f] = tt; changed = true; }
  }
  if (!changed) return null;
  out.updatedAt = maxIso(mine.updatedAt, theirs.updatedAt);
  return out;
}

// ---------- merging ----------
// local: the data here; incoming: a backup's data (already through normalize()).
// options.sections: section ids from SECTIONS to merge (default: all). Everything else is
// left exactly as it is here.
// Returns { data, added: { part: n }, updated: { part: n }, totalAdded, totalUpdated }.
export function mergeData(local, incoming, { sections = ALL_SECTIONS } = {}) {
  const L = normalize(local);
  const R = normalize(incoming);
  const parts = new Set(SECTIONS.filter((s) => sections.includes(s.id)).flatMap((s) => s.parts));
  const out = structuredClone(L);
  const added = {};
  const updated = {};
  const bump = (bag, k, n = 1) => { if (n) bag[k] = (bag[k] || 0) + n; };

  for (const name of LISTS) {
    if (!parts.has(name)) continue;
    const byId = new Map(out[name].map((e, i) => [e.id, i]));
    for (const e of R[name]) {
      if (!byId.has(e.id)) { out[name].push(e); byId.set(e.id, out[name].length - 1); bump(added, name); continue; }
      const i = byId.get(e.id);
      const mine = out[name][i];
      if (sameContent(mine, e)) continue;
      if (wins(e, mine)) { out[name][i] = e; bump(updated, name); }
    }
  }
  if (parts.has('recipeEdits')) {
    for (const [k, e] of Object.entries(R.recipeEdits)) {
      const mine = out.recipeEdits[k];
      if (!mine) { out.recipeEdits[k] = e; bump(added, 'recipeEdits'); continue; }
      if (sameContent(mine, e)) continue;
      if (wins(e, mine)) { out.recipeEdits[k] = e; bump(updated, 'recipeEdits'); }
    }
  }
  if (parts.has('checkins')) {
    for (const [day, e] of Object.entries(R.checkins)) {
      const mine = out.checkins[day];
      if (!mine) { out.checkins[day] = e; bump(added, 'checkins'); continue; }
      const merged = mergeCheckin(mine, e);
      if (merged) { out.checkins[day] = merged; bump(updated, 'checkins'); }
    }
  }

  // Favorites and ticked shopping items: everything from both sides (nothing is deleted).
  if (parts.has('favorites')) {
    const favs = new Set(out.favorites);
    for (const f of R.favorites) if (!favs.has(f)) { out.favorites.push(f); favs.add(f); bump(added, 'favorites'); }
  }
  if (parts.has('shopping')) {
    const ticked = new Set(out.shopping.ticked);
    for (const t of R.shopping.ticked) if (!ticked.has(t)) { out.shopping.ticked.push(t); ticked.add(t); }
  }

  // Stamped maps: per key, the newer stamp wins. With no stamps on either side (data from
  // before v1.1), a setting is taken from the file only where this device still has the
  // default, or hasn't done the first-time setup and the file's device has.
  const defaults = defaultData().settings;
  const stampsL = L.stamps;
  const stampsR = R.stamps;
  const stamps = { ...stampsL };
  const partOf = (name) => (name === 'shopping.counts' ? 'shopping' : name);
  for (const s of STAMPED) {
    const part = partOf(s.name);
    if (!parts.has(part)) continue;
    const mine = { ...(s.get(out) || {}) };
    const theirs = s.get(R) || {};
    for (const k of Object.keys(theirs)) {
      if (s.name === 'settings' && DEVICE_ONLY_SETTINGS.has(k)) continue;
      const key = `${s.name}.${k}`;
      if (newer(stampsR[key], stamps[key])) stamps[key] = stampsR[key];
      if (same(mine[k], theirs[k])) continue;
      if (s.name === 'settings' && k === 'setupDone') { if (theirs[k] && !mine[k]) { mine[k] = true; bump(updated, part); } continue; }
      if (!(k in mine)) { mine[k] = theirs[k]; bump(added, part); continue; }
      const a = stampsL[key];
      const b = stampsR[key];
      const legacyTie = !a && !b && s.name === 'settings'
        && (same(mine[k], defaults[k]) || (!L.settings.setupDone && R.settings.setupDone));
      if (newer(b, a) || legacyTie) { mine[k] = theirs[k]; bump(updated, part); }
    }
    s.set(out, mine);
  }
  if (parts.has('shopping') && newer(stampsR['shopping.hidePantry'], stampsL['shopping.hidePantry']) && out.shopping.hidePantry !== R.shopping.hidePantry) {
    out.shopping.hidePantry = R.shopping.hidePantry;
    stamps['shopping.hidePantry'] = stampsR['shopping.hidePantry'];
    bump(updated, 'shopping');
  }
  out.stamps = stamps;

  // Kept from this device: its last backup (merged-in data hasn't been saved to a file
  // from here), a workout in progress, and the 4-week check-in "seen" day.
  out.lastBackupAt = L.lastBackupAt;
  out.sessionDraft = L.sessionDraft;
  out.checkSeenOn = L.checkSeenOn;
  out.schema = SCHEMA;

  const total = (bag) => Object.values(bag).reduce((a, b) => a + b, 0);
  return { data: normalize(out), added, updated, totalAdded: total(added), totalUpdated: total(updated) };
}

// Counts per section of a merge result: { sectionId: { added, updated } }.
export function sectionCounts(result) {
  const out = {};
  for (const s of SECTIONS) {
    out[s.id] = {
      added: s.parts.reduce((n, p) => n + (result.added[p] || 0), 0),
      updated: s.parts.reduce((n, p) => n + (result.updated[p] || 0), 0),
    };
  }
  return out;
}

// What a section holds in the file (to grey out sections with nothing in it).
export function sectionHasData(data, id) {
  const s = SECTIONS.find((x) => x.id === id);
  if (!s || s.photos) return false;
  return s.parts.some((p) => {
    const v = data[p];
    if (p === 'settings') return true;
    if (p === 'shopping') return Object.keys(v?.counts || {}).length > 0 || (v?.ticked || []).length > 0;
    return Array.isArray(v) ? v.length > 0 : v && Object.keys(v).length > 0;
  });
}

// "3 meals, 1 weigh-in" for the summary before a merge.
export function describeCounts(bag) {
  return Object.entries(bag).filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${(LABELS[k] || [k, k])[n === 1 ? 0 : 1]}`).join(', ');
}

export function mergeSummary(result) {
  const { totalAdded: a, totalUpdated: u } = result;
  if (!a && !u) return 'Nothing new in the ticked sections.';
  return `${a} added, ${u} updated.`;
}

// ---------- photos (their own backup file, js/photos.js) ----------
// existing: metadata of the photos here [{ id, at }]; incoming: from parsePhotoBackup.
// Missing photos are added; for the same date and pose the newer one (by `at`) wins.
export function planPhotoMerge(existing, incoming) {
  const have = new Map(existing.map((p) => [p.id, p]));
  const add = [];
  const replace = [];
  for (const p of incoming) {
    const mine = have.get(p.id);
    if (!mine) add.push(p);
    else if (newer(p.at, mine.at)) replace.push(p);
  }
  return { add, replace };
}
