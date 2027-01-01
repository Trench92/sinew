import { test, expect, order, finished, record } from './helpers.js';

const clock = s => `Rest ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const beforeB = { workouts: { '2027-02-05': finished('B'), '2027-02-08': { plan: 'A', sets: [] } } };
const beforeA = { workouts: { '2027-02-05': finished('A'), '2027-02-08': { plan: 'B', sets: [] } } };

for (const [plan, history, start] of [['A', beforeA, 'Start workout A'], ['B', beforeB, 'Start workout B'], ['F', {}, 'Low energy? Ten minutes on the floor']]) {
  test(`2. ${plan} follows the exact order, with the right rests`, async ({ app }) => {
    await app.open(record(history));
    await app.tap(start);
    const sets = order(plan);
    for (const [i, s] of sets.entries()) {
      await expect(app.heading).toHaveText(s.name);
      await expect(app.page.locator('.hd .sub')).toHaveText(`Round ${s.set} of ${s.sets}`);
      await expect(app.page.locator('[data-a=log]')).toHaveText(`Log set ${s.set}`);
      expect(await app.reps()).toBe(plan === 'F' ? s.repsLow : 5 + i);
      await app.log();
      if (i < sets.length - 1) await expect(app.rest).toHaveText(clock(s.rest));
    }
    await expect(app.rest).toHaveCount(0);
    const saved = await app.saved();
    expect(saved.active).toBeNull();
    expect(saved.workouts['2027-02-10'].plan).toBe(plan);
    expect(saved.workouts['2027-02-10'].sets.map(s => [s.lift, s.set])).toEqual(sets.map(s => [s.id, s.set]));
  });
}

test('3. reload after set 5, then resume on set 6 with reps, kit and timer intact', async ({ app }) => {
  const history = finished('A');
  history.sets[5].kit = '10 kg';
  await app.open(record({ workouts: { '2027-02-05': history, '2027-02-08': { plan: 'B', sets: [] } } }));
  await app.tap('Start workout A');
  for (let i = 0; i < 5; i++) await app.log();
  await expect(app.rest).toHaveText('Rest 0:30');
  await app.page.clock.runFor(10000);
  await app.page.reload();
  await app.tap('Resume workout');
  await expect(app.heading).toHaveText('One-arm row');
  await expect(app.page.locator('[data-a=log]')).toHaveText('Log set 3');
  expect(await app.reps()).toBe(10);
  expect(await app.kit()).toBe('10 kg');
  await expect(app.rest).toHaveText('Rest 0:20');
});

test('4. changed reps and kit, and the timer, survive How to do it', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.log();
  for (let i = 0; i < 3; i++) await app.tap('One rep more');
  await app.tap('10 kg');
  await app.tap('How to do it');
  await expect(app.heading).toHaveText('One-arm row');
  await expect(app.page.locator('.cue li')).toHaveCount(3);
  await app.page.clock.runFor(5000);
  await app.page.locator('.ft [data-a=back]').click();
  expect(await app.reps()).toBe(11);
  expect(await app.kit()).toBe('10 kg');
  await expect(app.rest).toHaveText('Rest 0:25');
});

test('5. undo walks from pair 2 back into pair 1, ten times in a row', async ({ app }) => {
  await app.open(record(beforeA));
  await app.tap('Start workout A');
  const sets = order('A'), logged = [];
  for (let i = 0; i < 10; i++) {
    // Move some figures away from last time, so undo has to restore what was logged.
    if (i % 2) await app.tap('One rep more');
    if (i % 3 === 0) await app.tap('2 × 10 kg');
    logged.push([await app.reps(), await app.kit()]);
    await app.log();
  }
  await expect(app.heading).toHaveText('Press-up');
  for (let i = 9; i >= 0; i--) {
    await app.tap('Undo last set');
    await expect(app.heading).toHaveText(sets[i].name);
    await expect(app.page.locator('[data-a=log]')).toHaveText(`Log set ${sets[i].set}`);
    expect([await app.reps(), await app.kit()]).toEqual(logged[i]);
    expect((await app.saved()).active).toMatchObject({ restEndsAt: null });
  }
  expect((await app.saved()).active.sets).toEqual([]);
  await expect(app.page.getByRole('button', { name: 'Undo last set' })).toHaveCount(0);
});

test('6. the rest timer works from the clock', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.log();
  await app.log();
  await expect(app.rest).toHaveText('Rest 1:00');
  // A jump, as when the phone has been locked.
  await app.page.clock.fastForward(20000);
  await expect(app.rest).toHaveText('Rest 0:40');
  await app.page.clock.fastForward(50000);
  await expect(app.rest).toHaveText('Rest over');
  await expect(app.page.locator('#say')).toHaveText('Rest over');
  await app.page.reload();
  await app.tap('Resume workout');
  await expect(app.rest).toHaveText('Rest over');
  // It never blocks the next set, and logging early restarts it.
  await app.log();
  await expect(app.rest).toHaveText('Rest 0:30');
  await app.page.clock.runFor(5000);
  await app.log();
  await expect(app.rest).toHaveText('Rest 1:00');
  await app.tap('Skip rest');
  await expect(app.rest).toHaveText('Ready when you are');
});

test('holding a button repeats it, and letting go does not count twice', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  const more = app.page.getByRole('button', { name: 'One rep more' });
  await more.click();
  expect(await app.reps()).toBe(9);
  await more.hover();
  await app.page.mouse.down();
  await app.page.clock.runFor(399);
  expect(await app.reps()).toBe(9);
  await app.page.clock.runFor(1 + 120 * 3);
  expect(await app.reps()).toBe(13);
  await app.page.mouse.up();
  await app.page.clock.runFor(1000);
  expect(await app.reps()).toBe(13);
  await more.click();
  expect(await app.reps()).toBe(14);
  // Hiding the app stops it.
  await more.hover();
  await app.page.mouse.down();
  await app.page.clock.runFor(400);
  await app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await app.page.clock.runFor(1000);
  expect(await app.reps()).toBe(15);
  await app.page.mouse.up();
  // It stops at the limits.
  await app.page.getByRole('button', { name: 'One rep fewer' }).hover();
  await app.page.mouse.down();
  await app.page.clock.runFor(4000);
  await app.page.mouse.up();
  expect(await app.reps()).toBe(1);
});

test('leaving before any set clears the workout, and after a set keeps it', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.tap('Leave workout');
  expect((await app.saved()).active).toBeNull();
  await app.tap('Start workout A');
  await app.log();
  await app.tap('Leave workout');
  await app.tap('Resume workout');
  await expect(app.heading).toHaveText('One-arm row');
});

test('the screen stays on during a workout, and is asked for again on return', async ({ app }) => {
  await app.page.addInitScript(() => {
    window.calls = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      calls.push('on');
      return { released: false, async release() { this.released = true; calls.push('off'); } };
    } } });
  });
  const calls = () => app.page.evaluate(() => window.calls);
  const returning = () => app.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await app.open();
  expect(await calls()).toEqual([]);
  await app.tap('Start workout A');
  await app.log();
  await app.tap('How to do it');
  await returning();
  expect(await calls()).toEqual(['on']);
  // The phone drops the lock when the app is hidden.
  await app.page.evaluate(() => {
    const ask = navigator.wakeLock.request;
    navigator.wakeLock.request = async () => { const l = await ask(); window.held = l; return l; };
  });
  await app.page.locator('.ft [data-a=back]').click();
  await app.tap('Leave workout');
  expect(await calls()).toEqual(['on', 'off']);
  await app.tap('Resume workout');
  await app.page.evaluate(() => { held.released = true; });
  await returning();
  expect(await calls()).toEqual(['on', 'off', 'on', 'on']);
});

test('a phone that refuses to stay on, or to promise storage, changes nothing', async ({ app }) => {
  await app.page.addInitScript(() => {
    window.asked = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { throw new Error('no'); } } });
    Object.defineProperty(navigator, 'storage', { value: { persist: async () => { window.asked++; throw new Error('no'); } } });
  });
  await app.open();
  await app.tap('Low energy? Ten minutes on the floor');
  for (let i = 0; i < 8; i++) { expect(await app.page.evaluate(() => asked)).toBe(0); await app.log(); }
  expect(await app.page.evaluate(() => asked)).toBe(1);
  expect((await app.saved()).workouts['2027-02-10'].sets).toHaveLength(8);
});

test('focus stays on the same control, or moves to the main button', async ({ app }) => {
  await app.open();
  await app.page.getByRole('button', { name: 'Start workout A' }).focus();
  await app.page.keyboard.press('Enter');
  await expect(app.page.locator('[data-a=log]')).toBeFocused();
  await app.page.keyboard.press('Enter');
  await expect(app.page.locator('[data-a=log]')).toBeFocused();
  await app.page.getByRole('button', { name: 'One rep more' }).focus();
  await app.page.keyboard.press('Enter');
  expect(await app.reps()).toBe(9);
  await expect(app.page.getByRole('button', { name: 'One rep more' })).toBeFocused();
  await app.page.getByRole('button', { name: 'Skip rest' }).focus();
  await app.page.keyboard.press('Enter');
  await expect(app.page.locator('[data-a=log]')).toBeFocused();
});

test('How to do it moves, and shows two still drawings with Reduce Motion', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.tap('How to do it');
  const figure = app.page.locator('.fg').first();
  await app.page.clock.runFor(100);
  const before = await figure.innerHTML();
  await app.page.clock.runFor(900);
  expect(await figure.innerHTML()).not.toBe(before);
  await app.page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(app.page.locator('.mv')).toHaveCount(2);
  const still = await figure.innerHTML();
  await app.page.clock.runFor(900);
  expect(await figure.innerHTML()).toBe(still);
});

test('How to do it shows the kit and rep range', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.tap('How to do it');
  await expect(app.page.locator('.sc .sub')).toHaveText('Two 10 kg dumbbells. 8 to 15 reps each leg');
  await app.page.locator('.ft [data-a=back]').click();
  for (let i = 0; i < 8; i++) await app.log();
  await app.tap('How to do it');
  await expect(app.page.locator('.sc .sub')).toHaveText('Hands on the two dumbbells. 8 to 20 reps');
});
