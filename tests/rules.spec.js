import { test, expect } from '@playwright/test';
import * as r from '../app.js';

const at = (...parts) => new Date(...parts);            // local time; months count from 0
const logged = (plan, reps = 10, kit = null) => ({
  plan,
  sets: r.sequence(plan).map(s => ({ lift: s.lift, set: s.set, reps, kit: kit ?? r.exercise(plan, s.lift).kit, step: 1 })),
});
const byHand = plan => ({ plan, sets: [] });
const record = parts => ({ ...r.emptyRecord(), ...parts });
const logAll = (rec, n = Infinity, now = 0) => {
  while (rec.active && n-- > 0) rec = r.logSet(rec, r.startingFigures(rec), now);
  return rec;
};

test('the tests run on London time', () => {
  expect(at(2027, 0, 1).getTimezoneOffset()).toBe(0);
  expect(at(2027, 6, 1).getTimezoneOffset()).toBe(-60);
});

test.describe('logging', () => {
  test('7. a workout started at 23:50 and finished at 00:20 belongs to the first date', () => {
    const start = at(2027, 1, 9, 23, 50), end = at(2027, 1, 10, 0, 20);
    let rec = r.startWorkout(r.emptyRecord(), 'A', r.dateKey(start));
    rec = logAll(rec, 21, start.getTime());
    expect(rec.active.sets).toHaveLength(21);
    rec = logAll(rec, 1, end.getTime());
    expect(rec.active).toBeNull();
    expect(Object.keys(rec.workouts)).toEqual(['2027-02-09']);
    expect(rec.workouts['2027-02-09'].sets).toHaveLength(22);
    // The new day is still free.
    expect(r.canStart(rec, r.dateKey(end))).toBe(true);
  });

  for (const plan of ['A', 'B', 'F']) {
    test(`8. with no history, every exercise in ${plan} starts at its lowest reps and listed kit`, () => {
      let rec = r.startWorkout(r.emptyRecord(), plan, '2027-02-09');
      const seen = new Set();
      while (rec.active) {
        const now = r.currentSet(rec.active), ex = r.exercise(plan, now.lift), figures = r.startingFigures(rec);
        if (!seen.has(now.lift)) expect(figures).toEqual({ reps: ex.repsLow, kit: ex.kit });
        seen.add(now.lift);
        rec = r.logSet(rec, figures, 0);
      }
      expect(seen.size).toBe(r.PLANS[plan].exercises.length);
    });
  }

  test('8. after the first set with no history, carry on from the set just logged', () => {
    let rec = r.startWorkout(r.emptyRecord(), 'A', '2027-02-09');
    rec = r.logSet(rec, { reps: 11, kit: '20 kg' }, 0);
    rec = logAll(rec, 1);
    expect(r.currentSet(rec.active)).toMatchObject({ lift: 'raised-split-squat', set: 2 });
    expect(r.startingFigures(rec)).toEqual({ reps: 11, kit: '20 kg' });
  });

  test('9. floor press-ups never change the starting figures for workout A press-ups', () => {
    const before = record({ workouts: { '2027-02-01': logged('A', 14) } });
    const after = record({ workouts: { ...before.workouts, '2027-02-03': logged('F', 33) } });
    for (const rec of [before, after]) {
      let now = r.startWorkout(rec, 'A', '2027-02-05');
      now = logAll(now, 8);
      expect(r.currentSet(now.active).lift).toBe('press-up');
      expect(r.startingFigures(now).reps).toBe(14);
    }
    // With only a Floor session behind it, A still counts as having no history.
    let fresh = r.startWorkout(record({ workouts: { '2027-02-03': logged('F', 33) } }), 'A', '2027-02-05');
    fresh = logAll(fresh, 8);
    expect(r.startingFigures(fresh).reps).toBe(8);
  });

  test('starting figures use the same set last time, then the last set that exists, and skip hand-marked days', () => {
    const last = logged('A');
    const reps = [15, 13, 12];
    last.sets = last.sets.filter(s => s.lift !== 'raised-split-squat' || s.set < 4)
      .map(s => s.lift === 'raised-split-squat' ? { ...s, reps: reps[s.set - 1] } : s);
    let rec = r.startWorkout(record({ workouts: { '2027-02-01': last, '2027-02-03': byHand('A') } }), 'A', '2027-02-05');
    const offered = [];
    for (let i = 0; i < 8; i++) {
      if (r.currentSet(rec.active).lift === 'raised-split-squat') offered.push(r.startingFigures(rec).reps);
      rec = logAll(rec, 1);
    }
    expect(offered).toEqual([15, 13, 12, 12]);
  });

  test('a changed kit carries through the exercise, and an unchanged one follows last time', () => {
    const last = logged('A');
    last.sets = last.sets.map(s => s.lift === 'one-arm-row' && s.set > 2 ? { ...s, kit: '10 kg' } : s);
    const kits = change => {
      let rec = r.startWorkout(record({ workouts: { '2027-02-01': last } }), 'A', '2027-02-05');
      const seen = [];
      while (rec.active && r.currentSet(rec.active).pair === 0) {
        const now = r.currentSet(rec.active), f = r.startingFigures(rec);
        if (now.lift === 'one-arm-row') { if (change[now.set]) f.kit = change[now.set]; seen.push(f.kit); }
        rec = r.logSet(rec, f, 0);
      }
      return seen;
    };
    expect(kits({})).toEqual(['20 kg', '20 kg', '10 kg', '10 kg']);
    expect(kits({ 2: '2 × 10 kg' })).toEqual(['20 kg', '2 × 10 kg', '2 × 10 kg', '2 × 10 kg']);
  });

  test('sets follow the pairs, with 22, 22 and 8 sets and the right rests', () => {
    expect(['A', 'B', 'F'].map(p => r.sequence(p).length)).toEqual([22, 22, 8]);
    expect(r.sequence('A').slice(0, 3).map(s => s.lift)).toEqual(['raised-split-squat', 'one-arm-row', 'raised-split-squat']);
    const rests = plan => {
      let rec = r.startWorkout(record({ settings: { proteinTarget: 130, restAfterPair: 75, unit: 'kg' } }), plan, '2027-02-05');
      const out = [];
      while ((rec = logAll(rec, 1, 1000)).active) {
        expect(rec.active.restEndsAt).toBe(1000 + rec.active.restLength * 1000);
        out.push(rec.active.restLength);
      }
      return out;
    };
    const pairs = [...Array(10)].flatMap(() => [30, 75]);
    expect(rests('A')).toEqual([...pairs, 75]);
    expect(rests('B')).toEqual([...pairs, 75]);
    expect(rests('F')).toEqual(Array(7).fill(30));
  });

  test('the rest works from the clock', () => {
    const active = { restEndsAt: 100000, restLength: 60 };
    expect(r.restState(active, 60000)).toMatchObject({ state: 'resting', seconds: 40 });
    expect(r.restState(active, 100000).state).toBe('over');
    expect(r.restState(active, 0).seconds).toBe(60);
    expect(r.restState({ restEndsAt: null, restLength: 0 }, 0).state).toBe('none');
  });

  test('undo walks back to the start and returns each set’s figures', () => {
    let rec = r.startWorkout(r.emptyRecord(), 'A', '2027-02-05');
    for (let i = 0; i < 12; i++) rec = r.logSet(rec, { reps: i + 1, kit: '10 kg' }, 0);
    for (let i = 12; i > 0; i--) {
      const back = r.undoSet(rec);
      expect(back.figures).toEqual({ reps: i, kit: '10 kg' });
      rec = back.record;
      expect(rec.active.sets).toHaveLength(i - 1);
      expect(rec.active.restEndsAt).toBeNull();
    }
    expect(r.undoSet(rec).figures).toBeNull();
  });

  test('leaving, discarding and finishing early', () => {
    const begun = r.startWorkout(r.emptyRecord(), 'B', '2027-02-05');
    expect(r.leaveWorkout(begun).active).toBeNull();
    expect(r.finishEarly(begun)).toBe(begun);
    const part = logAll(begun, 5);
    expect(r.leaveWorkout(part)).toBe(part);
    expect(r.discardWorkout(part)).toMatchObject({ active: null, workouts: {} });
    const saved = r.finishEarly(part);
    expect(saved.active).toBeNull();
    expect(saved.workouts['2027-02-05'].sets).toHaveLength(5);
  });

  test('rules never change the record they are given', () => {
    const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
    let rec = freeze(r.startWorkout(freeze(record({ workouts: { '2027-02-01': logged('A') }, runs: { '2027-02-01': 20 } })), 'B', '2027-02-05'));
    rec = freeze(logAll(rec, 3));
    for (const change of [x => r.undoSet(x), x => r.fixReps(x, '2027-02-01', 0, 9), x => r.deleteWorkout(x, '2027-02-01'),
      x => r.markDay(x, '2027-02-02', 'A', '2027-02-05'), x => r.toggleRun(x, '2027-02-01', '2027-02-05'), x => r.stepRun(x, '2027-02-01', 1),
      x => r.addProtein(x, '2027-02-05', 10), x => r.undoProtein(x, '2027-02-05'), x => r.saveWeight(x, '2027-02-05', 80),
      x => r.stepTarget(x, 1), x => r.skipRest(x), x => r.finishEarly(x)]) expect(() => change(rec)).not.toThrow();
  });
});

test.describe('record', () => {
  test('10. after A then Floor comes B, and after a hand-marked B comes A', () => {
    expect(r.nextPlan(r.emptyRecord())).toBe('A');
    expect(r.nextPlan(record({ workouts: { '2027-02-01': byHand('F') } }))).toBe('A');
    expect(r.nextPlan(record({ workouts: { '2027-02-03': logged('F'), '2027-02-01': logged('A') } }))).toBe('B');
    expect(r.nextPlan(record({ workouts: { '2027-02-03': byHand('B'), '2027-02-01': logged('A') } }))).toBe('A');
    // By date, not by the order they were entered.
    expect(r.nextPlan(record({ workouts: { '2027-02-03': logged('A'), '2027-02-01': byHand('B') } }))).toBe('B');
  });

  test('11. muscle totals for one full A and one full B match a hand calculation', () => {
    const byHandTotals = {
      chest: 7,         // A press-up 3; B floor press 4
      shoulders: 9.5,   // A press-up 3/2; B overhead press 3, lateral raise 3, floor press 4/2
      back: 8.5,        // A row 4, deadlift 3/2; B bent-over row 3
      biceps: 6.5,      // A curl 3, row 4/2; B bent-over row 3/2
      triceps: 8,       // A extension 3, press-up 3/2; B floor press 4/2, overhead press 3/2
      core: 3.5,        // A crunch 2, press-up 3/2
      quads: 7,         // A split squat 4; B goblet squat 3
      glutes: 9,        // A split squat 4/2, deadlift 3/2; B hip thrust 4, goblet squat 3/2
      hamstrings: 5,    // A deadlift 3; B hip thrust 4/2
      calves: 2,        // B calf raise 2
    };
    const week = { '2027-02-01': logged('A'), '2027-02-03': logged('B') };
    expect(r.weekSets(record({ workouts: week }), '2027-02-07')).toEqual(byHandTotals);
    expect(r.weekSets(record({ workouts: { '2027-02-01': byHand('A'), '2027-02-03': byHand('B') } }), '2027-02-01')).toEqual(byHandTotals);
    // Runs, and days either side of the week, add nothing.
    const around = { ...week, '2027-01-31': logged('A'), '2027-02-08': logged('B') };
    expect(r.weekSets(record({ workouts: around, runs: { '2027-02-02': 30 } }), '2027-02-04')).toEqual(byHandTotals);
  });

  test('the summary compares only sets done both times', () => {
    const last = { '2027-02-01': logged('A', 10) };
    const full = logged('A', 10);
    full.sets[0].reps = 13;                                   // split squat, set 1
    full.sets[1].reps = 9;                                    // row, set 1
    const of = (workouts, date = '2027-02-05') => r.doneSummary(record({ workouts }), date);
    const all = of({ ...last, '2027-02-05': full });
    expect(all.rows).toHaveLength(7);
    expect(all.rows.slice(0, 3)).toEqual([
      { name: 'Raised split squat', reps: 43, change: 3 }, { name: 'One-arm row', reps: 39, change: -1 }, { name: 'Press-up', reps: 30, change: 0 },
    ]);
    expect(all.change).toBe(2);
    // Cut short: three sets, two exercises, still a fair comparison.
    const part = of({ ...last, '2027-02-05': { plan: 'A', sets: full.sets.slice(0, 3) } });
    expect(part).toEqual({ rows: [{ name: 'Raised split squat', reps: 23, change: 3 }, { name: 'One-arm row', reps: 9, change: -1 }], change: 2 });
    // And the other way round, after a short session last time.
    expect(of({ '2027-02-01': { plan: 'A', sets: last['2027-02-01'].sets.slice(0, 1) }, '2027-02-05': full }))
      .toMatchObject({ change: 3, rows: [{ reps: 43, change: 3 }, { change: null }, {}, {}, {}, {}, {}] });
    expect(of({ '2027-02-05': full }).change).toBeNull();
  });

  test('correcting the kit carries to later sets of that exercise only, and is offered next time', () => {
    const before = record({ workouts: { '2027-02-01': logged('A', 10) } });
    const was = before.workouts['2027-02-01'].sets, lift = was[0].lift;
    const second = r.fixKit(before, '2027-02-01', was.findIndex(s => s.lift === lift && s.set === 2), '20 kg');
    expect(second.workouts['2027-02-01'].sets).toEqual(was.map(s => s.lift === lift && s.set >= 2 ? { ...s, kit: '20 kg' } : s));
    const after = r.fixKit(before, '2027-02-01', 0, '20 kg');
    expect(after.workouts['2027-02-01'].sets).toEqual(was.map(s => s.lift === lift ? { ...s, kit: '20 kg' } : s));
    expect(before.workouts['2027-02-01'].sets[0].kit).not.toBe('20 kg');
    expect(r.startingFigures(r.startWorkout({ ...after, workouts: { ...after.workouts, '2027-02-03': { plan: 'B', sets: [] } } }, 'A', '2027-02-05')).kit).toBe('20 kg');
  });

  test('a backup holds the whole record and its own date, and comes back identical', () => {
    const rec = record({ workouts: { '2027-02-01': logged('A', 10) }, runs: { '2027-02-01': 25 }, weights: { '2027-02-01': 80.4 }, protein: { '2027-02-01': [40, 10] },
      active: { plan: 'B', date: '2027-02-03', sets: [], restEndsAt: null, restLength: 0 } });
    const { name, text } = r.makeBackup(rec, '2027-02-03');
    expect(name).toBe('sinew-backup-2027-02-03.json');
    expect(r.readBackup(text)).toEqual({ ...rec, lastBackup: '2027-02-03' });
  });

  test('17. nothing but a sound backup is read', () => {
    const sets = logged('A', 10).sets;
    const open = s => ({ active: { plan: 'A', date: '2027-02-01', sets: s, restEndsAt: null, restLength: 0 } });
    const text = parts => JSON.stringify(record(parts));
    expect(r.readBackup(text(open(sets.slice(0, 21))))).not.toBeNull();
    for (const [why, bad] of Object.entries({
      'cut short': text({}).slice(0, -9), empty: '', 'not JSON': 'hello', 'random JSON': '{"hello":[1,2,3]}', 'a list': '[]', null: 'null',
      'later version': text({ version: 2 }), 'no version': text({ version: undefined }),
      'bad date': text({ runs: { '2027-02-30': 20 } }), 'bad weight': text({ weights: { '2027-02-01': '80' } }),
      'unknown exercise': text({ workouts: { '2027-02-01': { plan: 'A', sets: [{ ...sets[0], lift: 'somersault' }] } } }),
      'exercise from another plan': text({ workouts: { '2027-02-01': { plan: 'F', sets: [sets[0]] } } }),
      'open workout already full': text(open(sets)), 'open workout out of order': text(open([sets[1]])),
    })) expect(r.readBackup(bad), why).toBeNull();
  });

  test('when the last backup was', () => {
    const said = (lastBackup, today = '2027-02-10') => r.backupAge(record({ lastBackup }), today);
    expect([said(null), said('2027-02-10'), said('2027-02-09'), said('2027-01-29'), said('2027-02-11')])
      .toEqual(['Not backed up yet', 'Last saved today', 'Last saved yesterday', 'Last saved 12 days ago', 'Last saved today']);
  });

  test('sets count towards the map as they are logged', () => {
    const rec = logAll(r.startWorkout(r.emptyRecord(), 'A', '2027-02-01'), 2);
    expect(r.weekSets(rec, '2027-02-01')).toMatchObject({ quads: 1, glutes: 0.5, back: 1, biceps: 0.5, chest: 0 });
    expect(r.weekSets(rec, '2027-02-08')).toMatchObject({ quads: 0 });
  });

  test('map colours and wording', () => {
    expect([0, 0.5, 5.5, 6, 9.5, 10].map(r.mapLevel)).toEqual([0, 1, 1, 2, 2, 3]);
    expect(r.dueLine(r.emptyRecord(), '2027-02-01')).toBe('Your map fills in as you train');
    const line = workouts => r.dueLine(record({ workouts }), '2027-02-07');
    expect(line({ '2027-01-20': byHand('A') })).toBe('Most muscles are due this week');
    expect(line({ '2027-02-01': byHand('A'), '2027-02-03': byHand('B') })).toBe('Core and hamstrings are due');
    expect(line({ '2027-02-01': byHand('B'), '2027-02-03': byHand('A'), '2027-02-05': byHand('B') })).toBe('Core is due');
    expect(line({ '2027-02-01': byHand('A'), '2027-02-03': byHand('B'), '2027-02-05': byHand('A') })).toBe('Calves are due');
    expect(line({ '2027-02-01': byHand('A'), '2027-02-02': byHand('B'), '2027-02-03': byHand('A'), '2027-02-04': byHand('B') })).toBe('Every main muscle is covered this week');
    const label = r.mapLabel(r.weekSets(r.emptyRecord(), '2027-02-01'));
    for (const m of r.MUSCLES) expect(label).toContain(`${m} 0`);
  });

  test('a day holds a workout and a run, and marking has limits', () => {
    const today = '2027-02-05';
    let rec = r.markDay(r.emptyRecord(), '2027-02-04', 'A', today);
    rec = r.toggleRun(rec, '2027-02-04', today);
    expect(r.toggleRun(rec, '2027-02-04', today)).toMatchObject({ runs: {}, workouts: { '2027-02-04': { plan: 'A' } } });
    expect(r.markDay(rec, '2027-02-04', null, today)).toMatchObject({ runs: { '2027-02-04': 0 }, workouts: {} });
    expect(r.markDay(rec, '2027-02-06', 'A', today)).toBe(rec);
    expect(r.toggleRun(rec, '2027-02-06', today)).toBe(rec);
    const busy = logAll(r.startWorkout(rec, 'B', today), 1);
    expect(r.markDay(busy, today, 'A', today)).toBe(busy);
    const full = record({ workouts: { '2027-02-04': logged('A') } });
    expect(r.markDay(full, '2027-02-04', null, today)).toBe(full);
  });

  test('run minutes', () => {
    let rec = r.toggleRun(r.emptyRecord(), '2027-02-04', '2027-02-05');
    const seen = [1, 1, -1, -1, -1, -1, -1, -1].map(d => (rec = r.stepRun(rec, '2027-02-04', d)).runs['2027-02-04']);
    expect(seen).toEqual([20, 25, 20, 15, 10, 5, 0, 0]);
    for (let i = 0; i < 80; i++) rec = r.stepRun(rec, '2027-02-04', 1);
    expect(rec.runs['2027-02-04']).toBe(300);
  });

  test('month line wording', () => {
    const rec = record({ workouts: { '2027-02-04': byHand('A'), '2027-03-01': byHand('B') }, runs: { '2027-02-01': 0, '2027-02-02': 5 } });
    expect(r.monthLine(rec, '2027-02')).toBe('1 workout, 2 runs');
    expect(r.monthLine(rec, '2027-03')).toBe('1 workout, 0 runs');
  });

  test('protein starts again each day', () => {
    let rec = r.addProtein(r.addProtein(r.emptyRecord(), '2027-02-04', 40), '2027-02-04', 25);
    expect(r.proteinTotal(rec, '2027-02-04')).toBe(65);
    expect(r.proteinTotal(rec, '2027-02-05')).toBe(0);
    rec = r.undoProtein(rec, '2027-02-04');
    expect(rec.protein).toEqual({ '2027-02-04': [40] });
    expect(r.undoProtein(rec, '2027-02-05').protein).toEqual(rec.protein);
    for (let i = 0; i < 60; i++) rec = r.stepTarget(rec, 1);
    expect(rec.settings.proteinTarget).toBe(250);
    for (let i = 0; i < 60; i++) rec = r.stepTarget(rec, -1);
    expect(rec.settings.proteinTarget).toBe(40);
  });
});

test.describe('14. weigh-in advice', () => {
  const advise = (weights, unit = 'kg') => r.weightAdvice(record({ weights, settings: { proteinTarget: 130, restAfterPair: 60, unit } }));
  const over21 = (from, to) => advise({ '2027-02-01': from, '2027-02-22': to });

  test('falling, flat, steady and fast', () => {
    expect(over21(80, 79.3)).toEqual({ heading: 'Down 0.7 kg in three weeks', advice: 'Add about 300 kcal a day. If it keeps falling while you eat more, see your GP.' });
    expect(over21(80, 80)).toEqual({ heading: 'Flat for three weeks', advice: 'Add about 200 kcal a day, such as a large glass of whole milk.' });
    expect(over21(80, 80.8)).toEqual({ heading: 'On track', advice: 'You’re up 0.8 kg in three weeks. Keep eating as you are.' });
    expect(over21(80, 82)).toEqual({ heading: 'Rising fast', advice: 'Take off about 200 kcal a day so more of it is muscle.' });
  });

  test('the exact limits, from many starting weights', () => {
    for (let tenths = 300; tenths <= 2480; tenths++) {
      const heading = change => over21(tenths / 10, (tenths + change) / 10).heading;
      if (tenths > 302) expect(heading(-2)).toBe('Down 0.2 kg in three weeks');
      expect(heading(-1)).toBe('Flat for three weeks');
      expect(heading(1)).toBe('Flat for three weeks');
      expect(heading(2)).toBe('On track');
      expect(heading(15)).toBe('On track');
      expect(heading(16)).toBe('Rising fast');
    }
  });

  test('irregular gaps are scaled to 21 days, from the most recent weight old enough', () => {
    // 1.0 kg over 28 days is 0.75 kg over 21.
    const rec = record({ weights: { '2027-01-01': 60, '2027-02-01': 80, '2027-02-20': 99, '2027-03-01': 81 } });
    expect(r.threeWeekChange(rec)).toBe(75);
    // Rounded to two decimals before comparing: 2.0 kg over 28 days is 1.50, and 0.3 kg over 32 days is 0.20.
    expect(advise({ '2027-02-01': 80, '2027-03-01': 82 }).heading).toBe('On track');
    expect(advise({ '2027-02-01': 80, '2027-03-05': 80.3 }).heading).toBe('On track');
    expect(advise({ '2027-02-01': 80, '2027-03-06': 80.3 }).heading).toBe('Flat for three weeks');
  });

  test('too little data', () => {
    expect(advise({}).heading).toBe('Your starting point');
    expect(advise({ '2027-02-01': 80 }).heading).toBe('Three more weigh-ins');
    expect(advise({ '2027-02-01': 80, '2027-02-08': 80 }).heading).toBe('Two more weigh-ins');
    expect(advise({ '2027-02-01': 80, '2027-02-15': 80 })).toEqual({ heading: 'One more weigh-in', advice: 'Then the app can tell whether you’re eating enough.' });
    expect(advise({ '2027-02-01': 80, '2027-02-21': 80 }).heading).toBe('One more weigh-in');
  });

  test('pounds, steps, limits and replacing', () => {
    expect(advise({ '2027-02-01': 80, '2027-02-22': 81 }, 'st').advice).toBe('You’re up 2.2 lb in three weeks. Keep eating as you are.');
    expect(r.weightText(80, 'kg')).toBe('80.0 kg');
    expect(r.weightText(80, 'st')).toBe('12 st 8.5 lb');
    expect(r.stepWeight(80, 'kg', 1)).toBe(80.1);
    expect([r.stepWeight(30, 'kg', -1), r.stepWeight(250, 'st', 1)]).toEqual([30, 250]);
    // Every half pound survives being saved as kilograms to one decimal.
    for (let kg = 31, n = 0; n < 400; n++) {
      const next = r.stepWeight(kg, 'st', 1);
      const lb = r.stones(next)[0] * 14 + r.stones(next)[1], before = r.stones(kg)[0] * 14 + r.stones(kg)[1];
      expect(lb - before).toBe(0.5);
      const saved = r.saveWeight(r.emptyRecord(), '2027-02-01', next).weights['2027-02-01'];
      expect(r.stones(saved)).toEqual(r.stones(next));
      kg = next;
    }
    const twice = r.saveWeight(r.saveWeight(r.emptyRecord(), '2027-02-01', 80), '2027-02-01', 81);
    expect(twice.weights).toEqual({ '2027-02-01': 81 });
    expect(r.weighInDue(twice, '2027-02-07')).toBe(false);
    expect(r.weighInDue(twice, '2027-02-08')).toBe(true);
    expect(r.weighInDue(r.emptyRecord(), '2027-02-08')).toBe(true);
  });
});

test.describe('15. weeks and day counts', () => {
  test('across both clock changes', () => {
    // 28 March 2027 has 23 hours and 31 October 2027 has 25. Both are Sundays.
    for (const [sunday, y, m, d] of [['2027-03-28', 2027, 2, 28], ['2027-10-31', 2027, 9, 31]]) {
      for (const hour of [0, 1, 2, 3, 12, 23]) expect(r.dateKey(at(y, m, d, hour, 30))).toBe(sunday);
      expect(r.weekday(sunday)).toBe(6);
      const monday = r.addDays(sunday, -6), next = r.addDays(sunday, 1);
      expect(r.weekStart(sunday)).toBe(monday);
      expect(r.weekStart(next)).toBe(next);
      expect(r.daysBetween(monday, next)).toBe(7);
      expect(r.daysBetween(sunday, next)).toBe(1);
      const weighed = record({ weights: { [r.addDays(next, -7)]: 80 } });
      expect(r.weighInDue(weighed, sunday)).toBe(false);
      expect(r.weighInDue(weighed, next)).toBe(true);
      const trained = record({ workouts: { [sunday]: byHand('A') } });
      expect(r.weekSets(trained, sunday).quads).toBe(4);
      expect(r.weekSets(trained, next).quads).toBe(0);
    }
  });

  test('across New Year', () => {
    // 1 January 2027 is a Friday, so its week starts in December.
    expect(r.weekStart('2027-01-01')).toBe('2026-12-28');
    expect(r.daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    const rec = record({ workouts: { '2026-12-28': byHand('A'), '2027-01-01': byHand('B') } });
    expect(r.weekSets(rec, '2027-01-03').quads).toBe(7);
    expect(r.nextPlan(rec)).toBe('A');
    expect(r.addMonths('2026-12', 1)).toBe('2027-01');
    expect(r.addMonths('2027-01', -1)).toBe('2026-12');
  });

  test('every day for ten years agrees with the phone’s own calendar', () => {
    let key = '2024-01-01';
    for (let d = at(2024, 0, 1, 12); d.getFullYear() < 2034; d.setDate(d.getDate() + 1), key = r.addDays(key, 1)) {
      expect(r.dateKey(d)).toBe(key);
      expect(r.weekday(key)).toBe((d.getDay() + 6) % 7);
    }
  });

  test('month grids', () => {
    expect(r.monthDays('2027-01')).toMatchObject({ blanks: 4 });
    expect(r.monthDays('2027-02').days).toHaveLength(28);
    expect(r.monthDays('2028-02').days).toHaveLength(29);
    expect(r.monthDays('2027-03').days.at(-1)).toBe('2027-03-31');
  });

  test('a backup is due after 14 days, and notices keep their order', () => {
    const rec = record({ workouts: { '2027-03-20': byHand('A') } });
    expect(r.backupDue(r.emptyRecord(), '2027-04-03')).toBe(false);
    expect(r.backupDue(rec, '2027-04-02')).toBe(false);
    expect(r.backupDue(rec, '2027-04-03')).toBe(true);
    expect(r.backupDue({ ...rec, lastBackup: '2027-03-30' }, '2027-04-03')).toBe(false);
    const all = { damaged: true, saveFailed: true, updateReady: true };
    expect(r.notice(rec, '2027-04-03', all)).toBe('damaged');
    expect(r.notice(rec, '2027-04-03', { ...all, damaged: false })).toBe('save-failed');
    expect(r.notice(rec, '2027-04-03', { updateReady: true })).toBe('new-version');
    expect(r.notice(rec, '2027-04-03')).toBe('backup-due');
    expect(r.notice(rec, '2027-03-21')).toBeNull();
  });
});
