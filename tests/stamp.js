// The service worker's version is made from the files it caches, so any change to them
// reaches the phone. Run `npm run stamp` after changing a shipped file; a test checks it.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './serve.js';

const line = /const VERSION = '([^']*)';/;
export const worker = (root = project) => readFileSync(join(root, 'sw.js'), 'utf8');
export const shell = text => JSON.parse(/const SHELL = (\[[^\]]*\]);/.exec(text)[1].replaceAll("'", '"').replace(/,\s*\]/, ']'));
export const version = text => line.exec(text)[1];
export const expected = (root = project) => {
  const hash = createHash('sha256');
  for (const name of shell(worker(root))) hash.update(name).update(readFileSync(join(root, name === './' ? 'index.html' : name)));
  return `sinew-${hash.digest('hex').slice(0, 10)}`;
};
export const stamp = (root = project) => writeFileSync(join(root, 'sw.js'), worker(root).replace(line, `const VERSION = '${expected(root)}';`));

if (process.argv[1] === fileURLToPath(import.meta.url)) { stamp(); console.log(version(worker())); }
