/* Rajalya Jewel app worker: makes the website installable and quick to reopen, and shows push notifications.
   - Pages: always from the network first (so a new version shows at once); the last copy is kept only to open
     the app when offline.
   - Build files (/assets, hashed) and pictures, try-on models: kept after first use so reopening is fast.
   - Never touches other websites (Supabase, Firebase, payments) or /api.
   - Push: shows order updates the person asked for; a tap opens the order (pages of this website only). */
const SHELL = 'rj-shell-v1';
const STATIC = 'rj-static-v2'; // v2: new RK icons
const MEDIA = 'rj-media-v1';
const KEEP = [SHELL, STATIC, MEDIA];
const MEDIA_MAX = 160;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.add(new Request('/', { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('rj-') && !KEEP.includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rajalya Jewel</title></head>
<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff5f8;font-family:Georgia,serif;color:#2a1d17;text-align:center;padding:24px">
<div><p style="font-size:24px;color:#8f3a5a;margin:0 0 8px">Rajalya Jewel</p><p style="margin:0 0 16px">You are offline. Please check your connection.</p>
<button onclick="location.reload()" style="border:0;border-radius:999px;background:#8f3a5a;color:#fff;padding:12px 22px;font-size:15px">Try again</button></div></body></html>`;

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // pages: network first; offline → last copy of the app, else a small offline page
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && (url.pathname === '/' || url.pathname === '/index.html')) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/', copy)).catch(() => {});
        }
        return res;
      } catch {
        return (await caches.match('/', { ignoreSearch: true })) || new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
    })());
    return;
  }

  // build files never change (hashed names): cache first
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // pictures and try-on models: show the kept copy at once, refresh it in the background
  if (/^\/(images|models|mediapipe)\//.test(url.pathname)) {
    event.respondWith(caches.open(MEDIA).then(async (cache) => {
      const hit = await cache.match(req);
      const fresh = fetch(req).then((res) => {
        if (res.ok && res.status === 200) cache.put(req, res.clone()).then(() => trim(cache, MEDIA_MAX));
        return res;
      }).catch(() => hit);
      return hit || fresh;
    }));
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const m = payload.data || payload;
  event.waitUntil(self.registration.showNotification(String(m.title || 'Order update').slice(0, 80), {
    body: String(m.body || '').slice(0, 200), icon: '/icons/icon-192.png', badge: '/favicon.svg', data: { link: m.link || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = '/';
  try { const u = new URL(event.notification.data && event.notification.data.link, self.location.origin); if (u.origin === self.location.origin) url = u.href; } catch (e) { url = '/'; }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    for (const w of wins) if ('focus' in w) { w.navigate(url); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
