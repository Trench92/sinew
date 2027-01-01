import { test, expect, order, finished, record, misfits, scrolls } from './helpers.js';

const sizes = [[320, 568], [375, 667], [390, 844], [430, 932]];
const beforeA = { '2027-02-05': finished('A', 10), '2027-02-08': { plan: 'B', sets: [] } };

for (const [width, height] of sizes) {
  test.describe(`22. at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });

    test('Log and How to do it fit', async ({ app }) => {
      await app.open(record({ workouts: beforeA }));
      await app.tap('Start workout A');
      const seen = new Set();
      for (const s of order('A')) {
        expect(await misfits(app.page), s.name).toEqual([]);
        expect(await scrolls(app.page), s.name).toBeLessThanOrEqual(1);
        if (!seen.has(s.id)) {
          seen.add(s.id);
          await app.tap('How to do it');
          expect(await misfits(app.page), `How ${s.name}`).toEqual([]);
          if (height > 800) expect(await scrolls(app.page), `How ${s.name}`).toBeLessThanOrEqual(1);
          await app.page.locator('.ft [data-a=back]').click();
        }
        await app.log();
      }
      expect(await misfits(app.page), 'Done').toEqual([]);
      await app.tap('Fix a set');
      expect(await misfits(app.page), 'Fix a set').toEqual([]);
    });

    test('Weigh-in, Settings and every notice fit', async ({ app }) => {
      const check = async (where, main = false) => expect(await misfits(app.page, main), where).toEqual([]);
      const weights = { '2027-01-13': 158.7, '2027-01-20': 158.9, '2027-01-27': 159, '2027-02-03': 159.1, '2027-02-10': 159.4 };
      await app.open(record({ weights, workouts: { '2027-01-20': finished('A') }, protein: { '2027-02-10': [1000, 1000] }, settings: { proteinTarget: 250, restAfterPair: 240, unit: 'kg' } }));
      await check('Backup due');
      if (height > 800) expect(await scrolls(app.page), 'Today with a notice').toBeLessThanOrEqual(1);
      await app.page.locator('.lk2').click();
      await check('Weigh-in in kilograms', true);
      await app.tap('st and lb');
      for (let i = 0; i < 9; i++) { await check('Weigh-in in stones', true); await app.tap('Heavier'); }
      if (height > 800) expect(await scrolls(app.page), 'Weigh-in').toBeLessThanOrEqual(1);
      await app.tap('Back to Today');
      await app.tap('Settings');
      await check('Settings');
      if (height > 800) expect(await scrolls(app.page), 'Settings').toBeLessThanOrEqual(1);
      const waiting = app.page.waitForEvent('filechooser');
      await app.tap('Restore from a file');
      await (await waiting).setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
      await expect(app.page.locator('.box')).toContainText('That isn’t a Sinew backup');
      await check('Bad file');
      await app.page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
      await app.tap('More protein');
      await app.tap('Less protein');
      await app.tap('Back to Today');
      await expect(app.page.locator('.nt')).toContainText('Couldn’t save');
      await check('Save failed');
    });

    test('Today, Calendar and Progress fit', async ({ app }) => {
      // September has the longest name, and a year makes it longer. May 2027 has six rows.
      await app.open(record({ workouts: { ...beforeA, '2027-09-30': finished('B') }, runs: { '2027-05-31': 300 } }), new Date('2028-01-10T10:00:00Z'));
      const check = async where => expect(await misfits(app.page, false), where).toEqual([]);
      await check('Today');
      await app.tap('Start workout A');
      await app.log();
      await app.tap('Leave workout');
      await check('Resume');
      await app.tap('Finish here');
      await check('Finish');
      await app.tap('Progress');
      await check('Progress');
      await app.tap('Calendar');
      for (let i = 0; i < 9; i++) {
        await check(`${i} months back`);
        if (height > 800) expect(await scrolls(app.page), `${i} months back`).toBeLessThanOrEqual(1);
        if (i === 4) { await app.tap('Delete'); await check('Delete'); }
        if (i < 8) await app.tap('Previous month');
      }
      await expect(app.page.locator('.box')).toContainText('300 min');
    });
  });
}

test.describe('small details on the narrowest phone', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the Floor link stays on one line, clear of the main button', async ({ app }) => {
    await app.open();
    const lines = await app.page.locator('[data-a="start:F"]').evaluate(b => {
      const words = document.createRange();
      words.selectNodeContents(b);
      return new Set([...words.getClientRects()].map(r => r.top)).size;
    });
    expect(lines).toBe(1);
  });

  test('Done keeps each exercise on one line and the comparison in view', async ({ app }) => {
    await app.open(record({ workouts: beforeA }));
    await app.tap('Start workout A');
    for (let i = 0; i < 22; i++) await app.log();
    const heights = await app.page.locator('.box .row').evaluateAll(rows => rows.map(r => Math.round(r.getBoundingClientRect().height)));
    expect(new Set(heights).size, String(heights)).toBe(1);
    expect(await app.page.evaluate(() => document.querySelector('.nudge').getBoundingClientRect().bottom <= document.querySelector('.ft').getBoundingClientRect().top + 1)).toBe(true);
  });
});

test('the finished title is as large as drawn', async ({ app }) => {
  await app.page.setViewportSize({ width: 390, height: 844 });
  await app.open(record({ workouts: beforeA }));
  await app.tap('Start workout A');
  for (let i = 0; i < 22; i++) await app.log();
  await expect(app.heading).toHaveCSS('font-size', '34px');
});

test('the boxes keep the spacing that was drawn', async ({ app }) => {
  await app.page.setViewportSize({ width: 372, height: 776 });
  await app.open(record({ workouts: beforeA, lastBackup: '2027-02-09', weights: { '2027-02-08': 80 } }));
  const height = name => app.page.locator(name).evaluate(e => e.getBoundingClientRect().height);
  // Measured from the reference screens: 137 px for protein.
  expect(Math.abs(await height('.protein') - 137)).toBeLessThanOrEqual(2);
  await app.page.locator('.lk2').click();
  await expect(app.page.locator('.advice h2')).toHaveCSS('font-size', '19px');
  await app.tap('Back to Today');
  await app.tap('Settings');
  await expect(app.page.locator('.backup h2')).toHaveCSS('font-size', '18px');
});
