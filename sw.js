/* Atalaya Ganadera — © 2026 Arnoldo González Torres. Todos los derechos reservados.
 * Service worker: guarda la app y el mapa satelital en el celular para usarlos sin señal. */
const APP_CACHE = 'atalaya-app-v5';
const TILE_CACHE = 'campo-tiles';
const APP_FILES = [
  './', './index.html', './app.js', './voz.js', './app.js?v=5', './voz.js?v=5', './style.css', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png'
];
const LIBS = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(APP_CACHE);
    await c.addAll(APP_FILES);
    for (const u of LIBS) {
      try { await c.put(u, await fetch(u, { mode: 'cors' })); } catch (err) { /* se reintenta al usarse */ }
    }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k !== APP_CACHE && k !== TILE_CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;            // los envíos a la planilla van siempre directo
  const url = new URL(req.url);

  // Imagen satelital: primero lo guardado; si no está y hay señal, se baja y se guarda.
  if (url.hostname === 'server.arcgisonline.com') {
    e.respondWith((async () => {
      const c = await caches.open(TILE_CACHE);
      const hit = await c.match(req.url);
      if (hit) return hit;
      try {
        const r = await fetch(req.url, { mode: 'cors' });
        if (r.ok) c.put(req.url, r.clone());
        return r;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // Archivos de la app y Leaflet: red primero (para tomar las versiones nuevas), y si no hay señal, lo guardado.
  if (url.origin === self.location.origin || url.hostname === 'unpkg.com') {
    e.respondWith((async () => {
      const c = await caches.open(APP_CACHE);
      try {
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      } catch (err) {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return c.match('./index.html');
        return new Response('', { status: 504 });
      }
    })());
  }
});
