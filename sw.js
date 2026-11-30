// Serves the visitor's own downloaded Minecraft textures (stored by
// js/gamefiles.js in Cache Storage) at ./mc/textures/<path>.

const CACHE = 'mcstudio-textures';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const base = new URL('mc/textures/', self.registration.scope);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;

  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(url.origin + url.pathname))
      .then((res) => res || new Response('Texture not downloaded', { status: 404 })),
  );
});
