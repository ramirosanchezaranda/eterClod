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
