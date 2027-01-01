// Every state in the reference screens except stage two's charts, with invented data.
import { finished, order, record } from './helpers.js';

const A = finished('A', 10), byHand = plan => ({ plan, sets: [] });
const workouts = { '2027-01-29': byHand('B'), '2027-02-01': finished('A', 9), '2027-02-03': byHand('F'), '2027-02-05': finished('A', 9), '2027-02-08': finished('B', 9) };
const weights = { '2027-01-13': 80, '2027-01-20': 80.1, '2027-01-27': 80.4, '2027-02-03': 80.7 };
const base = record({ workouts, weights, runs: { '2027-02-02': 25, '2027-02-04': 0 }, protein: { '2027-02-10': [40, 30] }, lastBackup: '2027-02-06' });
const trained = { ...base, workouts: { ...workouts, '2027-02-10': A } };
const open = (n, rest = {}) => ({ ...base, active: { plan: 'A', date: '2027-02-10', sets: A.sets.slice(0, n), restEndsAt: null, restLength: 0, ...rest } });
const resting = { restEndsAt: Date.parse('2027-02-10T10:00:45Z'), restLength: 60 };
const press = (...names) => async app => { for (const n of names) await app.page.locator(`[data-a="${n}"]`).first().click(); };
const choose = text => async app => {
  await press('go:settings')(app);
  const waiting = app.page.waitForEvent('filechooser');
  await press('restore')(app);
  await (await waiting).setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await app.page.locator('.backup', { hasText: /Backup from|That isn’t/ }).waitFor();
};

export const STATES = {
  '01-today': { rec: base },
  '02-today-first-run': { rec: record() },
  '03-today-resume': { rec: open(5) },
  '04-today-discard': { rec: open(5), go: press('ask:discard') },
  'today-finish': { rec: open(5), go: press('ask:finish') },
  '05-today-done': { rec: trained },
  '06-today-save-failed': { rec: base, async go(app) {
    await app.page.evaluate(() => { window.keep = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await press('add:10')(app);
  } },
  '07-today-new-version': { rec: base, update: true, go: app => app.page.locator('.nt').waitFor() },
  '08-today-backup-due': { rec: { ...base, lastBackup: '2027-01-20' } },
  'today-damaged': { rec: 'not a record' },
  '09-log-first-set': { rec: open(0), go: press('resume') },
  '10-log-first-time': { rec: record(), go: press('start:A') },
  '11-log-resting': { rec: open(6, resting), go: press('resume') },
  'log-rest-over': { rec: open(6, { ...resting, restEndsAt: Date.parse('2027-02-10T09:59:00Z') }), go: press('resume') },
  '12-how-to-do-it': { rec: open(0), go: press('resume', 'how') },
  '13-done': { rec: open(order('A').length - 1), go: press('resume', 'log') },
  '14-fix-a-set': { rec: trained, go: press('go:cal', 'fix') },
  '15-calendar-rest-and-run': { rec: base, go: press('go:cal', 'day:2027-02-02') },
  '16-calendar-logged': { rec: trained, go: press('go:cal') },
  '17-calendar-delete': { rec: trained, go: press('go:cal', 'ask-delete:1') },
  '18-calendar-future': { rec: base, go: press('go:cal', 'day:2027-02-20') },
  '19-weigh-in': { rec: base, go: press('go:weigh') },
  '20-weigh-in-saved': { rec: base, go: press('go:weigh', 'heavier', 'save-weight') },
  '21-weigh-in-first': { rec: record(), go: press('go:weigh') },
  '22-weigh-in-flat': { rec: { ...base, weights: { '2027-01-13': 80, '2027-02-03': 80.1 } }, go: press('go:weigh') },
  '23-weigh-in-stones': { rec: { ...base, settings: { ...base.settings, unit: 'st' } }, go: press('go:weigh') },
  '24-settings': { rec: base, go: press('go:settings') },
  '25-settings-restore': { rec: base, go: choose(JSON.stringify(base)) },
  'settings-bad-file': { rec: base, go: choose('{}') },
  '26-progress-stage-one': { rec: base, go: press('go:progress') },
};

// Puts the app in one state after another without a new browser each time.
export const visitor = async app => {
  await app.page.addInitScript(() => {
    if (!sessionStorage.update) return;
    const registration = { waiting: { postMessage() {} }, addEventListener() {}, update: async () => {} };
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {}, register: async () => registration, addEventListener() {} } });
  });
  await app.open();
  return async name => {
    const { rec, go, update } = STATES[name];
    await app.page.evaluate(([text, waits]) => {
      if (window.keep) Storage.prototype.setItem = window.keep;
      localStorage.clear();
      localStorage.setItem('sinew', text);
      if (waits) sessionStorage.update = '1'; else delete sessionStorage.update;
    }, [typeof rec === 'string' ? rec : JSON.stringify(rec), Boolean(update)]);
    await app.page.reload();
    await go?.(app);
  };
};
