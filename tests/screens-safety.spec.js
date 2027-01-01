// Settings, backup, restore and the notices on Today.
import { test, expect, finished, record } from './helpers.js';
import * as source from '../app.js';

const full = () => record({
  settings: { proteinTarget: 135, restAfterPair: 75, unit: 'st' },
  workouts: { '2027-02-01': finished('A'), '2027-02-03': { plan: 'B', sets: [] } },
  runs: { '2027-02-02': 0 }, weights: { '2027-02-01': 80.4, '2027-02-08': 80.6 }, protein: { '2027-02-10': [40, 25] },
  active: { plan: 'A', date: '2027-02-10', sets: finished('A').sets.slice(0, 5), restEndsAt: null, restLength: 0 },
});
const note = app => app.page.locator('.nt');
const box = app => app.page.locator('.box');

// Stands in for the iPhone share sheet. `answer` is what the person does with it.
const shareSheet = (app, answer = 'save') => app.page.addInitScript(how => {
  window.shared = [];
  window.answer = how;
  navigator.canShare = ({ files }) => files.every(f => f instanceof File);
  navigator.share = async ({ files }) => {
    if (!navigator.userActivation.isActive) throw new DOMException('no tap', 'NotAllowedError');
    window.shared.push({ name: files[0].name, type: files[0].type, text: await files[0].text() });
    if (window.answer === 'cancel') throw new DOMException('cancelled', 'AbortError');
  };
}, answer);
const shared = app => app.page.evaluate(() => window.shared);

const choose = async (app, text, press = () => app.tap('Restore from a file')) => {
  const waiting = app.page.waitForEvent('filechooser');
  await press();
  await (await waiting).setFiles({ name: 'sinew-backup-2027-02-10.json', mimeType: 'application/json', buffer: Buffer.from(text) });
};
const raw = app => app.page.evaluate(() => localStorage.getItem('sinew'));
const refuseSaves = app => app.page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });

test('Settings says which version is on the phone', async ({ app }) => {
  await app.open();
  await app.tap('Settings');
  expect(source.VERSION, 'the number in app.js').toBeGreaterThanOrEqual(2);
  await expect(app.page.locator('.sc > :last-child')).toHaveText(`Version ${source.VERSION}`);
});

test('settings step within their limits and are used', async ({ app }) => {
  await app.open();
  await app.tap('Settings');
  await expect(app.page.locator('.opt')).toHaveText([/Protein target\s*120 g/, /Rest after a pair\s*1:00/]);
  await app.tap('More protein');
  await app.tap('Less rest');
  await app.tap('Less rest');
  await app.tap('Less rest');
  await expect(app.page.locator('.opt')).toHaveText([/125 g/, /0:30/]);
  expect((await app.saved()).settings).toEqual({ proteinTarget: 125, restAfterPair: 30, unit: 'kg' });
  await expect(app.page.locator('.chips span')).toHaveText(['10 kg kettlebell', '20 kg kettlebell', 'Two 10 kg dumbbells']);
  await app.tap('Back to Today');
  await expect(app.page.locator('.protein')).toContainText('0 of 125 g');
});

test('16. back up, clear storage, restore: the record is identical', async ({ app }) => {
  await shareSheet(app);
  await app.open(full());
  await app.tap('Settings');
  await expect(box(app)).toContainText('Not backed up yet. Keep a copy in iCloud Drive in case you lose your phone.');
  await app.tap('Back up now');
  await expect(box(app)).toContainText('Last saved today.');
  const before = await app.saved();
  expect(before).toEqual({ ...full(), lastBackup: '2027-02-10' });
  const [file] = await shared(app);
  expect(file).toMatchObject({ name: 'sinew-backup-2027-02-10.json', type: 'application/json' });
  await app.page.evaluate(() => localStorage.clear());
  await app.page.reload();
  await expect(app.page.locator('.go')).toHaveText('Start workout A');
  await app.tap('Settings');
  await choose(app, file.text);
  await expect(box(app)).toContainText('Backup from 10 February');
  await expect(box(app)).toContainText('2 workouts, 1 run, 2 weigh-ins. This replaces everything here now.');
  expect(await raw(app)).toBeNull();
  await app.tap('Replace');
  expect(await app.saved()).toEqual(before);
  await expect(app.page.locator('.go')).toHaveText('Resume workout');
  await app.page.reload();
  await expect(app.page.locator('.go')).toHaveText('Resume workout');
});

test('replacing keeps a copy of what was there, and cancelling changes nothing', async ({ app }) => {
  await app.open(full());
  const before = await raw(app);
  await app.tap('Settings');
  const other = JSON.stringify(record({ lastBackup: '2026-12-20', workouts: { '2026-12-20': finished('B') }, runs: {} }));
  await choose(app, other);
  await expect(box(app)).toContainText('Backup from 20 December 2026');
  await expect(box(app)).toContainText('1 workout, 0 runs, 0 weigh-ins.');
  await app.tap('Cancel');
  await expect(box(app)).toContainText('Back up now');
  expect(await raw(app)).toBe(before);
  await choose(app, other);
  await app.tap('Replace');
  expect(await raw(app)).toBe(other);
  expect(JSON.parse(await app.page.evaluate(() => localStorage.getItem('sinew-before-restore')))).toEqual(JSON.parse(before));
});

test('nothing is replaced when the old record cannot be copied first', async ({ app }) => {
  await app.open(full());
  await app.tap('Settings');
  await choose(app, JSON.stringify(record({ lastBackup: '2027-01-01' })));
  const before = await raw(app);
  await refuseSaves(app);
  await app.tap('Replace');
  await expect(box(app)).toContainText('Couldn’t save, so nothing was replaced');
  expect(await raw(app)).toBe(before);
  await app.tap('Back to Today');
  await expect(app.page.locator('.go')).toHaveText('Resume workout');
});

for (const [what, text] of [['a damaged file', JSON.stringify(full()).slice(0, 400)], ['a wrong version', JSON.stringify({ ...full(), version: 9 })], ['a random JSON file', '{"name":"something else","items":[1,2,3]}']]) {
  test(`17. ${what} changes nothing`, async ({ app }) => {
    await app.open(full());
    const before = await app.page.evaluate(() => JSON.stringify({ ...localStorage }));
    await app.tap('Settings');
    await choose(app, text);
    await expect(box(app)).toContainText('That isn’t a Sinew backup');
    await expect(app.page.getByRole('button', { name: 'Replace' })).toHaveCount(0);
    expect(await app.page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
    // The same file can be chosen again, and a good one still works.
    expect(await app.page.locator('input[type=file]').inputValue()).toBe('');
    await choose(app, JSON.stringify(full()));
    await expect(box(app)).toContainText('2 workouts');
    await expect(box(app)).not.toContainText('That isn’t');
  });
}

test('18. when saving fails the app keeps working, says so, and clears it after the next good save', async ({ app }) => {
  await shareSheet(app);
  await app.open();
  await app.tap('Add 25 grams');
  await app.page.evaluate(() => { window.keep = Storage.prototype.setItem; });
  await refuseSaves(app);
  await app.tap('Add 40 grams');
  await expect(app.page.locator('.protein')).toContainText('65 of');
  await expect(note(app)).toHaveText(/Couldn’t save your last tap\s*Back up/);
  await app.tap('Start workout A');
  for (let i = 0; i < 3; i++) await app.log();
  await app.tap('Leave workout');
  await expect(app.page.locator('.go')).toHaveText('Resume workout');
  await expect(note(app)).toContainText('Couldn’t save');
  // The backup holds what storage refused.
  await app.tap('Back up');
  await expect.poll(async () => (await shared(app)).length).toBe(1);
  expect(JSON.parse((await shared(app))[0].text)).toMatchObject({ active: { sets: [{}, {}, {}] }, protein: { '2027-02-10': [25, 40] } });
  await app.page.evaluate(() => { Storage.prototype.setItem = window.keep; });
  await app.tap('Add 10 grams');
  await expect(note(app)).toHaveCount(0);
  expect(await app.saved()).toMatchObject({ protein: { '2027-02-10': [25, 40, 10] }, active: { sets: [{}, {}, {}] } });
});

test('19. unreadable data is kept, and Restore puts a backup in its place', async ({ app }) => {
  await app.page.addInitScript(() => { if (!sessionStorage.broken) { sessionStorage.broken = '1'; localStorage.setItem('sinew', '{"version":1,"worko'); } });
  await app.open();
  await expect(note(app)).toHaveText(/Your data couldn’t be read\s*Restore/);
  await expect(note(app)).toHaveClass(/bad/);
  expect(await app.page.evaluate(() => localStorage.getItem('sinew-damaged'))).toBe('{"version":1,"worko');
  await app.tap('Add 10 grams');
  await app.page.reload();
  await expect(note(app)).toContainText('couldn’t be read');
  await choose(app, JSON.stringify(full()), () => app.tap('Restore'));
  await expect(app.heading).toHaveText('Settings');
  await app.tap('Replace');
  await expect(app.heading).toHaveText('Wednesday');
  await expect(app.page.getByText('couldn’t be read')).toHaveCount(0);
  await app.page.reload();
  await expect(app.page.getByText('couldn’t be read')).toHaveCount(0);
  expect(await app.page.evaluate(() => localStorage.getItem('sinew-damaged'))).toBe('{"version":1,"worko');
});

test('the damaged notice also goes after the next finished workout', async ({ app }) => {
  await app.page.addInitScript(() => { if (!sessionStorage.broken) { sessionStorage.broken = '1'; localStorage.setItem('sinew', 'nonsense'); } });
  await app.open();
  await app.tap('Low energy? Ten minutes on the floor');
  for (let i = 0; i < 8; i++) await app.log();
  await app.tap('Done');
  await expect(note(app)).toHaveCount(0);
});

test('a backup is asked for after 14 days, and cancelling is not a backup', async ({ app }) => {
  await shareSheet(app, 'cancel');
  await app.open(record({ workouts: { '2027-01-27': finished('A') } }));
  await expect(note(app)).toHaveText(/No backup for 14 days\s*Back up/);
  await app.tap('Back up');
  await expect.poll(async () => (await shared(app)).length).toBe(1);
  await expect(note(app)).toHaveCount(1);
  expect((await app.saved()).lastBackup).toBeNull();
  await app.page.evaluate(() => { window.answer = 'save'; });
  await app.tap('Back up');
  await expect(note(app)).toHaveCount(0);
  expect((await app.saved()).lastBackup).toBe('2027-02-10');
});

test('no notice after 13 days', async ({ app }) => {
  await app.open(record({ workouts: { '2027-01-28': finished('A') } }));
  await expect(app.heading).toHaveText('Wednesday');
  await expect(note(app)).toHaveCount(0);
});

test('without a share sheet the backup downloads', async ({ app }) => {
  await app.page.addInitScript(() => { navigator.canShare = undefined; });
  await app.open(full());
  await app.tap('Settings');
  const waiting = app.page.waitForEvent('download');
  await app.tap('Back up now');
  const file = await waiting;
  expect(file.suggestedFilename()).toBe('sinew-backup-2027-02-10.json');
  const parts = [];
  for await (const part of await file.createReadStream()) parts.push(part);
  expect(JSON.parse(Buffer.concat(parts).toString())).toEqual({ ...full(), lastBackup: '2027-02-10' });
  // Only a completed share counts, because a download cannot be confirmed.
  expect((await raw(app)).includes('"lastBackup":null')).toBe(true);
});

test.describe('in an ordinary iPhone Safari tab', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  const line = 'Add Sinew to your Home Screen before you log';

  test('Today says to add it to the Home Screen, without blocking', async ({ app }) => {
    await app.open();
    await expect(note(app)).toHaveText(line);
    await app.tap('Start workout A');
    await expect(app.page.locator('[data-a=log]')).toBeVisible();
  });

  test('the installed app does not', async ({ app }) => {
    await app.page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await app.open();
    await expect(app.heading).toHaveText('Wednesday');
    await expect(app.page.getByText(line)).toHaveCount(0);
  });
});
