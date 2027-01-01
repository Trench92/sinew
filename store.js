// The one saved record: its shape, loading, saving and migrating.
// Nothing here touches the screen. Storage is passed in so it can be tested.

export const KEY = 'sinew';
export const DAMAGED = 'sinew-damaged';
export const BEFORE_RESTORE = 'sinew-before-restore';
const DAMAGED_OPEN = 'sinew-damaged-open';
export const VERSION = 1;

export const emptyRecord = () => ({
  version: VERSION,
  settings: { proteinTarget: 120, restAfterPair: 60, unit: 'kg' },
  lastBackup: null,
  workouts: {},
  runs: {},
  weights: {},
  protein: {},
  active: null,
});

/* ---------- shape ---------- */

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isNumber = (x, low, high) => Number.isFinite(x) && x >= low && x <= high;
const isWhole = (x, low, high) => Number.isInteger(x) && x >= low && x <= high;
const isText = x => typeof x === 'string' && x.length > 0 && x.length <= 60;
const isPlan = x => x === 'A' || x === 'B' || x === 'F';

// A real calendar date written as YYYY-MM-DD.
export const isDateKey = key => {
  const m = typeof key === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

const isSet = s => isObject(s) && isText(s.lift) && isWhole(s.set, 1, 20) &&
  isWhole(s.reps, 1, 50) && isText(s.kit) && isWhole(s.step, 1, 20);
const isSets = x => Array.isArray(x) && x.every(isSet);
const isDated = (x, each) => isObject(x) && Object.entries(x).every(([k, v]) => isDateKey(k) && each(v));

const isActive = a => a === null || (isObject(a) && isPlan(a.plan) && isDateKey(a.date) && isSets(a.sets) &&
  (a.restEndsAt === null || isNumber(a.restEndsAt, 0, Infinity)) && isNumber(a.restLength, 0, 3600));

export const isRecord = r => isObject(r) && r.version === VERSION &&
  isObject(r.settings) && isWhole(r.settings.proteinTarget, 40, 250) &&
  isWhole(r.settings.restAfterPair, 30, 240) && ['kg', 'st'].includes(r.settings.unit) &&
  (r.lastBackup === null || isDateKey(r.lastBackup)) &&
  isDated(r.workouts, w => isObject(w) && isPlan(w.plan) && isSets(w.sets)) &&
  isDated(r.runs, m => isWhole(m, 0, 300)) &&
  isDated(r.weights, kg => isNumber(kg, 30, 250)) &&
  isDated(r.protein, list => Array.isArray(list) && list.every(g => isWhole(g, 1, 1000))) &&
  isActive(r.active);

/* ---------- migrate ---------- */

// Takes any parsed value and returns a current record, or null if it is not one.
// Later versions add a step here for each older version.
export const migrate = data => {
  if (!isObject(data)) return null;
  switch (data.version) {
    case 1: return isRecord(data) ? data : null;
    default: return null;
  }
};

/* ---------- load and save ---------- */

export const createStore = storage => {
  // Unreadable text that has not been copied aside yet. Until it has, nothing may replace it.
  let uncopied = null;

  const copyAside = raw => {
    try {
      for (let n = 1; ; n++) {
        const key = n === 1 ? DAMAGED : `${DAMAGED}-${n}`;
        const held = storage.getItem(key);
        if (held === raw) return true;
        if (held === null) { storage.setItem(key, raw); return true; }
      }
    } catch { return false; }
  };

  const noticeOpen = () => {
    try { return storage.getItem(DAMAGED_OPEN) === '1'; } catch { return false; }
  };

  return {
    // { record, damaged } where damaged means the red "couldn't be read" notice is due.
    load() {
      let raw;
      try { raw = storage.getItem(KEY); } catch { return { record: emptyRecord(), damaged: false }; }
      if (raw === null) return { record: emptyRecord(), damaged: noticeOpen() };
      let record = null;
      try { record = migrate(JSON.parse(raw)); } catch { /* not JSON */ }
      if (record) return { record, damaged: noticeOpen() };
      if (!copyAside(raw)) uncopied = raw;
      try { storage.setItem(DAMAGED_OPEN, '1'); } catch { /* the notice still shows this time */ }
      return { record: emptyRecord(), damaged: true };
    },

    // True when the record is safely stored.
    save(record) {
      if (uncopied !== null) {
        if (!copyAside(uncopied)) return false;
        uncopied = null;
      }
      try { storage.setItem(KEY, JSON.stringify(record)); return true; } catch { return false; }
    },

    // Called before a restore replaces everything. True when the old record is safely copied.
    keepBeforeRestore(record) {
      try { storage.setItem(BEFORE_RESTORE, JSON.stringify(record)); return true; } catch { return false; }
    },

    // After a restore, or the next finished workout.
    clearDamaged() {
      try { storage.removeItem(DAMAGED_OPEN); } catch { /* shows again next time */ }
    },
  };
};
