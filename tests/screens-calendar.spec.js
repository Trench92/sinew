import { test, expect, finished, record } from './helpers.js';

const day = (app, name) => app.page.getByRole('button', { name: new RegExp(`^${name},`) });
const box = app => app.page.locator('.box');
const count = app => app.page.locator('.count');
const A = { plan: 'A', sets: [] }, B = { plan: 'B', sets: [] };

test('12. a day holds a workout and a run, and removing either keeps the other', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-08': finished('A') }, runs: { '2027-02-08': 25 } }));
  await app.tap('Calendar');
  await day(app, 'Monday 8 February').click();
  await expect(day(app, 'Monday 8 February')).toHaveAccessibleName('Monday 8 February, Workout A, and a run');
  await app.tap('Run');
  expect(await app.saved()).toMatchObject({ runs: {}, workouts: { '2027-02-08': { plan: 'A' } } });
  await app.tap('Run');
  await app.tap('Delete');
  await app.tap('Keep it');
  await app.tap('Delete');
  expect(Object.keys((await app.saved()).workouts)).toHaveLength(1);
  await app.tap('Delete for good');
  expect(await app.saved()).toMatchObject({ workouts: {}, runs: { '2027-02-08': 0 } });
  await expect(box(app)).toContainText('No workout logged.');
});

test('deleting a workout empties the map', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-08': finished('A') } }));
  const map = app.page.locator('.body [role=img]').first();
  await expect(map).toHaveAttribute('aria-label', /chest 3,/);
  await app.tap('Calendar');
  await day(app, 'Monday 8 February').click();
  await app.tap('Delete');
  await app.tap('Delete for good');
  await app.tap('Today');
  await expect(map).toHaveAttribute('aria-label', /chest 0,/);
});

test('past days and today can be marked, and Rest clears the mark', async ({ app }) => {
  await app.open();
  await app.tap('Calendar');
  await expect(box(app)).toContainText('Wednesday 10');
  await expect(box(app)).toContainText('Nothing logged yet today.');
  await day(app, 'Tuesday 2 February').click();
  await expect(app.page.getByRole('button', { name: 'Rest', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const [name, text, plan] of [['A', 'Workout A', 'A'], ['B', 'Workout B', 'B'], ['Floor', 'Floor session', 'F']]) {
    await app.tap(name);
    await expect(box(app)).toContainText(`${text}, marked by hand.`);
    expect((await app.saved()).workouts).toEqual({ '2027-02-02': { plan, sets: [] } });
  }
  await expect(count(app)).toHaveText('1 workout, 0 runs');
  await app.tap('Rest');
  expect((await app.saved()).workouts).toEqual({});
});

test('future days cannot be marked', async ({ app }) => {
  await app.open();
  await app.tap('Calendar');
  await day(app, 'Thursday 11 February').click();
  await expect(box(app)).toContainText('This day is still to come.');
  await expect(box(app).getByRole('button')).toHaveCount(0);
});

test('a workout in progress blocks marking its own date, but not a run', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.log();
  await app.tap('Leave workout');
  await app.tap('Calendar');
  await expect(box(app)).toContainText('Workout A, in progress.');
  await expect(box(app).getByRole('button')).toHaveText(['Run']);
  await app.tap('Run');
  expect((await app.saved()).runs).toEqual({ '2027-02-10': 0 });
});

test('run minutes start at 20 and move in fives', async ({ app }) => {
  await app.open();
  await app.tap('Calendar');
  await app.tap('Run');
  await expect(box(app)).toContainText('No time');
  await app.tap('More minutes');
  await expect(box(app)).toContainText('20 min');
  await app.tap('More minutes');
  await expect(box(app)).toContainText('25 min');
  for (let i = 0; i < 5; i++) await app.tap('Fewer minutes');
  await expect(box(app)).toContainText('No time');
  expect((await app.saved()).runs).toEqual({ '2027-02-10': 0 });
});

test('months move back and forward, up to the current month', async ({ app }) => {
  await app.open(record({ workouts: { '2026-12-30': A, '2027-01-04': B, '2027-01-06': A }, runs: { '2027-01-05': 20 } }));
  await app.tap('Calendar');
  await expect(app.page.getByRole('button', { name: 'Next month' })).toBeDisabled();
  await app.tap('Previous month');
  await expect(app.heading).toHaveText('January');
  await expect(count(app)).toHaveText('2 workouts, 1 run');
  await expect(app.page.locator('.day')).toHaveCount(31);
  await app.tap('Previous month');
  await expect(app.heading).toHaveText('December 2026');
  await expect(count(app)).toHaveText('1 workout, 0 runs');
  await day(app, 'Wednesday 30 December').click();
  await expect(box(app)).toContainText('Workout A, marked by hand.');
  await app.tap('Next month');
  await app.tap('Next month');
  await expect(app.heading).toHaveText('February');
  await expect(box(app)).toContainText('Wednesday 10');
});

test('weeks start on Monday', async ({ app }) => {
  await app.open(undefined, new Date('2027-05-12T10:00:00Z'));
  await app.tap('Calendar');
  // 1 May 2027 is a Saturday, the sixth column, and the month needs six rows.
  const left = name => day(app, name).evaluate(e => Math.round(e.getBoundingClientRect().left));
  expect(await left('Saturday 1 May')).toBe(await left('Saturday 8 May'));
  expect(await left('Monday 3 May')).toBeLessThan(await left('Tuesday 4 May'));
  const tops = await app.page.locator('.day').evaluateAll(days => new Set(days.map(d => d.getBoundingClientRect().top)).size);
  expect(tops).toBe(6);
});

test('keyboard focus stays on the day that was chosen', async ({ app }) => {
  await app.open();
  await app.tap('Calendar');
  await day(app, 'Tuesday 2 February').focus();
  await app.page.keyboard.press('Enter');
  await expect(day(app, 'Tuesday 2 February')).toBeFocused();
  await app.page.getByRole('button', { name: 'Previous month' }).focus();
  await app.page.keyboard.press('Enter');
  await app.page.getByRole('button', { name: 'Next month' }).focus();
  await app.page.keyboard.press('Enter');
  // That button is now switched off, so focus must land somewhere useful.
  expect(await app.page.evaluate(() => document.activeElement.matches('button:enabled'))).toBe(true);
});
