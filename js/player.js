// Rotating 3D player on the home screen, rendered with skinview3d (MIT).
// Default skin: Steve from the visitor's downloaded game textures.
// Custom skin: looked up by username through mc-heads.net (Mojang's own skin API
// doesn't allow requests from web pages).

import { tex, texState } from './textures.js';

const KEY = 'mcstudio.player';
const SKIN_URL = (name) => `https://mc-heads.net/skin/${encodeURIComponent(name)}`;
let viewer = null;

export function getPlayer() {
  try {
    return { name: '', skin: null, slim: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { name: '', skin: null, slim: false };
  }
}

export function setPlayer(p) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load that skin. Check the name and your connection."));
    img.src = src;
  });
}

/** Slim (Alex-style) skins leave part of the right-arm area transparent. */
function isSlim(img) {
  if (img.naturalHeight !== 64) return false;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(54, 20, 1, 1).data[3] === 0;
}

export async function lookupSkin(username) {
  if (!/^[A-Za-z0-9_]{1,16}$/.test(username ?? '')) throw new Error('That is not a valid Minecraft username.');
  const url = SKIN_URL(username);
  const img = await loadImage(url);
  return { name: username, skin: url, slim: isSlim(img) };
}

export function mountPlayer(canvas, { compact = false } = {}) {
  const sv = window.skinview3d;
  if (!sv) return;
  const p = getPlayer();
  const skin = p.skin ?? (texState().ready ? tex('entity/player/wide/steve.png') : null);

  const stage = canvas.parentElement;
  if (!skin) {
    stage.classList.add('no-skin');
    stage.dataset.msg = 'Download the textures to see your player';
    return;
  }

  try {
    viewer = new sv.SkinViewer({
      canvas,
      width: stage.clientWidth || 240,
      height: stage.clientHeight || 300,
      skin,
      model: p.skin && p.slim ? 'slim' : 'default',
    });
  } catch {
    stage.classList.add('no-skin');
    stage.dataset.msg = "Your browser can't show the 3D player (WebGL is unavailable)";
    viewer = null;
    return;
  }
  viewer.background = null;
  viewer.fov = compact ? 35 : 40;
  viewer.zoom = compact ? 0.95 : 0.85;
  viewer.autoRotate = true;
  viewer.autoRotateSpeed = 0.6;
  viewer.animation = new sv.WalkingAnimation();
  viewer.animation.speed = 0.6;
  viewer.controls.enableZoom = false;
}

export function unmountPlayer() {
  if (viewer) {
    viewer.dispose();
    viewer = null;
  }
}
