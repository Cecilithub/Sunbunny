// Sunbunny offline helper (a "service worker").
//
// What it does, in plain words:
//   - The first time Sunbunny opens with internet, it saves a copy of every
//     file the app needs onto the iPad.
//   - Every time after that:
//       * with internet: it grabs the newest version from GitHub (and saves it),
//       * without internet (or if GitHub is slow): it uses the saved copy.
//
// You never need to edit this file, even when you update app.html.

const CACHE = 'sunbunny-offline';

const FILES = [
  './',
  './index.html',
  './app.html',
  './manifest.json',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];

// How long to wait for GitHub before giving up and using the saved copy.
const WAIT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(FILES.map((file) =>
        fetch(file, { cache: 'no-cache' })
          .then((res) => { if (res.ok) return cache.put(file, res); })
          .catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Saved copies are stored without any "?..." part of the address.
  url.search = '';
  url.hash = '';
  const key = url.href;

  // Ask GitHub for the newest version, and save a copy when it arrives.
  let saved;
  const saving = new Promise((resolve) => { saved = resolve; });
  const fresh = fetch(key, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
    if (res.ok && res.type === 'basic' && !res.redirected) {
      const copy = res.clone();
      saved(caches.open(CACHE).then((cache) => cache.put(key, copy)).catch(() => {}));
    } else {
      saved();
    }
    return res;
  }, (err) => { saved(); throw err; });
  fresh.catch(() => {});
  event.waitUntil(saving);

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const old = await cache.match(key);
    if (!old) return fresh; // nothing saved yet, so the internet is the only option
    const timer = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
    try {
      const res = await Promise.race([fresh, timer]);
      if (res && res.ok) return res;
    } catch (e) { /* offline */ }
    return old;
  })());
});
