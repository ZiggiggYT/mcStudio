// New Resource Pack: pick a name, description, game version and icon, and
// download a ready-to-use pack .zip. Everything happens in the browser.

import { createZip } from '../zip.js';
import { packFormatFor, packSection } from '../packformat.js';
import { listVersions, listTextures } from '../gamefiles.js';
import { tex, texState } from '../textures.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Minecraft formatting codes (§x). Typing &x is converted to §x.
const COLORS = {
  0: '#000000', 1: '#0000aa', 2: '#00aa00', 3: '#00aaaa', 4: '#aa0000', 5: '#aa00aa', 6: '#ffaa00', 7: '#aaaaaa',
  8: '#555555', 9: '#5555ff', a: '#55ff55', b: '#55ffff', c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff',
};
const STYLES = { l: 'bold', o: 'italic', n: 'underline', m: 'strike' };

const FOLDERS = [
  { id: 'block', label: 'Block textures', path: 'assets/minecraft/textures/block/' },
  { id: 'item', label: 'Item textures', path: 'assets/minecraft/textures/item/' },
  { id: 'entity', label: 'Mob textures', path: 'assets/minecraft/textures/entity/' },
  { id: 'models', label: 'Item models', path: 'assets/minecraft/models/item/' },
  { id: 'sounds', label: 'Sounds', path: 'assets/minecraft/sounds/' },
  { id: 'lang', label: 'Language files', path: 'assets/minecraft/lang/' },
  { id: 'font', label: 'Fonts', path: 'assets/minecraft/font/' },
];

const BACKDROPS = [
  { id: 'stone', color: '#6b6b6b' },
  { id: 'dirt', color: '#79553a' },
  { id: 'grass', color: '#5d9b3a' },
  { id: 'sky', color: '#78a7ff' },
  { id: 'night', color: '#1d1a3a' },
  { id: 'nether', color: '#6e1f1f' },
  { id: 'gold', color: '#e3b43a' },
  { id: 'none', color: null },
];

const state = {
  name: 'My Resource Pack',
  description: '&7Made with &bmcStudio',
  version: '',
  format: null,
  formatError: '',
  iconMode: 'item',
  item: 'item/diamond_sword.png',
  backdrop: 'sky',
  upload: null,           // HTMLImageElement
  folders: new Set(['block', 'item']),
  search: '',
  items: [],
  versions: [],
  done: '',
};

// ---------- Helpers ----------
export const toSection = (text) => text.replace(/&([0-9a-fk-or])/gi, '§$1');

/** Render §-formatted text as HTML, like the game does. */
function formatted(text) {
  let color = null;
  let styles = new Set();
  let out = '';
  const parts = toSection(text).split(/(§[0-9a-fk-or])/i);
  for (const part of parts) {
    const m = /^§([0-9a-fk-or])$/i.exec(part);
    if (m) {
      const c = m[1].toLowerCase();
      if (COLORS[c]) { color = COLORS[c]; styles = new Set(); }
      else if (STYLES[c]) styles.add(STYLES[c]);
      else if (c === 'r') { color = null; styles = new Set(); }
      continue;
    }
    if (!part) continue;
    const cls = [...styles].map((s) => `fmt-${s}`).join(' ');
    const lines = esc(part).replace(/\n/g, '<br>');
    out += color || cls
      ? `<span class="${cls}" data-color="${color ?? ''}">${lines}</span>`
      : lines;
  }
  return out;
}

const safeFileName = (name) => (name.trim() || 'My Resource Pack').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80);

/** Draw the 128x128 pack.png onto a canvas. */
function drawIcon(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.imageSmoothingEnabled = false;

  if (state.iconMode === 'upload' && state.upload) {
    const img = state.upload;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.imageSmoothingEnabled = side > 128; // keep pixel art crisp, smooth photos
    ctx.drawImage(img, sx, sy, side, side, 0, 0, 128, 128);
    return Promise.resolve();
  }

  const bg = BACKDROPS.find((b) => b.id === state.backdrop)?.color;
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);
    // simple pixel frame so it reads as a "tile"
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, 0, 128, 8);
    ctx.fillRect(0, 0, 8, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 120, 128, 8);
    ctx.fillRect(120, 0, 8, 128);
  }
  if (state.iconMode !== 'item' || !texState().ready) return Promise.resolve();

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      // Animated textures are tall strips: use the first 16x16 frame.
      const s = img.naturalWidth;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, s, s, 16, 16, 96, 96);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = tex(state.item);
  });
}

function mcmeta() {
  if (!state.format) return null;
  return { pack: packSection(state.format, toSection(state.description)) };
}

// ---------- View ----------
export function render() {
  const folderBoxes = FOLDERS.map((f) => `
    <label class="check"><input type="checkbox" data-folder="${f.id}" ${state.folders.has(f.id) ? 'checked' : ''}><span></span>${esc(f.label)}</label>`).join('');
  const backdrops = BACKDROPS.map((b) => `
    <button class="swatch ${state.backdrop === b.id ? 'on' : ''}" data-backdrop="${b.id}" title="${b.id}" ${b.color ? `data-color="${b.color}"` : ''}></button>`).join('');

  return `
    <div class="np">
      <section class="gui np-form">
        <label class="np-label" for="np-name">Pack name</label>
        <input class="field" id="np-name" maxlength="80" value="${esc(state.name)}" spellcheck="false">

        <label class="np-label" for="np-desc">Description</label>
        <textarea class="field" id="np-desc" rows="2" maxlength="200" spellcheck="false">${esc(state.description)}</textarea>
        <div class="np-codes" id="np-codes">
          ${Object.entries(COLORS).map(([k, c]) => `<button class="code" data-code="${k}" data-color="${c}" title="&${k}"></button>`).join('')}
          <button class="code txt" data-code="l" title="Bold">B</button>
          <button class="code txt" data-code="o" title="Italic"><i>I</i></button>
          <button class="code txt" data-code="r" title="Reset">R</button>
        </div>
        <p class="np-help">Click a color, or type <b>&amp;</b> codes like <b>&amp;a</b> (green) and <b>&amp;l</b> (bold).</p>

        <label class="np-label" for="np-version">Game version</label>
        <div class="np-row">
          <select class="field" id="np-version">${state.versions.map((v) => `<option ${v === state.version ? 'selected' : ''}>${esc(v)}</option>`).join('') || '<option>Loading...</option>'}</select>
          <span class="np-format" id="np-format"></span>
        </div>

        <span class="np-label">Pack icon</span>
        <div class="tabs">
          <button class="tab ${state.iconMode === 'item' ? 'on' : ''}" data-mode="item">Item</button>
          <button class="tab ${state.iconMode === 'upload' ? 'on' : ''}" data-mode="upload">Upload image</button>
        </div>
        <div class="np-icon-pane ${state.iconMode === 'item' ? '' : 'hidden'}" id="pane-item">
          ${texState().ready ? `
            <input class="field" id="np-search" placeholder="Search items..." value="${esc(state.search)}" spellcheck="false">
            <div class="np-items inset" id="np-items"></div>` : `
            <p class="np-help">Download the Minecraft textures (on the home page) to pick an item for the icon.</p>`}
          <div class="np-swatches"><span class="small">Background</span>${backdrops}</div>
        </div>
        <div class="np-icon-pane ${state.iconMode === 'upload' ? '' : 'hidden'}" id="pane-upload">
          <label class="btn btn-sm file-btn">Choose image...<input type="file" id="np-file" accept="image/*"></label>
          <p class="np-help">Square images look best. It's cropped to a square and saved as a 128x128 pack.png.</p>
        </div>

        <span class="np-label">Starter folders</span>
        <div class="np-checks">${folderBoxes}</div>

        <button class="btn btn-wide np-create" id="np-create">Download pack (.zip)</button>
        <div class="np-done" id="np-done">${state.done}</div>
      </section>

      <div class="np-side">
        <section class="gui">
          <h2 class="h2">Preview</h2>
          <div class="pack-list">
            <div class="pack-entry">
              <canvas id="np-icon" width="128" height="128"></canvas>
              <div class="pack-text">
                <div class="pack-name" id="np-prev-name"></div>
                <div class="pack-desc" id="np-prev-desc"></div>
              </div>
            </div>
          </div>
          <p class="np-help">This is how it looks in the game's Resource Packs menu.</p>
        </section>
        <section class="gui">
          <h2 class="h2">pack.mcmeta</h2>
          <pre class="inset dark code-box" id="np-json"></pre>
        </section>
      </div>
    </div>`;
}

// ---------- Behaviour ----------
let root = null;

function paintColors(scope) {
  scope.querySelectorAll('[data-color]').forEach((el) => {
    const c = el.dataset.color;
    if (!c) return;
    if (el.classList.contains('code') || el.classList.contains('swatch')) el.style.background = c;
    else el.style.color = c;
  });
}

async function refreshPreview() {
  if (!root) return;
  root.querySelector('#np-prev-name').textContent = safeFileName(state.name);
  const desc = root.querySelector('#np-prev-desc');
  desc.innerHTML = formatted(state.description);
  paintColors(desc);
  const meta = mcmeta();
  root.querySelector('#np-json').textContent = meta ? JSON.stringify(meta, null, 2) : 'Working out the pack format...';
  const fmt = root.querySelector('#np-format');
  fmt.textContent = state.formatError || (state.format ? `Pack format ${state.format.major}${state.format.minor ? '.' + state.format.minor : ''}` : 'Checking...');
  fmt.classList.toggle('err', !!state.formatError);
  root.querySelector('#np-create').disabled = !state.format;
  await drawIcon(root.querySelector('#np-icon'));
}

async function loadFormat() {
  const v = state.version;
  state.format = null;
  state.formatError = '';
  refreshPreview();
  try {
    const f = await packFormatFor(v);
    if (state.version === v) state.format = f;
  } catch {
    if (state.version === v) state.formatError = "Couldn't reach Mojang to check this version.";
  }
  refreshPreview();
}

function renderItems() {
  const box = root?.querySelector('#np-items');
  if (!box) return;
  const q = state.search.trim().toLowerCase().replace(/\s+/g, '_');
  const list = state.items.filter((p) => p.includes(q)).slice(0, 160);
  box.innerHTML = list.length
    ? list.map((p) => `<button class="pick ${p === state.item ? 'on' : ''}" data-item="${esc(p)}" title="${esc(p.slice(5, -4).replace(/_/g, ' '))}">
        <img src="${tex(p)}" alt="" loading="lazy" width="32" height="32"></button>`).join('')
    : '<p class="np-help">No items match.</p>';
}

async function createPack() {
  const meta = mcmeta();
  if (!meta) return;
  const canvas = root.querySelector('#np-icon');
  await drawIcon(canvas);
  const png = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, 'image/png'))).arrayBuffer());

  const files = [
    { path: 'pack.mcmeta', data: JSON.stringify(meta, null, 2) + '\n' },
    { path: 'pack.png', data: png },
  ];
  const dirs = new Set();
  for (const f of FOLDERS) {
    if (!state.folders.has(f.id)) continue;
    const parts = f.path.split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/') + '/');
  }
  [...dirs].sort().forEach((d) => files.push({ path: d }));

  const blob = createZip(files);
  const name = `${safeFileName(state.name)}.zip`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);

  state.done = `
    <strong>Downloaded ${esc(name)}</strong>
    <ol>
      <li>In Minecraft, open <b>Options → Resource Packs → Open Pack Folder</b>.</li>
      <li>Drag <b>${esc(name)}</b> into that folder (no need to unzip it).</li>
      <li>Back in the game, move the pack to the right-hand list and click <b>Done</b>.</li>
    </ol>`;
  root.querySelector('#np-done').innerHTML = state.done;
}

export async function mount(el) {
  root = el.querySelector('.np');
  paintColors(root.querySelector('#np-codes'));
  paintColors(root.querySelector('.np-swatches') ?? root);

  root.addEventListener('input', (e) => {
    if (e.target.id === 'np-name') state.name = e.target.value;
    if (e.target.id === 'np-desc') state.description = e.target.value;
    if (e.target.id === 'np-search') { state.search = e.target.value; renderItems(); return; }
    if (e.target.dataset.folder) {
      e.target.checked ? state.folders.add(e.target.dataset.folder) : state.folders.delete(e.target.dataset.folder);
      return;
    }
    refreshPreview();
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'np-version') { state.version = e.target.value; loadFormat(); }
    if (e.target.id === 'np-file' && e.target.files[0]) {
      const img = new Image();
      img.onload = () => { state.upload = img; refreshPreview(); };
      img.src = URL.createObjectURL(e.target.files[0]);
    }
  });

  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-item]');
    if (!t) return;
    if (t.dataset.code) {
      e.preventDefault();
      const area = root.querySelector('#np-desc');
      const pos = area.selectionStart ?? area.value.length;
      area.value = area.value.slice(0, pos) + '&' + t.dataset.code + area.value.slice(area.selectionEnd ?? pos);
      area.focus();
      area.selectionStart = area.selectionEnd = pos + 2;
      state.description = area.value;
      refreshPreview();
    } else if (t.dataset.mode) {
      state.iconMode = t.dataset.mode;
      root.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.iconMode));
      root.querySelector('#pane-item').classList.toggle('hidden', state.iconMode !== 'item');
      root.querySelector('#pane-upload').classList.toggle('hidden', state.iconMode !== 'upload');
      refreshPreview();
    } else if (t.dataset.backdrop) {
      state.backdrop = t.dataset.backdrop;
      root.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('on', b.dataset.backdrop === state.backdrop));
      refreshPreview();
    } else if (t.dataset.item) {
      state.item = t.dataset.item;
      root.querySelectorAll('.pick').forEach((b) => b.classList.toggle('on', b.dataset.item === state.item));
      refreshPreview();
    } else if (t.id === 'np-create') {
      createPack();
    }
  });

  // Versions: packs exist from 1.6.1 onward.
  if (!state.versions.length) {
    try {
      const { releases, latest } = await listVersions();
      const cut = releases.indexOf('1.6.1');
      state.versions = cut >= 0 ? releases.slice(0, cut + 1) : releases;
      state.version ||= texState().version && state.versions.includes(texState().version) ? texState().version : latest;
    } catch {
      state.formatError = "Couldn't reach Mojang's servers. Check your internet connection.";
    }
    const sel = root.querySelector('#np-version');
    sel.innerHTML = state.versions.map((v) => `<option ${v === state.version ? 'selected' : ''}>${esc(v)}</option>`).join('');
  }
  if (state.version && !state.format) loadFormat();

  if (texState().ready && !state.items.length) {
    state.items = await listTextures('item/');
  }
  renderItems();
  refreshPreview();
}

export function unmount() {
  root = null;
  state.done = '';
}
