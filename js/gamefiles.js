// Downloads the official Minecraft client jar from Mojang's servers inside the
// visitor's browser, checks it, and stores ONLY its textures in browser storage
// (Cache Storage). The website itself never hosts any game files.
//
// sw.js serves the stored textures at ./mc/textures/<path> so <img> and CSS can use them.

import { listEntries, readEntry } from './zip.js';

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const ALLOWED_HOSTS = new Set(['piston-meta.mojang.com', 'piston-data.mojang.com', 'launcher.mojang.com']);
const PREFIX = 'assets/minecraft/textures/';
export const CACHE = 'mcstudio-textures';
const STATE_KEY = 'mcstudio.textures';

/** Absolute URL a texture is served at (by the service worker). */
export const textureURL = (path) => new URL(`mc/textures/${path}`, document.baseURI).href;

function checkHost(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !ALLOWED_HOSTS.has(hostname)) throw new Error(`Refusing to download from ${hostname}`);
}

async function getJSON(url) {
  checkHost(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let manifest = null;
async function getManifest() {
  manifest ??= await getJSON(MANIFEST_URL);
  return manifest;
}

/** A version's metadata JSON from Mojang (cached for this page visit). */
const metaCache = new Map();
export async function getVersionMeta(id) {
  if (!metaCache.has(id)) {
    const m = await getManifest();
    const entry = m.versions.find((v) => v.id === id);
    if (!entry) throw new Error(`Unknown version ${id}`);
    metaCache.set(id, getJSON(entry.url).catch((e) => { metaCache.delete(id); throw e; }));
  }
  return metaCache.get(id);
}

/** Paths of stored textures under a folder, e.g. listTextures('item/') -> ['item/apple.png', ...] */
export async function listTextures(folder) {
  const cache = await caches.open(CACHE);
  const base = textureURL('');
  return (await cache.keys())
    .map((r) => r.url.slice(base.length))
    .filter((p) => p.startsWith(folder) && p.endsWith('.png'))
    .sort();
}

export async function listVersions() {
  const m = await getManifest();
  return { latest: m.latest.release, releases: m.versions.filter((v) => v.type === 'release').map((v) => v.id) };
}

/** Service worker that serves textures from Cache Storage. */
export async function ensureServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('This browser does not support service workers.');
  await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    // First visit: wait for the worker to take control of this page.
    await new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
      setTimeout(resolve, 3000);
    });
  }
  return !!navigator.serviceWorker.controller;
}

/** Are textures stored and still present (browsers can clear storage)? */
export async function status() {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null');
    if (!s?.version) return { ready: false, version: null };
    const cache = await caches.open(CACHE);
    const ok = await cache.match(textureURL('item/brush.png'));
    return ok ? { ready: true, version: s.version } : { ready: false, version: null };
  } catch {
    return { ready: false, version: null };
  }
}

async function downloadJar(url, size, onProgress) {
  checkHost(url);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`);
  const out = new Uint8Array(size);
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > size) throw new Error('Download was larger than expected');
    out.set(value, got);
    got += value.length;
    onProgress({ phase: 'download', done: got, total: size });
  }
  if (got !== size) throw new Error('Download was incomplete. Please try again.');
  return out.buffer;
}

async function sha1Hex(buffer) {
  const hash = await crypto.subtle.digest('SHA-1', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Build a clean 12x12 nine-slice panel from the inventory window's corners/edges. */
async function makePanel(cache) {
  const res = await cache.match(textureURL('gui/container/inventory.png'));
  if (!res) return;
  const bmp = await createImageBitmap(await res.blob());
  const c = new OffscreenCanvas(176, 166);
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  const src = ctx.getImageData(0, 0, 176, 166);
  const N = 12;
  const out = new ImageData(N, N);
  const pick = (v, size, mid) => (v < 4 ? v : v >= N - 4 ? size - (N - v) : mid);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const edgeX = x < 4 || x >= N - 4;
      const edgeY = y < 4 || y >= N - 4;
      const sx = edgeX ? pick(x, 176, 160) : 160;
      const sy = edgeY ? pick(y, 166, 80) : edgeX ? 80 : 10;
      const si = (sy * 176 + sx) * 4;
      out.data.set(src.data.subarray(si, si + 4), (y * N + x) * 4);
    }
  }
  const pc = new OffscreenCanvas(N, N);
  pc.getContext('2d').putImageData(out, 0, 0);
  const blob = await pc.convertToBlob({ type: 'image/png' });
  await cache.put(textureURL('_mcstudio/panel.png'), new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
}

let running = null;

/** Download a version and store its textures. onProgress({phase, done, total}) */
export function install(version, onProgress = () => {}) {
  running ??= (async () => {
    const m = await getManifest();
    const id = version || m.latest.release;
    const entry = m.versions.find((v) => v.id === id);
    if (!entry) throw new Error(`Unknown version ${id}`);

    onProgress({ phase: 'meta', done: 0, total: 1 });
    const meta = await getVersionMeta(id);
    const client = meta.downloads?.client;
    if (!client) throw new Error(`No game file for ${id}`);

    const jar = await downloadJar(client.url, client.size, onProgress);
    onProgress({ phase: 'verify', done: 0, total: 1 });
    if ((await sha1Hex(jar)) !== client.sha1) throw new Error('Downloaded file is corrupted (checksum mismatch). Please try again.');

    const files = listEntries(jar).filter((e) => e.name.startsWith(PREFIX) && !e.name.endsWith('/'));
    await caches.delete(CACHE);
    const cache = await caches.open(CACHE);

    let done = 0;
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const f = files[next++];
        const rel = f.name.slice(PREFIX.length);
        const type = rel.endsWith('.png') ? 'image/png' : rel.endsWith('.json') || rel.endsWith('.mcmeta') ? 'application/json' : 'application/octet-stream';
        const blob = await readEntry(jar, f, type);
        await cache.put(textureURL(rel), new Response(blob, { headers: { 'Content-Type': type } }));
        if (++done % 50 === 0) onProgress({ phase: 'extract', done, total: files.length });
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    await makePanel(cache);

    localStorage.setItem(STATE_KEY, JSON.stringify({ version: id, files: done, installedAt: new Date().toISOString() }));
    onProgress({ phase: 'done', done: 1, total: 1 });
    return { ready: true, version: id, files: done };
  })().finally(() => { running = null; });
  return running;
}
