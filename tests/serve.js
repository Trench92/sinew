// Serves the app from a subfolder on this computer only, the way it will be published.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const project = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png',
};
export const shipped = /^(index\.html|styles\.css|(app|programme|drawings|store|sw)\.js|manifest\.webmanifest|fonts\/[\w.-]+|icons\/[\w.-]+)$/;

export const serve = (root, port) => new Promise(ready => {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    const name = normalize(path.replace(/^\/sinew\//, '') || 'index.html');
    try {
      if (!path.startsWith('/sinew/') || !shipped.test(name)) throw new Error('not part of the app');
      const body = await readFile(join(root, name));
      response.writeHead(200, { 'content-type': types[extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { response.writeHead(404).end('Not found'); }
  }).listen(port, '127.0.0.1', () => ready(server));
});

if (process.argv[1] === fileURLToPath(import.meta.url)) serve(project, Number(process.env.PORT ?? 4173));
