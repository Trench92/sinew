// Protein and the weigh-in.
import { test, expect, record } from './helpers.js';

const protein = app => app.page.locator('.protein');
const undo = app => app.page.locator('[data-a=unadd]');
const sub = app => app.page.locator('.hd + .sub');
const row = app => app.page.locator('.lk2');

test('protein adds up, undoes one at a time and is saved', async ({ app }) => {
  await app.open();
  await expect(protein(app)).toContainText('0 of 120 g');
  await expect(undo(app)).toBeDisabled();
  for (const g of [10, 25, 40]) await app.tap(`Add ${g} grams`);
  await expect(protein(app)).toContainText('75 of 120 g');
  await expect(app.page.locator('.bar i')).toHaveAttribute('style', 'width:62.5%');
  await undo(app).click();
  await expect(protein(app)).toContainText('35 of 120 g');
  expect((await app.saved()).protein).toEqual({ '2027-02-10': [10, 25] });
  for (let i = 0; i < 4; i++) await app.tap('Add 40 grams');
  await expect(app.page.locator('.bar i')).toHaveAttribute('style', 'width:100%');
});

test('protein starts at zero on a new day, even when left open', async ({ app }) => {
  await app.open(record({ protein: { '2027-02-10': [40] } }), new Date('2027-02-10T23:50:00Z'));
  await expect(protein(app)).toContainText('40 of');
  await app.page.clock.runFor(11 * 60000);
  await expect(protein(app)).toContainText('0 of');
  await app.tap('Add 10 grams');
  expect((await app.saved()).protein).toEqual({ '2027-02-10': [40], '2027-02-11': [10] });
});

test('the first weigh-in', async ({ app }) => {
  await app.open();
  await app.tap('Add your starting weight');
  await expect(app.heading).toHaveText('Weigh-in');
  await expect(sub(app)).toHaveText('Set the number, then save');
  await expect(app.page.locator('.big')).toHaveText('75.0 kg');
  await expect(app.page.locator('.box')).toContainText('Your starting point');
  await app.tap('Heavier');
  await app.tap('Heavier');
  await app.tap('Lighter');
  await app.tap('Save weigh-in');
  await expect(sub(app)).toHaveText('Saved');
  expect((await app.saved()).weights).toEqual({ '2027-02-10': 75.1 });
  await app.tap('Done');
  await expect(row(app)).toHaveText('Weight 75.1 kg');
});

test('a weekly weigh-in gives advice, and saving again the same day replaces it', async ({ app }) => {
  await app.open(record({ weights: { '2027-01-13': 80, '2027-01-20': 80.2, '2027-01-27': 80.3, '2027-02-03': 80.5 } }));
  await app.tap('Weekly weigh-in is due');
  await expect(sub(app)).toHaveText('Last time 80.5 kg');
  await expect(app.page.locator('.box h2')).toHaveText('On track');
  await app.page.getByRole('button', { name: 'Heavier' }).hover();
  await app.page.mouse.down();
  await app.page.clock.runFor(400 + 240);
  await app.page.mouse.up();
  await app.tap('Save weigh-in');
  await expect(sub(app)).toHaveText('Saved. Last time 80.5 kg');
  await expect(app.page.locator('.box')).toContainText('You’re up 0.6 kg in three weeks');
  await expect(app.page.getByRole('img', { name: /^Weight by week: 80.0 kg, 80.2 kg, 80.3 kg, 80.5 kg, 80.8 kg$/ })).toBeVisible();
  await expect(app.page.locator('.box svg text')).toHaveText(['80.0', '13 Jan', '80.2', '20', '80.3', '27', '80.5', '3 Feb', '80.8', '10']);
  await app.tap('Lighter');
  await app.tap('Save weigh-in');
  await expect(sub(app)).toHaveText('Saved. Last time 80.5 kg');
  expect(Object.entries((await app.saved()).weights).pop()).toEqual(['2027-02-10', 80.7]);
});

test('stones and pounds change the display, never what is stored', async ({ app }) => {
  await app.open(record({ weights: { '2027-02-08': 80 } }));
  await expect(row(app)).toHaveText('Weight 80.0 kg');
  await row(app).click();
  await app.tap('st and lb');
  await expect(app.page.locator('.big')).toHaveText('12 st 8.5 lb');
  await expect(sub(app)).toHaveText('Last time 12 st 8.5 lb');
  await app.tap('Heavier');
  await expect(app.page.locator('.big')).toHaveText('12 st 9 lb');
  await app.tap('Save weigh-in');
  expect(await app.saved()).toMatchObject({ weights: { '2027-02-08': 80, '2027-02-10': 80.3 }, settings: { unit: 'st' } });
  await app.tap('Done');
  await expect(row(app)).toHaveText('Weight 12 st 9 lb');
});

test('weights logged on neighbouring days never overlap on the chart', async ({ app }) => {
  await app.open(record({ weights: { '2027-01-02': 100.5, '2027-02-05': 100.5, '2027-02-06': 100.6, '2027-02-07': 100.7, '2027-02-08': 100.8 } }));
  await row(app).click();
  const boxes = await app.page.locator('.box svg text').evaluateAll(all => all.map(t => { const b = t.getBoundingClientRect(); return [b.left, b.right, b.top, b.bottom]; }));
  const clash = boxes.some((a, i) => boxes.some((b, j) => j > i && a[0] < b[1] && b[0] < a[1] && a[2] < b[3] - 3 && b[2] < a[3] - 3));
  expect(clash).toBe(false);
});
