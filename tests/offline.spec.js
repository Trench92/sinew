// The real service worker, on a private copy of the app that a test can change or take away.
import { test as base, expect } from '@playwright/test';
import { appendFileSync, cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { project, serve } from './serve.js';
import { stamp } from './stamp.js';

const test = base.extend({
  site: async ({ page, context }, use) => {
    const root = mkdtempSync(join(tmpdir(), 'sinew-test-'));
    for (const name of readdirSync(project)) if (/\.(html|css|js|webmanifest)$|^(fonts|icons)$/.test(name)) cpSync(join(project, name), join(root, name), { recursive: true });
    const server = await serve(root, 0);
    const problems = [];
    page.on('pageerror', e => problems.push(String(e)));
    await use({
      url: `http://127.0.0.1:${server.address().port}/sinew/`,
      // A new version of the app goes live.
      release() { appendFileSync(join(root, 'styles.css'), '\n:root{--released:yes}\n'); stamp(root); },
      async goOffline() { await context.setOffline(true); server.closeAllConnections(); await new Promise(done => server.close(done)); },
    });
    server.close();
    rmSync(root, { recursive: true });
    expect(problems).toEqual([]);
  },
});

const installed = page => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
const released = page => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--released'));
const notice = page => page.locator('.nt');
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('sinew')));
const logs = async (page, n) => { for (let i = 0; i < n; i++) await page.locator('[data-a=log]').click(); };

test('20. the app opens and logs a set with the network off', async ({ page, site }) => {
  await page.goto(site.url);
  await installed(page);
  await site.goOffline();
  await page.reload();
  await page.getByRole('button', { name: 'Start workout A' }).click();
  await logs(page, 1);
  await expect(page.locator('.rest b')).toContainText('Rest 0:');
  expect((await saved(page)).active.sets).toHaveLength(1);
  expect(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('800 31px Mona')))).toBe(true);
  // A fresh tab works too, as when the app has been closed fully.
  const again = await page.context().newPage();
  await again.goto(site.url);
  await expect(again.getByRole('button', { name: 'Resume workout' })).toBeVisible();
});

test('the first install never reloads the page or mentions a new version', async ({ page, site }) => {
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(site.url);
  await installed(page);
  await page.waitForTimeout(500);
  expect(loads).toBe(1);
  await expect(notice(page)).toHaveCount(0);
});

test('21. a new version waits, shows its notice, and keeps an unfinished workout after updating', async ({ page, site }) => {
  await page.goto(site.url);
  await installed(page);
  await page.getByRole('button', { name: 'Start workout A' }).click();
  await logs(page, 5);
  let loads = 0;
  page.on('load', () => loads++);
  site.release();
  // Coming back to the app is when it looks for a new version.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting));
  await expect(page.locator('[data-a=log]')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Leave workout' }).click();
  await expect(notice(page)).toHaveText(/New version ready\s*Update/);
  await page.getByRole('button', { name: 'Calendar' }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Today' }).click();
  // Nothing has changed until Update is pressed, even after opening the app again.
  await page.reload();
  expect(await released(page)).toBe('');
  const before = await saved(page);
  loads = 0;
  await page.getByRole('button', { name: 'Update' }).click();
  await expect.poll(() => released(page).catch(() => '')).toBe('yes');
  await expect(page.getByRole('button', { name: 'Resume workout' })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(loads).toBe(1);
  expect(await saved(page)).toEqual(before);
  expect(before.active.sets).toHaveLength(5);
  expect(await page.evaluate(() => caches.keys())).toHaveLength(1);
});
