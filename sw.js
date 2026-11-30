// mcStudio service worker
// 1. Serves the visitor's own downloaded Minecraft textures (stored by
//    js/gamefiles.js in Cache Storage) at ./mc/textures/<path>.
// 2. Always checks GitHub Pages for newer site files, so an update never
//    mixes a new page with old cached scripts or styles.

const CACHE = 'mcstudio-textures';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || request.method !== 'GET') return; // other sites: untouched

  const textures = new URL('mc/textures/', scope);
  if (url.pathname.startsWith(textures.pathname)) {
    event.respondWith(
      caches.open(CACHE)
        .then((cache) => cache.match(url.origin + url.pathname))
        .then((res) => res || new Response('Texture not downloaded', { status: 404 })),
    );
    return;
  }

  // Site files: revalidate with the server every time (cheap: unchanged files
  // come back as "304 Not Modified"), fall back to the normal cache offline.
  event.respondWith(fetch(request, { cache: 'no-cache' }).catch(() => fetch(request)));
});
