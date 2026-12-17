/* Push notifications (Firebase Cloud Messaging). Shows order updates the person asked for; a tap opens the order
   (only pages of this website). No caching, no tracking. */
self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const m = payload.data || payload;
  event.waitUntil(self.registration.showNotification(String(m.title || 'Order update').slice(0, 80), {
    body: String(m.body || '').slice(0, 200), icon: '/apple-touch-icon.png', badge: '/favicon.svg', data: { link: m.link || '/' },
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
