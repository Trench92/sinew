// Keeps the app on the phone so it opens without a network. Each version has its own cache.
// A new version waits until Update is pressed in the app, so nothing changes mid-workout.
const VERSION = 'sinew-e7c0671f9b';
const SHELL = ['./', 'app.js', 'drawings.js', 'programme.js', 'store.js', 'styles.css', 'manifest.webmanifest', 'fonts/MonaSans.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(n => n.startsWith('sinew-') && n !== VERSION).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION)
    .then(cache => cache.match(request.mode === 'navigate' ? './' : request))
    .then(kept => kept ?? fetch(request)));
});
