import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createStore, emptyRecord, isRecord, isDateKey, migrate } from '../store.js';
import * as r from '../app.js';
import programme from '../programme.js';

// Stands in for the phone's storage. Set `full` to make every write fail.
const fakeStorage = (start = {}) => {
  const held = new Map(Object.entries(start));
  return {
    held, full: false,
    getItem: k => held.has(k) ? held.get(k) : null,
    setItem(k, v) { if (this.full) throw new Error('full'); held.set(k, String(v)); },
    removeItem: k => { held.delete(k); },
  };
};

const sample = () => {
  let rec = r.startWorkout(emptyRecord(), 'A', '2027-02-05');
  for (let i = 0; i < 5; i++) rec = r.logSet(rec, r.startingFigures(rec), 1800000000000);
  rec = r.markDay(rec, '2027-02-03', 'B', '2027-02-05');
  rec = r.toggleRun(rec, '2027-02-03', '2027-02-05');
  rec = r.addProtein(r.saveWeight(rec, '2027-02-01', 80), '2027-02-05', 25);
  return { ...rec, lastBackup: '2027-02-02' };
};

test('the programme is an exact copy of the reference', () => {
  const reference = readFileSync(new URL('../reference/programme.json', import.meta.url), 'utf8');
  expect(programme).toEqual(JSON.parse(reference));
});

test('a new install is empty and valid', () => {
  const storage = fakeStorage();
  expect(createStore(storage).load()).toEqual({ record: emptyRecord(), damaged: false });
  expect(isRecord(emptyRecord())).toBe(true);
  expect(storage.held.size).toBe(0);
});

test('a saved record comes back identical', () => {
  const storage = fakeStorage(), rec = sample();
  expect(createStore(storage).save(rec)).toBe(true);
  expect(createStore(storage).load()).toEqual({ record: rec, damaged: false });
});

test('a failed save is reported and leaves the old copy alone', () => {
  const storage = fakeStorage(), store = createStore(storage);
  store.save(emptyRecord());
  storage.full = true;
  expect(store.save(sample())).toBe(false);
  storage.full = false;
  expect(createStore(storage).load().record).toEqual(emptyRecord());
  expect(store.save(sample())).toBe(true);
});

test('unreadable data is kept, every time, and the notice stays until cleared', () => {
  const storage = fakeStorage({ sinew: '{"broken' });
  let store = createStore(storage);
  expect(store.load()).toEqual({ record: emptyRecord(), damaged: true });
  expect(storage.held.get('sinew-damaged')).toBe('{"broken');
  store.load();
  expect(storage.held.has('sinew-damaged-2')).toBe(false);

  store.save(emptyRecord());
  expect(createStore(storage).load().damaged).toBe(true);
  store.clearDamaged();
  expect(createStore(storage).load().damaged).toBe(false);

  storage.held.set('sinew', '[1,2]');
  createStore(storage).load();
  expect(storage.held.get('sinew-damaged')).toBe('{"broken');
  expect(storage.held.get('sinew-damaged-2')).toBe('[1,2]');
});

test('damaged data is never replaced until a copy is safe', () => {
  const storage = fakeStorage({ sinew: 'junk' });
  storage.full = true;
  const store = createStore(storage);
  expect(store.load().damaged).toBe(true);
  expect(store.save(sample())).toBe(false);
  expect(storage.held.get('sinew')).toBe('junk');
  storage.full = false;
  expect(store.save(sample())).toBe(true);
  expect(storage.held.get('sinew-damaged')).toBe('junk');
});

test('the shape check refuses anything that is not a record', () => {
  const broken = change => { const rec = structuredClone(sample()); change(rec); return migrate(rec); };
  expect(broken(() => {})).not.toBeNull();
  for (const value of [null, 1, 'text', [], {}, { version: 2 }]) expect(migrate(value)).toBeNull();
  for (const change of [
    x => { x.version = 2; }, x => { delete x.runs; }, x => { x.settings.unit = 'lb'; }, x => { x.lastBackup = 'yesterday'; },
    x => { x.workouts['2027-02-30'] = { plan: 'A', sets: [] }; }, x => { x.workouts['2027-02-03'].plan = 'C'; },
    x => { x.active.sets[0].reps = 0; }, x => { x.active.sets[0].reps = '9'; }, x => { x.runs['2027-02-03'] = 2.5; },
    x => { x.weights['2027-02-01'] = null; }, x => { x.protein['2027-02-05'] = 25; }, x => { x.active = undefined; },
  ]) expect(broken(change)).toBeNull();
  expect(['2028-02-29', '2027-02-29', '2027-2-1', '__proto__'].map(isDateKey)).toEqual([true, false, false, false]);
});
