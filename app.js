import programme from './programme.js';
import { createStore, emptyRecord, migrate } from './store.js';
import { bodies, draw, drawingFor, icon, play } from './drawings.js';

/* ==========================================================================
   Rules. Pure functions: they take the record and a date, never read the
   clock or the screen, and return a new record instead of changing the old one.
   ========================================================================== */

// Shown in Settings. Raise it by one for each release.
export const VERSION = 2;
export const PLANS = programme.plans;
export const MUSCLES = ['chest', 'shoulders', 'back', 'biceps', 'triceps', 'core', 'quads', 'glutes', 'hamstrings', 'calves'];
export const KIT = ['Body', '10 kg', '2 × 10 kg', '20 kg'];

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const sum = list => list.reduce((a, b) => a + b, 0);
const capital = s => s[0].toUpperCase() + s.slice(1);
const listed = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const without = (object, key) => { const copy = { ...object }; delete copy[key]; return copy; };

/* ---------- dates: local calendar days written as YYYY-MM-DD ---------- */

const two = n => String(n).padStart(2, '0');
export const dateKey = d => `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

// Whole days counted on the calendar, so clock changes cannot shift them.
const dayNumber = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const fromDayNumber = n => {
  const d = new Date(n * 86400000);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
};
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
export const addDays = (key, n) => fromDayNumber(dayNumber(key) + n);
// 0 is Monday, 6 is Sunday.
export const weekday = key => (dayNumber(key) + 3) % 7;
export const weekStart = key => addDays(key, -weekday(key));

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayName = key => DAYS[weekday(key)];
export const monthName = key => MONTHS[Number(key.slice(5, 7)) - 1];
export const dayOfMonth = key => Number(key.slice(8));
export const dayAndMonth = key => `${dayOfMonth(key)} ${monthName(key)}`;

/* ---------- the programme ---------- */

export const exercise = (plan, lift) => PLANS[plan].exercises.find(e => e.id === lift);

// Every set of a workout in order: one set of each exercise in the pair per round.
export const sequence = plan => PLANS[plan].pairs.flatMap((pair, pairIndex) => {
  const rounds = Math.max(...pair.map(id => exercise(plan, id).sets));
  return Array.from({ length: rounds }, (_, r) => pair
    .filter(id => r < exercise(plan, id).sets)
    .map((lift, i, round) => ({ lift, set: r + 1, pair: pairIndex, endsRound: i === round.length - 1 }))).flat();
});

/* ---------- choosing the workout ---------- */

// Floor sessions never change the order. Hand-marked days count.
export const nextPlan = record => {
  const latest = Object.keys(record.workouts).filter(d => record.workouts[d].plan !== 'F').sort().pop();
  return latest && record.workouts[latest].plan === 'A' ? 'B' : 'A';
};

/* ---------- logging ---------- */

export const currentSet = active => sequence(active.plan)[active.sets.length] ?? null;

// The sets logged for this exercise last time, in the same plan, before a date. Null with no history.
export const lastTime = (record, plan, lift, before) => {
  const dates = Object.keys(record.workouts).filter(d => d < before).sort().reverse();
  for (const d of dates) {
    const w = record.workouts[d];
    const sets = w.plan === plan ? w.sets.filter(s => s.lift === lift) : [];
    if (sets.length) return sets;
  }
  return null;
};

const sameSet = (sets, n) => sets.find(s => s.set === n) ?? sets[sets.length - 1];

// The reps and kit to show for the set about to be logged.
// Both come from the same set last time. If the kit was changed on the set before, that choice carries on.
export const startingFigures = record => {
  const { plan, date, sets } = record.active;
  const now = currentSet(record.active);
  const ex = exercise(plan, now.lift);
  const last = lastTime(record, plan, now.lift, date);
  const previous = sets.filter(s => s.lift === now.lift).pop();
  if (!last) return { reps: previous?.reps ?? ex.repsLow, kit: previous?.kit ?? ex.kit };
  const then = sameSet(last, now.set);
  const changed = previous && previous.kit !== sameSet(last, previous.set).kit;
  return { reps: then.reps, kit: changed ? previous.kit : then.kit };
};

export const canStart = (record, today) => !record.active && !record.workouts[today];

export const startWorkout = (record, plan, today) => canStart(record, today)
  ? { ...record, active: { plan, date: today, sets: [], restEndsAt: null, restLength: 0 } }
  : record;

export const clampReps = n => clamp(Math.round(n), 1, 50);

const restAfter = (record, done) =>
  record.active.plan === 'F' || !done.endsRound ? 30 : record.settings.restAfterPair;

// A workout belongs to the date it started.
const finish = (record, active) => ({
  ...record,
  workouts: { ...record.workouts, [active.date]: { plan: active.plan, sets: active.sets } },
  active: null,
});

// Logs the current set. The final set moves the workout into the record.
export const logSet = (record, { reps, kit }, nowMs) => {
  const done = currentSet(record.active);
  const sets = [...record.active.sets, { lift: done.lift, set: done.set, reps: clampReps(reps), kit, step: 1 }];
  const active = { ...record.active, sets };
  if (!currentSet(active)) return finish(record, active);
  const restLength = restAfter(record, done);
  return { ...record, active: { ...active, restLength, restEndsAt: nowMs + restLength * 1000 } };
};

// Saves a workout cut short, with the sets done so far.
export const finishEarly = record => record.active?.sets.length ? finish(record, record.active) : record;

// Returns the record without its last set, and that set's figures to put back on screen.
export const undoSet = record => {
  const removed = record.active?.sets[record.active.sets.length - 1];
  if (!removed) return { record, figures: null };
  const active = { ...record.active, sets: record.active.sets.slice(0, -1), restEndsAt: null, restLength: 0 };
  return { record: { ...record, active }, figures: { reps: removed.reps, kit: removed.kit } };
};

export const skipRest = record => ({ ...record, active: { ...record.active, restEndsAt: null, restLength: 0 } });

// Worked out from the clock each time, so a locked phone or a reload cannot put it wrong.
export const restState = (active, nowMs) => {
  if (!active || active.restEndsAt === null) return { state: 'none', seconds: 0, share: 0 };
  const left = Math.min(active.restLength, (active.restEndsAt - nowMs) / 1000);
  return left > 0
    ? { state: 'resting', seconds: Math.ceil(left), share: left / active.restLength }
    : { state: 'over', seconds: 0, share: 0 };
};

export const discardWorkout = record => ({ ...record, active: null });
// Leaving keeps the workout, unless nothing has been logged.
export const leaveWorkout = record => record.active && !record.active.sets.length ? discardWorkout(record) : record;

// Total reps for each exercise done, and the change since last time. Only sets done both times
// are compared, so a short session on either side is still fair. Null means nothing to compare.
export const doneSummary = (record, date) => {
  const { plan, sets } = record.workouts[date];
  const rows = PLANS[plan].exercises.flatMap(ex => {
    const mine = sets.filter(s => s.lift === ex.id);
    if (!mine.length) return [];
    const last = lastTime(record, plan, ex.id, date) ?? [];
    const both = mine.flatMap(s => { const then = last.find(l => l.set === s.set); return then ? [s.reps - then.reps] : []; });
    return [{ name: ex.name, reps: sum(mine.map(s => s.reps)), change: both.length ? sum(both) : null }];
  });
  const compared = rows.filter(row => row.change !== null);
  return { rows, change: compared.length ? sum(compared.map(row => row.change)) : null };
};

/* ---------- correcting ---------- */

const fixSet = (record, date, index, parts) => {
  const w = record.workouts[date];
  const sets = w.sets.map((s, i) => i === index ? { ...s, ...parts } : s);
  return { ...record, workouts: { ...record.workouts, [date]: { ...w, sets } } };
};
export const fixReps = (record, date, index, reps) => fixSet(record, date, index, { reps: clampReps(reps) });
// A corrected kit carries to the later sets of that exercise, as it does while logging.
export const fixKit = (record, date, index, kit) => {
  const { sets } = record.workouts[date], { lift, set } = sets[index];
  return sets.reduce((next, s, i) => s.lift === lift && s.set >= set ? fixSet(next, date, i, { kit }) : next, record);
};

export const deleteWorkout = (record, date) => ({ ...record, workouts: without(record.workouts, date) });

/* ---------- calendar ---------- */

export const isLogged = (record, date) => Boolean(record.workouts[date]?.sets.length);

export const canMark = (record, date, today) =>
  date <= today && !isLogged(record, date) && record.active?.date !== date;

// plan is A, B or F. Null is a rest day and clears a hand mark.
export const markDay = (record, date, plan, today) => {
  if (!canMark(record, date, today)) return record;
  return { ...record, workouts: plan ? { ...record.workouts, [date]: { plan, sets: [] } } : without(record.workouts, date) };
};

export const toggleRun = (record, date, today) => {
  if (date > today) return record;
  return { ...record, runs: date in record.runs ? without(record.runs, date) : { ...record.runs, [date]: 0 } };
};

// direction is 1 or -1. The first + sets 20 minutes, then it moves in fives. Below 5 is no time.
export const stepRun = (record, date, direction) => {
  if (!(date in record.runs)) return record;
  const now = record.runs[date], next = now + direction * 5;
  const minutes = now === 0 && direction > 0 ? 20 : next < 5 ? 0 : Math.min(300, next);
  return { ...record, runs: { ...record.runs, [date]: minutes } };
};

// month is YYYY-MM.
export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number), total = y * 12 + m - 1 + n;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${two(total % 12 + 1)}`;
};
export const monthDays = month => {
  const first = `${month}-01`;
  const length = daysBetween(first, `${addMonths(month, 1)}-01`);
  return { blanks: weekday(first), days: Array.from({ length }, (_, i) => addDays(first, i)) };
};
export const monthLine = (record, month) => {
  const inMonth = object => Object.keys(object).filter(d => d.startsWith(month + '-')).length;
  return `${plural(inMonth(record.workouts), 'workout')}, ${plural(inMonth(record.runs), 'run')}`;
};

/* ---------- body map ---------- */

// Sets per muscle, Monday to Sunday of the week holding today.
export const weekSets = (record, today) => {
  const from = weekStart(today), to = addDays(from, 6);
  const totals = Object.fromEntries(MUSCLES.map(m => [m, 0]));
  const add = (plan, lift, n) => {
    const ex = exercise(plan, lift);
    if (!ex) return;
    ex.main.forEach(m => { totals[m] += n; });
    ex.helping.forEach(m => { totals[m] += n / 2; });
  };
  const inWeek = Object.keys(record.workouts).filter(d => d >= from && d <= to).map(d => record.workouts[d]);
  for (const w of inWeek) {
    if (w.sets.length) w.sets.forEach(s => add(w.plan, s.lift, 1));
    else PLANS[w.plan].exercises.forEach(e => add(w.plan, e.id, e.sets));
  }
  const a = record.active;
  if (a && a.date >= from && a.date <= to) a.sets.forEach(s => add(a.plan, s.lift, 1));
  return totals;
};

export const mapLevel = sets => sets >= 10 ? 3 : sets >= 6 ? 2 : sets > 0 ? 1 : 0;

export const mapLabel = totals => 'Sets this week: ' + MUSCLES.map(m => `${m} ${totals[m]}`).join(', ');

export const dueLine = (record, today) => {
  if (!Object.keys(record.workouts).length && !record.active?.sets.length) return 'Your map fills in as you train';
  const totals = weekSets(record, today);
  const main = new Set(PLANS[nextPlan(record)].exercises.flatMap(e => e.main));
  const low = MUSCLES.filter(m => main.has(m) && totals[m] < 6);
  if (!low.length) return 'Every main muscle is covered this week';
  if (low.length > 3) return 'Most muscles are due this week';
  return `${capital(listed(low))} ${low.length > 1 || low[0].endsWith('s') ? 'are' : 'is'} due`;
};

/* ---------- protein ---------- */

export const proteinTotal = (record, today) => sum(record.protein[today] ?? []);

export const addProtein = (record, today, grams) =>
  ({ ...record, protein: { ...record.protein, [today]: [...(record.protein[today] ?? []), grams] } });

export const undoProtein = (record, today) => {
  const left = (record.protein[today] ?? []).slice(0, -1);
  return { ...record, protein: left.length ? { ...record.protein, [today]: left } : without(record.protein, today) };
};

const setting = (record, name, value) => ({ ...record, settings: { ...record.settings, [name]: value } });
export const stepTarget = (record, direction) =>
  setting(record, 'proteinTarget', clamp(record.settings.proteinTarget + direction * 5, 40, 250));
export const stepRest = (record, direction) =>
  setting(record, 'restAfterPair', clamp(record.settings.restAfterPair + direction * 15, 30, 240));
export const setUnit = (record, unit) => setting(record, 'unit', unit);

/* ---------- weigh-in: always stored in kilograms to one decimal ---------- */

const LB = 2.2046226;
const tenth = kg => Math.round(kg * 10) / 10;
const halfPounds = kg => Math.round(kg * LB * 2);
const weighDates = record => Object.keys(record.weights).sort();

export const lastWeighIn = record => {
  const date = weighDates(record).pop();
  return date ? { date, kg: record.weights[date] } : null;
};
export const weighInDue = (record, today) => {
  const last = lastWeighIn(record);
  return !last || daysBetween(last.date, today) >= 7;
};
export const startingWeight = record => lastWeighIn(record)?.kg ?? 75;

// One press of + or -: 0.1 kg, or half a pound.
export const stepWeight = (kg, unit, direction) =>
  clamp(unit === 'kg' ? tenth(tenth(kg) + direction / 10) : (halfPounds(kg) + direction) / 2 / LB, 30, 250);

export const saveWeight = (record, today, kg) =>
  ({ ...record, weights: { ...record.weights, [today]: tenth(clamp(kg, 30, 250)) } });

export const stones = kg => { const lb = halfPounds(kg) / 2; return [Math.floor(lb / 14), lb % 14]; };
export const weightText = (kg, unit) => {
  if (unit === 'kg') return `${kg.toFixed(1)} kg`;
  const [st, lb] = stones(kg);
  return `${st} st ${lb} lb`;
};

export const chartWeights = record => weighDates(record).slice(-5).map(date => ({ date, kg: record.weights[date] }));

// The change scaled to exactly 21 days, in whole hundredths of a kilogram so the limits are exact.
// Null until two weigh-ins are at least 21 days apart.
export const threeWeekChange = record => {
  const dates = weighDates(record), latest = dates[dates.length - 1];
  const earlier = dates.filter(d => daysBetween(d, latest) >= 21).pop();
  if (!earlier) return null;
  const tenths = Math.round(record.weights[latest] * 10) - Math.round(record.weights[earlier] * 10);
  return Math.sign(tenths) * Math.round(Math.abs(tenths) * 210 / daysBetween(earlier, latest));
};

export const weightAdvice = record => {
  const dates = weighDates(record);
  if (!dates.length) {
    return { heading: 'Your starting point', advice: 'After three more weekly weigh-ins, the app can tell whether you’re eating enough.' };
  }
  const change = threeWeekChange(record);
  if (change === null) {
    const more = clamp(Math.ceil((21 - daysBetween(dates[0], dates[dates.length - 1])) / 7), 1, 3);
    return {
      heading: ['One more weigh-in', 'Two more weigh-ins', 'Three more weigh-ins'][more - 1],
      advice: 'Then the app can tell whether you’re eating enough.',
    };
  }
  const size = Math.abs(change);
  const amount = record.settings.unit === 'kg'
    ? `${(Math.round(size / 10) / 10).toFixed(1)} kg`
    : `${(size / 100 * LB).toFixed(1)} lb`;
  if (change <= -20) return { heading: `Down ${amount} in three weeks`, advice: 'Add about 300 kcal a day. If it keeps falling while you eat more, see your GP.' };
  if (change < 20) return { heading: 'Flat for three weeks', advice: 'Add about 200 kcal a day, such as a large glass of whole milk.' };
  if (change <= 150) return { heading: 'On track', advice: `You’re up ${amount} in three weeks. Keep eating as you are.` };
  return { heading: 'Rising fast', advice: 'Take off about 200 kcal a day so more of it is muscle.' };
};

/* ---------- backup ---------- */

// The file carries its own date as the last backup, so restoring it gives back the same record.
export const makeBackup = (record, today) =>
  ({ name: `sinew-backup-${today}.json`, text: JSON.stringify({ ...record, lastBackup: today }) });

// The record inside a backup file, or null if any part of it is not sound.
export const readBackup = text => {
  let record = null;
  try { record = migrate(JSON.parse(text)); } catch { /* not JSON */ }
  if (!record) return null;
  const known = Object.values(record.workouts).every(w => w.sets.every(s => exercise(w.plan, s.lift)));
  const a = record.active, order = a && sequence(a.plan);
  const open = !a || (a.sets.length < order.length && a.sets.every((s, i) => s.lift === order[i].lift && s.set === order[i].set));
  return known && open ? record : null;
};

export const backupAge = (record, today) => {
  if (!record.lastBackup) return 'Not backed up yet';
  const days = daysBetween(record.lastBackup, today);
  return `Last saved ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
};

/* ---------- notices ---------- */

export const backupDue = (record, today) => {
  const from = record.lastBackup ?? Object.keys(record.workouts).sort()[0];
  return Boolean(from) && daysBetween(from, today) >= 14;
};

// One at a time, most urgent first.
export const notice = (record, today, { damaged = false, saveFailed = false, updateReady = false, inTab = false } = {}) =>
  damaged ? 'damaged' : saveFailed ? 'save-failed' : updateReady ? 'new-version' : backupDue(record, today) ? 'backup-due' : inTab ? 'in-tab' : null;

export { emptyRecord };

/* ==========================================================================
   Screens. Each one is a function that returns markup from the record and the
   little the screen itself remembers.
   ========================================================================== */

const clockText = s => `${Math.floor(s / 60)}:${two(s % 60)}`;

// Changes the page to match new markup while keeping the elements that are still there,
// so focus, VoiceOver's place, a held button and colour changes all survive a redraw.
const morph = (old, next) => {
  const from = [...old.childNodes], to = [...next.childNodes];
  to.forEach((b, i) => {
    const a = from[i];
    if (!a) return old.append(b);
    if (a.nodeName !== b.nodeName || a.dataset?.a !== b.dataset?.a) return a.replaceWith(b);
    if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    morph(a, b);
  });
  from.slice(to.length).forEach(a => a.remove());
};

const startApp = (root, say) => {
  const store = createStore({
    getItem: k => localStorage.getItem(k),
    setItem: (k, v) => localStorage.setItem(k, v),
    removeItem: k => localStorage.removeItem(k),
  });
  let { record, damaged } = store.load();
  let saveFailed = false;
  // The service worker's registration, and whether a new version is waiting.
  let worker = null, updateReady = false;
  let screen = 'today', drawn = null;
  // Reps and kit changed on screen but not logged yet. They belong to one set only.
  let draft = null;
  // The set that has just been logged, so it can land.
  let landed = null;
  // What Today is asking about: 'discard', 'finish' or nothing.
  let asking = null;
  // The finished workout that Done is showing, and whether its muscles are about to fill.
  let doneDate = null, filling = false;
  // The set being corrected, and the screen to go back to.
  let fix = null;
  // The month and day the calendar is showing, and whether it is asking about a delete.
  let view = null;
  // The weight on screen in kilograms, and the date it was saved, if it has been.
  let weigh = null;
  // A backup that has been read but not put in place, and what went wrong if it could not be.
  let restoring = null, restoreFault = '';
  // An ordinary Safari tab keeps its own data, apart from the Home Screen app's.
  const inTab = /iPhone/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const today = () => dateKey(new Date());

  // Save first, then redraw. A failed save keeps the record in memory.
  const change = next => {
    if (next === record) return;
    record = next;
    saveFailed = !store.save(record);
  };

  const place = () => `${record.active.date} ${record.active.sets.length}`;
  const figures = () => draft?.place === place() ? draft : startingFigures(record);
  const setDraft = parts => { const { reps, kit } = figures(); draft = { place: place(), reps, kit, ...parts }; };

  /* ---------- markup ---------- */

  const tabs = now => `<nav class="tabs" aria-label="App tabs">${[['today', 'Today', 'bell'], ['cal', 'Calendar', 'cal'], ['progress', 'Progress', 'up']]
    .map(([to, name, picture]) => `<button type="button" data-a="go:${to}"${to === now ? ' aria-current="page"' : ''}>${icon(picture)}${name}</button>`).join('')}</nav>`;

  // The week's body map. On short screens it shrinks before anything scrolls.
  const map = (height, totals) => `<div class="body map" style="--h:${height}px">${bodies(m => `var(--m${mapLevel(totals[m] ?? 0)})`, mapLabel(totals))}</div>`;

  const repStepper = (reps, under = '') => `<div class="rep${under ? ' small' : ''}"><button type="button" class="st" data-a="less" aria-label="One rep fewer">${icon('minus')}</button>
<div><div class="big">${reps}<span class="vh"> reps</span></div>${under}</div><button type="button" class="st" data-a="more" aria-label="One rep more">${icon('plus')}</button></div>`;

  const go = (action, text) => `<button type="button" class="go" data-a="${action}">${text}</button>`;
  const quiet = (action, text) => `<button type="button" class="quiet" data-a="${action}">${text}</button>`;
  const pill = (action, text, pressed) => `<button type="button" class="pill" data-a="${action}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${text}</button>`;

  const kitRow = kit => `<div class="kit" role="group" aria-label="Kit">${KIT.map(k => pill(`kit:${k}`, k, k === kit)).join('')}</div>`;
  const stepper = (down, less, value, up, more) => `<div class="step"><button type="button" data-a="${down}" aria-label="${less}">${icon('minus')}</button>${value}<button type="button" data-a="${up}" aria-label="${more}">${icon('plus')}</button></div>`;

  // What each notice says, and the button that deals with it.
  const NOTICES = {
    damaged: ['Your data couldn’t be read', 'restore', 'Restore', ' bad'],
    'save-failed': ['Couldn’t save your last tap', 'backup', 'Back up', ' bad'],
    'new-version': ['New version ready', 'update', 'Update', ''],
    'backup-due': ['No backup for 14 days', 'backup', 'Back up', ''],
    'in-tab': ['Add Sinew to your Home Screen before you log', '', '', ' line2'],
  };
  const noticeBar = name => {
    const [text, action, label, kind] = NOTICES[name];
    return `<div class="nt${kind}" role="status"><span>${text}</span>${action ? `<button type="button" data-a="${action}">${label}</button>` : ''}</div>`;
  };

  const proteinBox = day => {
    const grams = proteinTotal(record, day), { proteinTarget } = record.settings;
    return `<div class="box protein"><div class="row"><b>Protein</b><span><b class="grams">${grams}</b> <span class="sub">of ${proteinTarget} g</span></span></div>
<div class="bar"><i style="width:${Math.min(100, grams / proteinTarget * 100)}%"></i></div>
<div class="g4">${[10, 25, 40].map(n => `<button type="button" class="pill" data-a="add:${n}" aria-label="Add ${n} grams">+${n}</button>`).join('')}<button type="button" class="unadd" data-a="unadd" aria-label="Undo last protein"${grams ? '' : ' disabled'}>Undo</button></div></div>`;
  };

  const weightRow = day => {
    const last = lastWeighIn(record);
    const text = weighInDue(record, day) ? `<b>${last ? 'Weekly weigh-in is due' : 'Add your starting weight'}</b>` : `Weight <b>${weightText(last.kg, record.settings.unit)}</b>`;
    return `<button type="button" class="lk2" data-a="go:weigh"><span>${text}</span>${icon('fwd')}</button>`;
  };

  // Spaced by date, or evenly when weigh-ins are too close together for their labels.
  const weightChart = () => {
    const points = chartWeights(record), { unit } = record.settings;
    if (points.length < 2) return '';
    const days = points.map(p => daysBetween(points[0].date, p.date)), span = Math.max(28, days.at(-1));
    const crowded = days.some((d, i) => i && (d - days[i - 1]) / span * 276 < 54);
    const kgs = points.map(p => p.kg), low = Math.min(...kgs), range = Math.max(.6, Math.max(...kgs) - low);
    const at = points.map((p, i) => [Math.round(18 + (crowded ? i * 69 : days[i] / span * 276)), Math.round(76 - (p.kg - low) / range * 48)]);
    const value = kg => unit === 'kg' ? kg.toFixed(1) : stones(kg).join('-');
    const date = (p, i) => i && monthName(p.date) === monthName(points[i - 1].date) ? dayOfMonth(p.date) : `${dayOfMonth(p.date)} ${monthName(p.date).slice(0, 3)}`;
    return `<svg class="chart" viewBox="0 0 312 116" role="img" aria-label="Weight by week: ${kgs.map(kg => weightText(kg, unit)).join(', ')}"><path d="M${at.map(p => p.join(' ')).join('L')}"/>${points.map((p, i) => `<circle cx="${at[i][0]}" cy="${at[i][1]}" r="${i === points.length - 1 ? 6.5 : 4.5}"/><text x="${at[i][0]}" y="${at[i][1] - 12}">${value(p.kg)}</text><text class="on" x="${at[i][0]}" y="110">${date(p, i)}</text>`).join('')}</svg>`;
  };

  const backupBox = day => {
    if (restoring) {
      const from = restoring.lastBackup, count = (part, word) => plural(Object.keys(restoring[part]).length, word);
      const when = from ? `Backup from ${dayAndMonth(from)}${from.slice(0, 4) === day.slice(0, 4) ? '' : ` ${from.slice(0, 4)}`}` : 'Backup';
      return `<div class="box backup"><h2>${when}</h2><p>${count('workouts', 'workout')}, ${count('runs', 'run')}, ${count('weights', 'weigh-in')}. This replaces everything here now.</p>
<div class="two">${pill('replace', 'Replace')}${pill('keep', 'Cancel')}</div></div>`;
    }
    return `<div class="box backup"><h2>Backup</h2>${restoreFault ? `<p class="fault">${restoreFault}</p>` : ''}<p>${backupAge(record, day)}. Keep a copy in iCloud Drive in case you lose your phone.</p>
${go('backup', 'Back up now')}${quiet('restore', 'Restore from a file')}</div>`;
  };

  const todayButtons = day => {
    const a = record.active, next = nextPlan(record);
    if (a && asking) {
      const n = a.sets.length;
      return (asking === 'finish' ? go('finish', `Finish with ${plural(n, 'set')}`) : go('drop', `Discard ${plural(n, 'logged set')}`)) + quiet('ask', 'Keep workout');
    }
    if (a) return `${go('resume', 'Resume workout')}<div class="two">${quiet('ask:finish', 'Finish here')}${quiet('ask:discard', 'Discard it')}</div>`;
    if (record.workouts[day]) return `${go('go:cal', 'See it in the calendar')}<div class="gap"></div>`;
    return go(`start:${next}`, `Start workout ${next}`) + quiet('start:F', 'Low energy? Ten minutes on the floor');
  };

  const screens = {
    today() {
      const day = today(), done = record.workouts[day] && !record.active;
      const note = notice(record, day, { damaged, saveFailed, updateReady, inTab });
      return `<div class="pg"><div class="sc"><div class="hd"><div><h1 class="h">${dayName(day)}</h1><div class="sub date">${dayAndMonth(day)}</div></div><button type="button" class="ic" data-a="go:settings" aria-label="Settings">${icon('cog')}</button></div>
${note ? noticeBar(note) : ''}${map(note ? 184 : 236, weekSets(record, day))}
<p class="line">${done ? `<b>Done for today.</b> Workout ${nextPlan(record)} is next.` : dueLine(record, day)}</p>
${todayButtons(day)}
${proteinBox(day)}${weightRow(day)}</div></div>${tabs('today')}`;
    },

    weigh() {
      const { unit } = record.settings, last = lastWeighIn(record), { kg, saved } = weigh;
      const before = Object.keys(record.weights).filter(d => d < saved).sort().pop();
      const text = saved ? before ? `Saved. Last time ${weightText(record.weights[before], unit)}` : 'Saved'
        : last ? `Last time ${weightText(last.kg, unit)}` : 'Set the number, then save';
      const [st, lb] = stones(kg), { heading, advice } = weightAdvice(record);
      // Roughly how many letter heights wide the figure is, so the widest still fits a narrow phone.
      const digits = unit === 'kg' ? kg.toFixed(1) : `${st}${lb}`;
      const wide = digits.replace('.', '').length * .62 + (digits.includes('.') ? .21 : 0) + (unit === 'kg' ? 0 : 1.4);
      return `<div class="pg"><div class="hd in"><button type="button" class="ic b" data-a="go:today" aria-label="Back to Today">${icon('back')}</button><h1 class="h">Weigh-in</h1></div>
<div class="sub when">${text}</div>
<div class="sc"><div class="rep weight"><button type="button" class="st" data-a="lighter" aria-label="Lighter">${icon('minus')}</button>
<div class="big${unit === 'kg' ? '' : ' stones'}" style="--wide:${wide.toFixed(2)}">${unit === 'kg' ? `${kg.toFixed(1)}<span class="vh"> kg</span>` : `${st}<small> st </small>${lb}<small> lb</small>`}</div><button type="button" class="st" data-a="heavier" aria-label="Heavier">${icon('plus')}</button></div>
<div class="two units" role="group" aria-label="Units">${pill('unit:kg', 'kg', unit === 'kg')}${pill('unit:st', 'st and lb', unit === 'st')}</div>
<div class="box advice"><h2>${heading}</h2><p>${advice}</p>${weightChart()}</div></div>
<div class="ft">${saved ? go('go:today', 'Done') : go('save-weight', 'Save weigh-in')}</div></div>`;
    },

    settings() {
      const { proteinTarget, restAfterPair } = record.settings;
      return `<div class="pg"><div class="hd in"><button type="button" class="ic b" data-a="go:today" aria-label="Back to Today">${icon('back')}</button><h1 class="h">Settings</h1></div>
<div class="sc"><div class="opts"><div class="opt"><span>Protein target</span>${stepper('target:-1', 'Less protein', `<b>${proteinTarget} g</b>`, 'target:1', 'More protein')}</div>
<div class="opt"><span>Rest after a pair</span>${stepper('rest:-1', 'Less rest', `<b>${clockText(restAfterPair)}</b>`, 'rest:1', 'More rest')}</div></div>
<h2 class="your">Your kit</h2><div class="chips">${['10 kg kettlebell', '20 kg kettlebell', 'Two 10 kg dumbbells'].map(k => `<span>${k}</span>`).join('')}</div>
${backupBox(today())}
<p class="sub version">Version ${VERSION}</p></div></div>${tabs()}`;
    },

    done() {
      const { plan } = record.workouts[doneDate], { rows, change: by } = doneSummary(record, doneDate);
      const before = filling ? deleteWorkout(record, doneDate) : record;
      const moved = n => n === null ? '' : n > 0 ? `up ${n}` : n < 0 ? `down ${-n}` : 'level';
      return `<div class="pg"><div class="sc"><h1 class="h over${plan === 'F' ? ' long' : ''}">${PLANS[plan].name}, done</h1>
${map(180, weekSets(before, doneDate))}
<div class="box">${rows.map(row => `<div class="row"><span>${row.name}</span><span><b>${plural(row.reps, 'rep')}</b> <span class="sub">${moved(row.change)}</span></span></div>`).join('')}</div>
<p class="nudge">${by === null ? 'That’s your baseline. Beat it next time.' : by > 0 ? `<b>${by} more ${by === 1 ? 'rep' : 'reps'}</b> than last time.` : by === 0 ? 'You matched last time exactly.' : 'Logged and counted. It all adds up.'}</p></div>
<div class="ft">${go('go:today', 'Done')}${quiet('fix', 'Fix a set')}</div></div>`;
    },

    fix() {
      const { plan, sets } = record.workouts[fix.date], chosen = sets[fix.index];
      const row = ex => {
        const mine = sets.map((s, i) => ({ ...s, i })).filter(s => s.lift === ex.id);
        return mine.length ? `<div class="es"><span>${ex.name}</span><div>${mine.map(s => `<button type="button" data-a="pick:${s.i}" aria-pressed="${s.i === fix.index}" aria-label="${ex.name}, set ${s.set}, ${plural(s.reps, 'rep')}">${s.reps}</button>`).join('')}</div></div>` : '';
      };
      return `<div class="pg"><div class="hd in"><button type="button" class="ic b" data-a="fixed" aria-label="${fix.from === 'cal' ? 'Back to calendar' : 'Back to your workout'}">${icon('back')}</button><h1 class="h">Fix a set</h1></div>
<div class="sub when">${PLANS[plan].name}, ${dayAndMonth(fix.date)}</div>
<div class="sc">${PLANS[plan].exercises.map(row).join('')}</div>
<div class="ft">${repStepper(chosen.reps, `<div class="sub">${exercise(plan, chosen.lift).name}</div>`)}${kitRow(chosen.kit)}${go('fixed', 'Done')}</div></div>`;
    },

    cal() {
      const day = today(), { month, selected } = view, { blanks, days } = monthDays(month);
      const cell = d => {
        const w = record.workouts[d], open = record.active?.date === d, run = d in record.runs;
        const what = w ? PLANS[w.plan].name : open ? `${PLANS[record.active.plan].name} in progress` : d > day ? 'upcoming' : 'no workout';
        const kind = `${w ? w.plan === 'F' ? ' f' : ' w' : ''}${run ? ' r' : ''}${d === day ? ' t' : ''}${d === selected ? ' s' : ''}`;
        return `<button type="button" class="day${kind}" data-a="day:${d}" aria-pressed="${d === selected}"${d === day ? ' aria-current="date"' : ''} aria-label="${dayName(d)} ${dayAndMonth(d)}, ${what}${run ? ', and a run' : ''}"><b>${dayOfMonth(d)}</b><u></u></button>`;
      };
      const year = month.slice(0, 4) === day.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`;
      return `<div class="pg"><div class="hd"><h1 class="h${year ? ' name' : ''}">${monthName(month)}${year}</h1><div class="arrows"><button type="button" class="ic" data-a="month:-1" aria-label="Previous month">${icon('back')}</button><button type="button" class="ic" data-a="month:1" aria-label="Next month"${month >= day.slice(0, 7) ? ' disabled' : ''}>${icon('fwd')}</button></div></div>
<div class="sub count">${monthLine(record, month)}</div>
<div class="sc"><div class="cal${blanks + days.length > 35 ? ' six' : ''}">${DAYS.map(d => `<small aria-hidden="true">${d[0]}</small>`).join('')}${'<span></span>'.repeat(blanks)}${days.map(cell).join('')}</div>
${dayBox(selected, day)}</div></div>${tabs('cal')}`;
    },

    progress() {
      const logged = Object.values(record.workouts).filter(w => w.sets.length).length;
      return `<div class="pg"><div class="hd"><h1 class="h">Progress</h1></div><div class="sc"><div class="soon"><div class="six-of">${Math.min(6, logged)} of 6</div>
<p>workouts logged. Your charts arrive after six.</p></div></div></div>${tabs('progress')}`;
    },

    log() {
      const a = record.active, { plan } = a, now = currentSet(a), ex = exercise(plan, now.lift);
      const { reps, kit } = figures();
      const mine = a.sets.filter(s => s.lift === ex.id), last = lastTime(record, plan, ex.id, a.date);
      const all = sequence(plan), rest = restState(a, Date.now());
      const segment = i => a.sets.filter((_, n) => all[n].pair === i).length / all.filter(s => s.pair === i).length * 100;
      const tile = (_, i) => {
        const done = mine[i], current = i === mine.length;
        const kind = `${done ? ' d' : current ? ' c' : ''}${landed === `${ex.id} ${i + 1}` ? ' pop' : ''}`;
        const state = done ? `${plural(done.reps, 'rep')}, done` : current ? `${plural(reps, 'rep')}, next` : 'to come';
        return `<div class="set${kind}" role="img" aria-label="Set ${i + 1}, ${state}"><span>Set ${i + 1}</span><b>${done ? done.reps : current ? reps : '–'}</b></div>`;
      };
      return `<div class="pg"><div class="hd"><button type="button" class="ic b" data-a="leave" aria-label="Leave workout">${icon('x')}</button>
<div class="segs" role="img" aria-label="${a.sets.length} of ${all.length} sets done">${PLANS[plan].pairs.map((_, i) => `<i><b style="width:${segment(i)}%"></b></i>`).join('')}</div>
<span class="sub">Round ${now.set} of ${ex.sets}</span></div>
<div class="sc"><div class="lift"><div><h1 class="h">${ex.name}</h1>
<div class="sub">${last ? `Last time ${last.map(s => s.reps).join(', ')}` : `First time. Aim for ${ex.repsLow} to ${ex.repsHigh}`}${ex.perSide ? `<br>${capital(ex.perSide)}` : ''}</div>
<button type="button" class="how" data-a="how">How to do it</button></div>
<div class="body">${bodies(m => ex.main.includes(m) ? 'var(--m3)' : ex.helping.includes(m) ? 'var(--m1)' : 'var(--m0)', `Works ${listed([...ex.main, ...ex.helping])}`)}</div></div>
<div class="sets">${Array.from({ length: ex.sets }, tile).join('')}</div>
${repStepper(reps)}
${kitRow(kit)}</div>
<div class="ft">${rest.state !== 'none'
    ? `<div class="rest"><i style="transform:scaleX(${rest.share})"></i><b>${restText(rest)}</b><span><button type="button" data-a="undo" aria-label="Undo last set">Undo</button><button type="button" data-a="skip" aria-label="Skip rest">Skip</button></span></div>`
    : a.sets.length ? '<div class="rest calm"><b>Ready when you are</b><button type="button" data-a="undo" aria-label="Undo last set">Undo</button></div>'
    : '<div class="rest none"></div>'}
<button type="button" class="go" data-a="log">Log set ${now.set}</button></div></div>`;
    },

    how() {
      const { plan } = record.active, ex = exercise(plan, currentSet(record.active).lift), key = drawingFor(plan, ex.name);
      return `<div class="pg"><div class="hd in"><button type="button" class="ic b" data-a="back" aria-label="Back to your set">${icon('back')}</button><h1 class="h name">${ex.name}</h1></div>
<div class="sc"><div class="sub needs">${ex.setUp}. ${ex.repsLow} to ${ex.repsHigh} reps${ex.perSide ? ` ${ex.perSide}` : ''}</div><div class="stage2">${calm.matches ? `<div class="pair">${draw(key, 0, 0, 'Start')}${draw(key, 1, 1, 'Finish')}</div>` : draw(key, 1, 1, `${ex.name}, full rep`)}</div>
<ol class="cue">${ex.cues.map((c, i) => `<li><b>${i + 1}</b><span>${c}</span></li>`).join('')}</ol><p class="fix">${ex.fix}</p></div>
<div class="ft"><button type="button" class="go" data-a="back">Back to your set</button></div></div>`;
    },
  };

  const dayBox = (d, day) => {
    const w = record.workouts[d], open = record.active?.date === d, logged = isLogged(record, d), run = record.runs[d];
    const name = w && PLANS[w.plan].name;
    const text = logged ? `${name}, ${plural(w.sets.length, 'set')} logged.` : w ? `${name}, marked by hand.`
      : open ? `${PLANS[record.active.plan].name}, in progress.` : d > day ? 'This day is still to come.'
      : d === day ? 'Nothing logged yet today.' : 'No workout logged.';
    const marks = [['A', 'A'], ['B', 'B'], ['F', 'Floor'], ['', 'Rest']].map(([plan, label]) => pill(`mark:${plan}`, label, (w?.plan ?? '') === plan)).join('');
    const choices = logged
      ? `<div class="two">${view.deleting ? pill('delete', 'Delete for good') + pill('ask-delete', 'Keep it') : pill('fix', 'Fix a set') + pill('ask-delete:1', 'Delete')}</div>`
      : canMark(record, d, day) ? `<div class="g4" role="group" aria-label="Workout">${marks}</div>` : '';
    const minutes = run === undefined ? '<span class="sub">Any day, minutes optional</span>'
      : stepper('minutes:-1', 'Fewer minutes', `<b${run ? '' : ' class="none"'}>${run ? `${run} min` : 'No time'}</b>`, 'minutes:1', 'More minutes');
    return `<div class="box"><h2>${dayName(d)} ${dayOfMonth(d)}</h2><p>${text}</p>${choices}${d > day ? '' : `<div class="run">${pill('run', 'Run', run !== undefined)}${minutes}</div>`}</div>`;
  };

  const restText = rest => rest.state === 'over' ? 'Rest over' : `Rest ${clockText(rest.seconds)}`;

  /* ---------- drawing ---------- */

  let stopFigure = null, shownDay = null;
  const render = () => {
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const held = focused?.dataset.a;
    const page = document.createElement('template');
    page.innerHTML = screens[screen]();
    const fresh = drawn !== screen;
    if (fresh) root.replaceChildren(page.content); else morph(root, page.content);
    drawn = screen;
    shownDay = today();
    if (focused && (!root.contains(document.activeElement) || focused.disabled)) {
      const same = [...root.querySelectorAll('[data-a]:enabled')].find(b => b.dataset.a === held);
      (same ?? root.querySelector('.go') ?? root.querySelector('[data-a]:enabled'))?.focus({ preventScroll: true });
    }
    if (fresh || calm.matches) { stopFigure?.(); stopFigure = null; }
    if (screen === 'how' && !calm.matches && !stopFigure) {
      const { plan } = record.active;
      stopFigure = play(root.querySelector('.mv'), drawingFor(plan, exercise(plan, currentSet(record.active).lift).name));
    }
    watchRest();
    keepAwake(screen === 'log' || screen === 'how');
    // Done is drawn as the week was, then again with this workout, so its muscles fill.
    if (screen === 'done' && filling) { void root.offsetWidth; filling = false; render(); }
  };
  // Left open overnight, the date and everything that depends on it move on.
  setInterval(() => { if (today() !== shownDay) render(); }, 30000);

  /* ---------- rest timer: always worked out from the clock ---------- */

  let ticking = null;
  const tick = () => {
    const rest = restState(record.active, Date.now());
    const bar = screen === 'log' ? root.querySelector('.rest i') : null;
    if (bar) {
      bar.style.transform = `scaleX(${rest.share})`;
      const text = bar.nextElementSibling;
      if (text.textContent !== restText(rest)) text.textContent = restText(rest);
    }
    if (rest.state === 'resting') return;
    clearInterval(ticking);
    ticking = null;
    if (rest.state === 'over' && bar) say.textContent = 'Rest over';
  };
  const watchRest = () => {
    clearInterval(ticking);
    ticking = restState(record.active, Date.now()).state === 'resting' ? setInterval(tick, 250) : null;
  };

  /* ---------- keeping the screen on ---------- */

  let lock = null, wantLock = false, requesting = false;
  const keepAwake = async want => {
    wantLock = want;
    if (!want) { lock?.release().catch(() => {}); lock = null; return; }
    if (requesting || (lock && !lock.released) || document.hidden || !navigator.wakeLock) return;
    requesting = true;
    try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; }
    requesting = false;
    if (!wantLock) keepAwake(false);
  };

  /* ---------- actions ---------- */

  const moveReps = by => {
    const now = screen === 'fix' ? record.workouts[fix.date].sets[fix.index].reps : figures().reps;
    const reps = clampReps(now + by);
    if (screen === 'fix') { if (reps !== now) change(fixReps(record, fix.date, fix.index, reps)); } else setDraft({ reps });
    say.textContent = plural(reps, 'rep');
  };

  const moveWeight = by => {
    weigh = { kg: stepWeight(weigh.kg, record.settings.unit, by), saved: null };
    say.textContent = weightText(weigh.kg, record.settings.unit);
  };

  const sayProtein = () => { say.textContent = `${proteinTotal(record, today())} of ${record.settings.proteinTarget} grams`; };

  // The share sheet must open straight from the tap, so nothing here waits before it.
  const backUp = () => {
    const day = today(), { name, text } = makeBackup(record, day);
    const file = new File([text], name, { type: 'application/json' });
    const download = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    };
    if (!navigator.canShare?.({ files: [file] })) return download();
    navigator.share({ files: [file] }).then(
      () => { change({ ...record, lastBackup: day }); render(); },
      // Cancelled, or already open: not an error and not a backup.
      e => { if (e.name !== 'AbortError' && e.name !== 'InvalidStateError') download(); },
    );
  };

  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  document.body.append(picker);
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    if (!file) return;
    const text = await file.text().catch(() => '');
    picker.value = '';
    if (screen !== 'settings') return;
    restoring = readBackup(text);
    restoreFault = restoring ? '' : 'That isn’t a Sinew backup';
    say.textContent = restoreFault;
    render();
    const part = root.querySelector('.sc');
    part.scrollTop = part.scrollHeight;
  });

  const openDone = date => { doneDate = date; filling = true; screen = 'done'; workoutSaved(); };
  const openMonth = (month, selected) => { view = { month, selected, deleting: false }; };

  const actions = {
    start(plan) {
      draft = null;
      change(startWorkout(record, plan, today()));
      if (record.active) screen = 'log';
    },
    resume() { screen = 'log'; },
    leave() { change(leaveWorkout(record)); screen = 'today'; },
    ask(about) { asking = about ?? null; },
    drop() { change(discardWorkout(record)); asking = null; },
    finish() {
      const { date } = record.active;
      change(finishEarly(record));
      asking = null;
      openDone(date);
    },
    go(to) {
      asking = null;
      restoring = null;
      restoreFault = '';
      if (to === 'cal') openMonth(today().slice(0, 7), today());
      if (to === 'weigh') weigh = { kg: startingWeight(record), saved: null };
      screen = to;
    },
    less() { moveReps(-1); },
    more() { moveReps(1); },
    kit(kit) { if (screen === 'fix') change(fixKit(record, fix.date, fix.index, kit)); else setDraft({ kit }); },
    add(grams) { change(addProtein(record, today(), Number(grams))); sayProtein(); },
    unadd() { change(undoProtein(record, today())); sayProtein(); },
    lighter() { moveWeight(-1); },
    heavier() { moveWeight(1); },
    unit(unit) { change(setUnit(record, unit)); },
    'save-weight'() {
      const day = today();
      change(saveWeight(record, day, weigh.kg));
      weigh = { kg: record.weights[day], saved: day };
      say.textContent = 'Saved';
    },
    target(by) { change(stepTarget(record, Number(by))); },
    rest(by) { change(stepRest(record, Number(by))); },
    update() { updating = true; worker.waiting?.postMessage('update'); },
    backup() { backUp(); },
    restore() {
      screen = 'settings';
      restoreFault = '';
      picker.click();
    },
    keep() { restoring = null; },
    replace() {
      if (!store.keepBeforeRestore(record)) {
        restoring = null;
        restoreFault = 'Couldn’t save, so nothing was replaced';
        say.textContent = restoreFault;
        return;
      }
      change(restoring);
      store.clearDamaged();
      damaged = false;
      restoring = draft = asking = doneDate = fix = view = weigh = null;
      screen = 'today';
    },
    log() {
      const done = currentSet(record.active), { date } = record.active, { reps, kit } = figures();
      change(logSet(record, { reps, kit }, Date.now()));
      draft = null;
      landed = `${done.lift} ${done.set}`;
      if (!record.active) { openDone(date); return; }
      const now = currentSet(record.active);
      say.textContent = `${exercise(record.active.plan, now.lift).name}, set ${now.set}`;
    },
    undo() {
      const back = undoSet(record);
      if (!back.figures) return;
      change(back.record);
      setDraft(back.figures);
    },
    skip() { change(skipRest(record)); },
    how() { screen = 'how'; },
    back() { screen = 'log'; },
    fix() { fix = { date: screen === 'cal' ? view.selected : doneDate, index: 0, from: screen }; screen = 'fix'; },
    pick(index) { fix.index = Number(index); },
    fixed() { screen = fix.from; },
    day(date) { view = { ...view, selected: date, deleting: false }; },
    month(by) {
      const month = addMonths(view.month, Number(by)), now = today();
      if (month > now.slice(0, 7)) return;
      openMonth(month, month === now.slice(0, 7) ? now : monthDays(month).days.at(-1));
    },
    mark(plan) { change(markDay(record, view.selected, plan || null, today())); },
    run() { change(toggleRun(record, view.selected, today())); },
    minutes(by) { change(stepRun(record, view.selected, Number(by))); },
    'ask-delete'(yes) { view.deleting = Boolean(yes); },
    delete() { change(deleteWorkout(record, view.selected)); view.deleting = false; },
  };

  const act = name => {
    const at = name.indexOf(':');
    const failedBefore = saveFailed;
    landed = null;
    actions[at < 0 ? name : name.slice(0, at)](at < 0 ? undefined : name.slice(at + 1));
    if (saveFailed && !failedBefore) say.textContent = NOTICES['save-failed'][0];
    render();
  };

  // Ask once, after the first logged workout, that the phone keeps this data.
  const workoutSaved = () => {
    store.clearDamaged();
    damaged = false;
    const count = Object.values(record.workouts).filter(w => w.sets.length).length;
    if (count === 1) navigator.storage?.persist?.().catch(() => {});
  };

  /* ---------- touch ---------- */

  // Holding a plus or minus for 400 ms repeats it every 120 ms until it is let go.
  const REPEATS = ['less', 'more', 'lighter', 'heavier'];
  let hold = null, repeated = false;
  const letGo = () => { clearTimeout(hold); hold = null; };
  root.addEventListener('pointerdown', e => {
    letGo();
    repeated = false;
    const name = e.target.closest('[data-a]')?.dataset.a;
    if (e.button !== 0 || !REPEATS.includes(name)) return;
    const again = () => { repeated = true; act(name); hold = setTimeout(again, 120); };
    hold = setTimeout(again, 400);
  });
  for (const name of ['pointerup', 'pointercancel', 'blur']) addEventListener(name, letGo);
  root.addEventListener('contextmenu', e => { if (e.target.closest('button')) e.preventDefault(); });
  root.addEventListener('click', e => {
    const button = e.target.closest('[data-a]');
    if (!button) return;
    // Letting go after a repeat also sends a click, which must not count again.
    if (repeated && e.detail > 0) { repeated = false; return; }
    // Safari does not focus a tapped button, and without that VoiceOver loses its place.
    button.focus({ preventScroll: true });
    act(button.dataset.a);
  });

  document.addEventListener('visibilitychange', () => {
    letGo();
    if (document.hidden) return;
    render();
    worker?.update().catch(() => {});
  });
  addEventListener('keydown', () => document.documentElement.classList.add('keys'), true);
  addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);
  calm.addEventListener('change', render);

  render();

  /* ---------- offline use and new versions ---------- */

  let updating = false;
  const watchForUpdates = async () => {
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;
    // Reload once, and only because Update was pressed.
    serviceWorker.addEventListener('controllerchange', () => { if (updating) { updating = false; location.reload(); } });
    worker = await serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const check = () => {
      const ready = Boolean(worker.waiting && serviceWorker.controller);
      if (ready === updateReady) return;
      updateReady = ready;
      if (screen === 'today') render();
    };
    const follow = () => worker.installing?.addEventListener('statechange', check);
    worker.addEventListener('updatefound', follow);
    follow();
    check();
  };
  // Without a service worker the app still works, it just needs a network to open.
  watchForUpdates().catch(() => { worker = null; });
};

if (typeof document !== 'undefined') startApp(document.getElementById('app'), document.getElementById('say'));
