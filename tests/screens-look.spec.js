import { readFileSync } from 'node:fs';
import { test, expect, finished, misfits, record, scrolls } from './helpers.js';
import { STATES, visitor } from './states.js';

const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

for (const colorScheme of ['light', 'dark']) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
      test(`22. every state fits at ${width} × ${height}`, async ({ app }) => {
        test.setTimeout(60000);
        await app.page.setViewportSize({ width, height });
        const visit = await visitor(app);
        for (const name of Object.keys(STATES)) {
          await visit(name);
          const pinned = /log|how|done$|fix|weigh/.test(name) && !/today|calendar/.test(name);
          expect.soft(await misfits(app.page, pinned), name).toEqual([]);
          if (height > 800) expect.soft(await scrolls(app.page), `${name} scrolls`).toBeLessThanOrEqual(1);
        }
      });
    }

    test('23. every control has a name and axe finds no faults', async ({ app }) => {
      test.setTimeout(90000);
      const visit = await visitor(app);
      await app.page.clock.resume();
      for (const name of Object.keys(STATES)) {
        await visit(name);
        await app.page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity));
        const faults = await app.page.evaluate(async source => {
          if (!window.axe) (0, eval)(source);
          const { violations } = await window.axe.run(document, { resultTypes: ['violations'] });
          return violations.flatMap(v => v.nodes.map(n => `${v.impact} ${v.id}: ${n.target} ${n.failureSummary.split('\\n')[1] ?? ''}`));
        }, axe);
        expect.soft(faults, name).toEqual([]);
      }
    });
  });
}

// An iPhone's status bar and home indicator, which a desktop browser does not have.
for (const [name, width, height, top, bottom] of [['13 mini', 375, 812, 50, 34], ['15', 393, 852, 59, 34], ['17 Pro', 402, 874, 62, 34], ['17 Pro Max', 440, 956, 62, 34]]) {
  test(`everything stays clear of the bars on an iPhone ${name}`, async ({ app }) => {
    test.setTimeout(60000);
    await app.page.setViewportSize({ width, height });
    await app.page.route('**/styles.css', async route => {
      const body = (await (await route.fetch()).text()).replaceAll('env(safe-area-inset-top)', `${top}px`).replaceAll('env(safe-area-inset-bottom)', `${bottom}px`);
      await route.fulfill({ body, contentType: 'text/css' });
    });
    const visit = await visitor(app);
    for (const state of Object.keys(STATES)) {
      await visit(state);
      const pinned = /log|how|done$|fix|weigh/.test(state) && !/today|calendar/.test(state);
      expect.soft(await misfits(app.page, pinned), state).toEqual([]);
      const { high, low } = await app.page.evaluate(() => {
        const all = [...document.querySelectorAll('button, h1')].map(e => e.getBoundingClientRect()).filter(r => r.bottom > 0);
        return { high: Math.min(...all.map(r => r.top)), low: Math.max(...all.filter(r => r.top < innerHeight).map(r => r.bottom)) };
      });
      expect.soft(high, `${state} top`).toBeGreaterThanOrEqual(top);
      if (!/calendar|settings/.test(state)) expect.soft(low, `${state} bottom`).toBeLessThanOrEqual(height - bottom + 4);
    }
  });
}

/* ---------- VoiceOver and keyboard ---------- */

const focused = app => app.page.evaluate(() => document.activeElement.dataset?.a ?? document.activeElement.nodeName);

test('focus follows a tap to the same control, or to the main button', async ({ app }) => {
  await app.open(record({ workouts: { '2027-02-08': finished('A') } }));
  const tap = a => app.page.locator(`[data-a="${a}"]`).first().click();
  await tap('add:25');
  expect(await focused(app)).toBe('add:25');
  await tap('unadd');
  expect(await focused(app)).not.toBe('BODY');
  await tap('start:B');
  expect(await focused(app)).toBe('log');
  await tap('more');
  expect(await focused(app)).toBe('more');
  await tap('log');
  expect(await focused(app)).toBe('log');
  await tap('how');
  expect(await focused(app)).toBe('back');
  await app.page.locator('.ft [data-a=back]').click();
  await tap('leave');
  expect(await focused(app)).toBe('resume');
  await tap('go:cal');
  expect(await focused(app)).toBe('go:cal');
});

test('the focus ring shows for a keyboard, not after a tap', async ({ app, browserName }) => {
  await app.open();
  const ring = () => app.page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  await app.page.locator('[data-a="start:A"]').tap();
  expect(await focused(app)).toBe('log');
  expect(await ring()).toBe('none');
  // Safari on a computer reaches buttons with Option and Tab.
  await app.page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  expect(await ring()).toBe('solid');
  await app.page.locator('[data-a=more]').tap();
  expect(await ring()).toBe('none');
});

test('each set is read as one thing, with its state', async ({ app }) => {
  await app.open();
  await app.tap('Start workout A');
  await app.log();
  await app.log();
  const first = (await app.saved()).active.sets[0].reps;
  await expect(app.page.locator('.sets [role=img]')).toHaveCount(4);
  await expect(app.page.getByRole('img', { name: `Set 1, ${first} reps, done`, exact: true })).toBeVisible();
  await expect(app.page.getByRole('img', { name: `Set 2, ${first} reps, next`, exact: true })).toBeVisible();
  await expect(app.page.getByRole('img', { name: 'Set 3, to come', exact: true })).toBeVisible();
});

test('the calendar’s choices are named as a group', async ({ app }) => {
  await app.open();
  await app.tap('Calendar');
  await expect(app.page.getByRole('group', { name: 'Workout' }).getByRole('button')).toHaveText(['A', 'B', 'Floor', 'Rest']);
});
