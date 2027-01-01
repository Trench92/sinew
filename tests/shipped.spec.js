// What gets published: the files, the service worker's list and version, the manifest and the icons.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { project, shipped } from './serve.js';
import { expected, shell, version, worker } from './stamp.js';

const files = ['', 'fonts/', 'icons/'].flatMap(dir => readdirSync(join(project, dir || '.')).map(f => dir + f)).filter(f => shipped.test(f));
const read = name => readFileSync(join(project, name));

test('the service worker caches every file the app needs', () => {
  const needed = files.filter(f => f !== 'sw.js' && !f.endsWith('LICENSE.txt')).map(f => f === 'index.html' ? './' : f);
  expect(shell(worker()).sort()).toEqual(needed.sort());
});

test('the version matches the files, so a change always reaches the phone', () => {
  expect(version(worker()), 'run: npm run stamp').toBe(expected());
});

test('the manifest and icons are right, and every path is relative', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  expect(manifest).toMatchObject({ name: 'Sinew', short_name: 'Sinew', id: './', start_url: './', scope: './', display: 'standalone' });
  expect(manifest.icons.map(i => [i.src, i.sizes, i.purpose ?? 'any'])).toEqual([
    ['icons/icon-192.png', '192x192', 'any'], ['icons/icon-512.png', '512x512', 'any'], ['icons/icon-maskable-512.png', '512x512', 'maskable']]);
  const size = name => { const png = read(name); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
  for (const { src, sizes } of manifest.icons) expect(size(src).join('x')).toBe(sizes);
  expect(size('icons/icon-180.png')).toEqual([180, 180]);
  const page = read('index.html').toString();
  expect(page).toContain('<link rel="apple-touch-icon" href="icons/icon-180.png">');
  expect(page).toContain('<link rel="manifest" href="manifest.webmanifest">');
  for (const name of ['index.html', 'styles.css', 'sw.js', 'app.js', 'manifest.webmanifest']) {
    expect(read(name).toString(), name).not.toMatch(/(href|src|url|from|import|register)\s*[=(:]?\s*["']?\/(?!\/)/);
    expect(read(name).toString(), name).not.toMatch(/https?:\/\//);
  }
});
