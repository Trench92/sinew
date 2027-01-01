import { test, expect, order, finished, record } from './helpers.js';

const line = app => app.page.locator('.line');
const map = app => app.page.locator('.body [role=img]').first();
const before = plan => ({ '2027-02-05': finished(plan), '2027-02-08': { plan: plan === 'A' ? 'B' : 'A', sets: [] } });

for (const plan of ['A', 'B']) {
  test(`1. workout ${plan} takes exactly 24 taps from Today back to Today`, async ({ app }) => {
    await app.open(record({ workouts: before(plan) }));
    let taps = 0;
    const tap = async () => { await app.page.locator('.go').click(); taps++; };
    await expect(app.page.locator('.go')).toHaveText(`Start workout ${plan}`);
    await tap();
    while (!(await app.heading.textContent()).endsWith(', done')) await tap();
    await expect(app.page.locator('.nudge')).toHaveText('You matched last time exactly.');
    await tap();
    await expect(app.heading).toHaveText('Wednesday');
    expect(taps).toBe(24);
    expect((await app.saved()).workouts['2027-02-10'].sets).toEqual(finished(plan).sets);
  });
}

test('Today shows the date, the map and the next workout', async ({ app }) => {
  await app.open();
  await expect(app.heading).toHaveText('Wednesday');
  await expect(app.page.locator('.hd .sub')).toHaveText('10 February');
  await expect(line(app)).toHaveText('Your map fills in as you train');
  await expect(app.page.locator('.go')).toHaveText('Start workout A');
  await app.tap('Start workout A');
  await app.log();
  await app.tap('Leave workout');
  await expect(map(app)).toHaveAttribute('aria-label', /quads 1, glutes 0.5,/);
});

test('discarding asks first, and can be refused', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.log();
  await app.tap('Leave workout');
  await app.tap('Discard it');
  await expect(app.page.locator('.go')).toHaveText('Discard 1 logged set');
  await app.tap('Keep workout');
  await app.tap('Resume workout');
  for (let i = 0; i < 4; i++) await app.log();
  await app.tap('Leave workout');
  await app.tap('Discard it');
  expect((await app.saved()).active.sets).toHaveLength(5);
  await app.tap('Discard 5 logged sets');
  expect((await app.saved()).active).toBeNull();
  await expect(app.page.locator('.go')).toHaveText('Start workout A');
});

test('Finish here asks, then saves the sets done so far and moves on to the other workout', async ({ app }) => {
  await app.open(record({ workouts: before('A') }));
  await app.tap('Start workout A');
  await app.tap('One rep more');
  for (let i = 0; i < 5; i++) await app.log();
  await app.tap('Leave workout');
  await app.tap('Finish here');
  await expect(app.page.locator('.go')).toHaveText('Finish with 5 sets');
  await app.tap('Keep workout');
  await expect(app.page.locator('.go')).toHaveText('Resume workout');
  await app.tap('Finish here');
  await app.tap('Finish with 5 sets');
  await expect(app.heading).toHaveText('Workout A, done');
  await expect(app.page.locator('.box .row')).toHaveText([/Raised split squat.*22 reps.*up 1/, /One-arm row.*14 reps.*level/]);
  await expect(app.page.locator('.nudge')).toHaveText('1 more rep than last time.');
  const saved = await app.saved();
  expect(saved.active).toBeNull();
  expect(saved.workouts['2027-02-10'].sets).toHaveLength(5);
  await app.tap('Done');
  await expect(line(app)).toHaveText('Done for today. Workout B is next.');
});

test('Done compares with last time, and a first session is a baseline', async ({ app }) => {
  await app.open();
  await app.tap('Low energy? Ten minutes on the floor');
  for (let i = 0; i < 8; i++) await app.log();
  await expect(app.heading).toHaveText('Floor session, done');
  await expect(app.page.locator('.nudge')).toHaveText('That’s your baseline. Beat it next time.');
  await expect(map(app)).toHaveAttribute('aria-label', /chest 2,.*quads 2,/);
});

test('Done says so kindly when there were fewer reps', async ({ app }) => {
  await app.open(record({ workouts: before('A') }));
  await app.tap('Start workout A');
  await app.tap('One rep fewer');
  for (let i = 0; i < 22; i++) await app.log();
  await expect(app.page.locator('.box .row').first()).toContainText('down 1');
  await expect(app.page.locator('.nudge')).toHaveText('Logged and counted. It all adds up.');
});

test('a Floor session counts as today’s workout but never changes the order', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-08': { plan: 'A', sets: [] }, '2027-02-10': finished('F') } }));
  await expect(line(app)).toHaveText('Done for today. Workout B is next.');
  await expect(app.page.locator('[data-a^=start]')).toHaveCount(0);
  await app.tap('See it in the calendar');
  await expect(app.heading).toHaveText('February');
  await expect(app.page.locator('.box')).toContainText('Floor session, 8 sets logged.');
});

test('a workout finished after midnight leaves the new day free', async ({ app }) => {
  await app.open(record({ workouts: before('A') }), new Date('2027-02-10T23:50:00Z'));
  await app.tap('Start workout A');
  for (let i = 0; i < 21; i++) await app.log();
  await app.page.clock.fastForward(30 * 60000);
  await app.log();
  // Done shows the week the workout belongs to, and compares with the session before it.
  await expect(app.page.locator('.nudge')).toHaveText('You matched last time exactly.');
  await app.tap('Done');
  await expect(app.heading).toHaveText('Thursday');
  await expect(app.page.locator('.go')).toHaveText('Start workout B');
  expect(Object.keys((await app.saved()).workouts)).toContain('2027-02-10');
});

test('the date moves on by itself when left open overnight', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-10': { plan: 'A', sets: [] } } }), new Date('2027-02-10T23:50:00Z'));
  await expect(line(app)).toHaveText('Done for today. Workout B is next.');
  await app.page.clock.runFor(11 * 60000);
  await expect(app.heading).toHaveText('Thursday');
  await expect(app.page.locator('.go')).toHaveText('Start workout B');
});

test('13. Fix a set changes the saved figure and the next session’s starting figure', async ({ app }) => {
  const sets = order('A'), index = sets.findIndex(s => s.id === 'one-arm-row' && s.set === 4);
  await app.open(record({ workouts: { '2027-02-05': finished('A'), '2027-02-10': finished('A') } }));
  await app.tap('See it in the calendar');
  await app.tap('Fix a set');
  await expect(app.page.locator('.hd + .sub')).toHaveText('Workout A, 10 February');
  await app.tap(`One-arm row, set 4, ${5 + index} reps`);
  await app.tap('One rep more');
  await app.tap('One rep more');
  await app.tap('One rep more');
  expect((await app.saved()).workouts['2027-02-10'].sets[index].reps).toBe(8 + index);
  await expect(app.page.getByRole('button', { name: `One-arm row, set 4, ${8 + index} reps` })).toHaveAttribute('aria-pressed', 'true');
  await app.page.locator('.ft .go').click();
  await expect(app.heading).toHaveText('February');
  // The map counts sets, not reps, so a corrected figure leaves it agreeing with the record.
  await app.tap('Today');
  await expect(map(app)).toHaveAttribute('aria-label', /quads 4,/);
  // Two days later, after a B, the corrected figure is offered.
  await app.page.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem('sinew'));
    rec.workouts['2027-02-11'] = { plan: 'B', sets: [] };
    localStorage.setItem('sinew', JSON.stringify(rec));
  });
  await app.page.clock.fastForward(48 * 3600000);
  await app.page.reload();
  await app.tap('Start workout A');
  for (let i = 0; i < index; i++) await app.log();
  expect(await app.reps()).toBe(8 + index);
});

test('Fix a set corrects the kit from that set on, for that exercise', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-10': finished('A') } }));
  await app.tap('See it in the calendar');
  await app.tap('Fix a set');
  const was = (await app.saved()).workouts['2027-02-10'].sets;
  expect(await app.kit()).toBe(was[0].kit);
  await app.tap('20 kg');
  expect(await app.kit()).toBe('20 kg');
  expect((await app.saved()).workouts['2027-02-10'].sets).toEqual(was.map(s => s.lift === was[0].lift ? { ...s, kit: '20 kg' } : s));
  await app.page.locator('.es button').nth(1).click();
  expect(await app.kit()).toBe('20 kg');
  await app.page.getByRole('button', { name: /^Press-up, set 1/ }).click();
  expect(await app.kit()).toBe(was.find(s => s.lift === 'press-up').kit);
});

test('fixing a set from Done updates Done and goes back to it', async ({ app }) => {
  await app.open(record({ workouts: before('A') }));
  await app.tap('Start workout A');
  for (let i = 0; i < 22; i++) await app.log();
  await app.tap('Fix a set');
  await app.tap('One rep more');
  await app.tap('One rep more');
  await app.page.locator('.ft .go').click();
  await expect(app.heading).toHaveText('Workout A, done');
  await expect(app.page.locator('.nudge')).toHaveText('2 more reps than last time.');
});

test('holding works on Fix a set too', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-10': finished('A', 10) } }));
  await app.tap('See it in the calendar');
  await app.tap('Fix a set');
  await app.page.getByRole('button', { name: 'One rep more' }).hover();
  await app.page.mouse.down();
  await app.page.clock.runFor(400 + 240);
  await app.page.mouse.up();
  expect((await app.saved()).workouts['2027-02-10'].sets[0].reps).toBe(13);
});

test('Progress counts logged workouts and stops at six', async ({ app }) => {
  const many = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2027-01-${10 + i}`, finished(i % 2 ? 'B' : 'A')]));
  await app.open(record({ workouts: { ...many(2), '2027-02-01': { plan: 'A', sets: [] } } }));
  await app.tap('Progress');
  await expect(app.page.locator('.sc')).toHaveText(/2 of 6\s*workouts logged\. Your charts arrive after six\./);
  await app.page.evaluate(w => localStorage.setItem('sinew', JSON.stringify({ ...JSON.parse(localStorage.getItem('sinew')), workouts: w })), many(8));
  await app.page.reload();
  await app.tap('Progress');
  await expect(app.page.locator('.sc')).toContainText('6 of 6');
});

for (const [reducedMotion, moving] of [['no-preference', true], ['reduce', false]]) {
  test(`the muscles ${moving ? 'fill' : 'do not move'} on Done with motion set to ${reducedMotion}`, async ({ app }) => {
    await app.page.emulateMedia({ reducedMotion });
    await app.open();
    await app.tap('Start workout A');
    await app.log();
    await app.tap('Leave workout');
    await app.tap('Finish here');
    const running = await app.page.evaluate(() => {
      document.querySelector('[data-a=finish]').click();
      return document.querySelector('.map').getAnimations({ subtree: true }).length;
    });
    expect(running > 0).toBe(moving);
  });
}
