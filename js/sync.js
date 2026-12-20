// Merge sync between devices (v1.1, D-039). Pure functions, no DOM.
//
// "Merge backup" combines a backup file with the data already here instead of
// replacing it:
// - entries only in the file are added;
// - for an entry on both sides (same id, or same day for check-ins), the newer
//   copy wins, by its updatedAt time;
// - nothing is ever deleted (something deleted on one device comes back from
//   the other's backup).
// Settings, levels, skill tests and shopping-list counts have no entries of their
// own, so stampChanges() records when each one last changed (data.stamps), and the
// newer one wins there too.
import { normalize, defaultData, SCHEMA } from './storage.js';

// Lists of entries with an id, and maps keyed by day (check-ins) or recipe id (edits).
export const LISTS = ['meals', 'weighIns', 'waists', 'sessions', 'holds', 'stretchLog', 'customRecipes'];
export const KEYED = ['checkins', 'recipeEdits'];
// Maps whose keys are stamped one by one in data.stamps as '<name>.<key>'.
const STAMPED = [
  { name: 'settings', get: (d) => d.settings, set: (d, v) => { d.settings = v; } },
  { name: 'levels', get: (d) => d.levels, set: (d, v) => { d.levels = v; } },
  { name: 'skillTests', get: (d) => d.skillTests, set: (d, v) => { d.skillTests = v; } },
  { name: 'shopping.counts', get: (d) => d.shopping?.counts, set: (d, v) => { d.shopping = { ...d.shopping, counts: v }; } },
];
// Kept per device, never merged: the chosen voice is one this device has.
const DEVICE_ONLY_SETTINGS = new Set(['voice']);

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
// Does the incoming copy win? The newer updatedAt; on a tie (e.g. two legacy copies of a day),
// the larger content string, so every device picks the same winner whichever way it merges.
const wins = (theirs, mine) => newer(theirs.updatedAt, mine.updatedAt)
  || (String(theirs.updatedAt || '') === String(mine.updatedAt || '') && JSON.stringify(withoutTime(theirs)) > JSON.stringify(withoutTime(mine)));
const maxIso = (a, b) => (newer(b, a) ? b : a) || null;

// ---------- stamping (called on every save, js/app.js persist()) ----------
// `prev` is the data as last saved, `next` what is about to be saved. Entries that
// changed get a fresh updatedAt (unless the code already set a new one), and changed
// settings, levels, skill tests and shopping counts get a stamp. Returns new data.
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
      copy[k] = (old && sameContent(old, e)) || (e.updatedAt && (!old || e.updatedAt !== old.updatedAt)) ? e : { ...e, updatedAt: iso };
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

// ---------- merging ----------
// local: the data here; incoming: a backup's data (already through normalize()).
// Returns { data, added: { section: n }, updated: { section: n }, totalAdded, totalUpdated }.
export function mergeData(local, incoming) {
  const L = normalize(local);
  const R = normalize(incoming);
  const out = structuredClone(L);
  const added = {};
  const updated = {};
  const bump = (bag, k, n = 1) => { if (n) bag[k] = (bag[k] || 0) + n; };

  for (const name of LISTS) {
    const byId = new Map(out[name].map((e, i) => [e.id, i]));
    for (const e of R[name]) {
      if (!byId.has(e.id)) { out[name].push(e); byId.set(e.id, out[name].length - 1); bump(added, name); continue; }
      const i = byId.get(e.id);
      const mine = out[name][i];
      if (sameContent(mine, e)) continue;
      if (wins(e, mine)) { out[name][i] = e; bump(updated, name); }
    }
  }
  for (const name of KEYED) {
    for (const [k, e] of Object.entries(R[name])) {
      const mine = out[name][k];
      if (!mine) { out[name][k] = e; bump(added, name); continue; }
      if (sameContent(mine, e)) continue;
      if (wins(e, mine)) { out[name][k] = e; bump(updated, name); }
    }
  }

  // Favorites and ticked shopping items: everything from both sides (nothing is deleted).
  const favs = new Set(out.favorites);
  for (const f of R.favorites) if (!favs.has(f)) { out.favorites.push(f); favs.add(f); bump(added, 'favorites'); }
  const ticked = new Set(out.shopping.ticked);
  for (const t of R.shopping.ticked) if (!ticked.has(t)) { out.shopping.ticked.push(t); ticked.add(t); }

  // Stamped maps: per key, the newer stamp wins. With no stamps on either side (data from
  // before v1.1), a setting is taken from the file only where this device still has the
  // default, or hasn't done the first-time setup and the file's device has.
  const defaults = defaultData().settings;
  const stampsL = L.stamps;
  const stampsR = R.stamps;
  for (const s of STAMPED) {
    const mine = { ...(s.get(out) || {}) };
    const theirs = s.get(R) || {};
    for (const k of Object.keys(theirs)) {
      if (s.name === 'settings' && DEVICE_ONLY_SETTINGS.has(k)) continue;
      const key = `${s.name}.${k}`;
      const section = s.name === 'shopping.counts' ? 'shopping' : s.name;
      if (same(mine[k], theirs[k])) continue;
      if (s.name === 'settings' && k === 'setupDone') { if (theirs[k] && !mine[k]) { mine[k] = true; bump(updated, section); } continue; }
      if (!(k in mine)) { mine[k] = theirs[k]; bump(added, section); continue; }
      const a = stampsL[key];
      const b = stampsR[key];
      const legacyTie = !a && !b && s.name === 'settings'
        && (same(mine[k], defaults[k]) || (!L.settings.setupDone && R.settings.setupDone));
      if (newer(b, a) || legacyTie) { mine[k] = theirs[k]; bump(updated, section); }
    }
    s.set(out, mine);
  }
  if (newer(stampsR['shopping.hidePantry'], stampsL['shopping.hidePantry']) && out.shopping.hidePantry !== R.shopping.hidePantry) {
    out.shopping.hidePantry = R.shopping.hidePantry;
    bump(updated, 'shopping');
  }
  const stamps = { ...stampsL };
  for (const [k, v] of Object.entries(stampsR)) stamps[k] = maxIso(stamps[k], v);
  out.stamps = stamps;

  out.checkSeenOn = maxIso(L.checkSeenOn, R.checkSeenOn);
  // This device's own last backup: merged-in data hasn't been saved to a file from here yet.
  out.lastBackupAt = L.lastBackupAt;
  out.sessionDraft = L.sessionDraft; // a workout in progress stays on its own device
  out.schema = SCHEMA;

  const total = (bag) => Object.values(bag).reduce((a, b) => a + b, 0);
  return { data: normalize(out), added, updated, totalAdded: total(added), totalUpdated: total(updated) };
}

// "3 meals, 1 weigh-in" for the summary before a merge.
export function describeCounts(bag) {
  return Object.entries(bag).filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${(LABELS[k] || [k, k])[n === 1 ? 0 : 1]}`).join(', ');
}

export function mergeSummary(result) {
  const { totalAdded: a, totalUpdated: u } = result;
  if (!a && !u) return 'Nothing new: everything in that backup is already here.';
  return [
    `${a} added, ${u} updated.`,
    a ? `Added: ${describeCounts(result.added)}.` : null,
    u ? `Updated (the backup's copy was newer): ${describeCounts(result.updated)}.` : null,
    'Nothing here is deleted.',
  ].filter(Boolean).join('\n');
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
