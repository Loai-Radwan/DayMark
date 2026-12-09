const BASE = new URL('./', self.registration.scope);
const CACHE = 'daymark-v2';
const APP_FILES = [new URL('./', BASE).href, new URL('manifest.webmanifest', BASE).href, new URL('icon.svg', BASE).href];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_FILES))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && new URL(event.request.url).origin === self.location.origin) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data.json(); } catch { data = { title: 'Daymark reminder', body: event.data?.text() || 'You have a task to complete.' }; }
  const icon = new URL('icon.svg', BASE).href;
  event.waitUntil(self.registration.showNotification(data.title || 'Daymark reminder', {
    body: data.body || 'A task is due.', icon, badge: icon,
    data: { url: data.url || BASE.href }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) if ('focus' in client) return client.focus();
    return clients.openWindow(event.notification.data?.url || BASE.href);
  }));
});
