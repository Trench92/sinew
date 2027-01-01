import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { emptyRecord } from '../store.js';

export { expect };
export const reference = JSON.parse(readFileSync(new URL('../reference/programme.json', import.meta.url), 'utf8'));

// The order of a workout worked out here from the reference, not by the app's own code.
export const order = plan => {
  const { pairs, exercises } = reference.plans[plan], out = [];
  for (const pair of pairs) {
    const group = pair.map(id => exercises.find(e => e.id === id));
    for (let round = 1; round <= group[0].sets; round++) {
      group.forEach((ex, i) => out.push({ ...ex, set: round, rest: plan === 'F' || i < group.length - 1 ? 30 : 60 }));
    }
  }
  return out;
};

// A finished workout where every set has its own figure, so a mix-up shows.
export const finished = (plan, first = 5) => ({
  plan, sets: order(plan).map((s, i) => ({ lift: s.id, set: s.set, reps: first + i, kit: s.kit, step: 1 })),
});
export const record = parts => ({ ...emptyRecord(), ...parts });

export const NOW = new Date('2027-02-10T10:00:00Z');

// Every test fails if the page reports an error or a blocked resource.
export const test = base.extend({
  app: async ({ page }, use) => {
    const problems = [];
    page.on('pageerror', e => problems.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text() + m.location().url)) problems.push(m.text()); });
    await use({
      page,
      // Opens the app with a stopped clock and, if given, a saved record.
      async open(rec, now = NOW) {
        await page.clock.install({ time: now });
        await page.addInitScript(text => {
          if (sessionStorage.getItem('seeded')) return;
          sessionStorage.setItem('seeded', '1');
          if (text) localStorage.setItem('sinew', text);
        }, rec ? JSON.stringify(rec) : null);
        await page.goto('./');
        await page.clock.pauseAt(new Date(now.getTime() + 1000));
      },
      tap: name => page.getByRole('button', { name, exact: true }).click(),
      log: () => page.locator('[data-a=log]').click(),
      heading: page.locator('h1'),
      rest: page.locator('.rest b'),
      reps: async () => parseInt(await page.locator('.big').textContent(), 10),
      kit: () => page.locator('.kit [aria-pressed=true]').textContent(),
      saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('sinew'))),
    });
    expect(problems).toEqual([]);
  },
});

// Problems with the page on show: too wide, controls too small or cut off, main button out of sight.
export const misfits = (page, mainButton = true) => page.evaluate(need => {
  const out = [];
  for (const e of document.querySelectorAll('.app *')) {
    if (e.closest('svg') || e.closest('.vh')) continue;
    // Icon buttons at the right edge hang 10 px into the page margin on purpose, so the icon lines up.
    const hangs = e.matches('.hd') && e.querySelector('.ic:not(.b)') ? 10 : 0;
    if (e.scrollWidth > e.clientWidth + 1 + hangs && getComputedStyle(e).display !== 'inline') out.push(`${e.className || e.nodeName} is ${e.scrollWidth - e.clientWidth} too wide`);
  }
  for (const b of document.querySelectorAll('button')) {
    const r = b.getBoundingClientRect();
    if (r.width < 43.99 || r.height < 43.99) out.push(`${b.ariaLabel || b.textContent} is ${r.width} × ${r.height}`);
    if (r.left < 0 || r.right > innerWidth) out.push(`${b.ariaLabel || b.textContent} is off the side`);
  }
  const go = document.querySelector('.ft .go')?.getBoundingClientRect();
  if (need && (!go || go.bottom > innerHeight || go.top < 0)) out.push('main button is off screen');
  return out;
}, mainButton);
export const scrolls = page => page.evaluate(() => { const s = document.querySelector('.sc'); return s.scrollHeight - s.clientHeight; });
