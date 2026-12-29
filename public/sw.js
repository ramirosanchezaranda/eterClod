// Guarda sólo la interfaz, para que la app abra aunque la computadora esté apagada.
// Los archivos, la cuenta y la terminal (/api y /ws) nunca pasan por acá.
const CACHE = 'eterclod';
const WAIT = 4000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fresh(e));
});

/** Primero la red, así siempre ves la última versión; si no contesta, lo guardado. */
async function fresh(e) {
  const saved = () => caches.match(e.request, { cacheName: CACHE, ignoreVary: true });
  const net = fetch(e.request).then(async (res) => {
    if (res.ok) { const copy = res.clone(); await (await caches.open(CACHE)).put(e.request, copy); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise((r) => setTimeout(r, WAIT));
  try {
    const res = await Promise.race([net, slow]);
    // Un túnel con eterClod apagado contesta 502.
    if (res && res.status < 500) return res;
    return (await saved()) ?? res ?? (await net);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

/* Avisos: la computadora los manda cuando Claude termina o te necesita. */
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title ?? 'eterClod', {
    body: m.body ?? 'Hay novedades en tu computadora.', tag: m.tag, renotify: Boolean(m.tag), icon: '/pwa/192.png', badge: '/pwa/192.png', data: { term: m.term },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { term } = e.notification.data ?? {};
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (open) { open.postMessage({ term }); return open.focus(); }
    return self.clients.openWindow(term ? '/#term=' + term : '/');
  })());
});
