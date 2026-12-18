/* Cash Flow service worker.
   - Caches the app files one by one, so a missing file never stops installation.
   - Only answers requests for this app's own files, so other apps on the same site are untouched.
   Bump CACHE_VERSION when you change any file. */
const CACHE_VERSION = 'v16';
const CACHE = `cashflow-${CACHE_VERSION}`;
const SHELL = [
  './', './index.html', './styles.css', './app.js', './data.js',
  './xlsx.mini.min.js', './manifest.json', './icon-192.png', './icon-512.png',
];
const SCOPE = self.registration.scope;
const SHELL_URLS = new Set(SHELL.map(p => new URL(p, SCOPE).href));

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(SHELL.map(p => cache.add(p).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('cashflow-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has('diag')) return;              // file check in Settings goes straight to the network
  if (!SHELL_URLS.has(url.origin + url.pathname)) return; // not one of our files: leave it alone

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      const network = fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return res;
        })
        .catch(() => null);
      event.waitUntil(network);
      return cached || network.then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
