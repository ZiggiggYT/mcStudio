import { iconSVG } from './icons.js';
import { tex, toolIcon, enableTextures, texState, BACKGROUNDS } from './textures.js';
import { mountPlayer, unmountPlayer, getPlayer, setPlayer, lookupSkin } from './player.js';
import * as gamefiles from './gamefiles.js';
import * as newPack from './tools/newpack.js';

// Tools that have a real workspace. Others show a "coming soon" page.
const TOOLS = { 'new-pack': newPack };
let activeTool = null;

const VERSION = '0.1.0';
let swReady = false; // service worker that serves downloaded textures

// ---------- Tool catalogue ----------
// Each tool shows up as an item slot in the sidebar and gets a page at #/tool/<id>.
const SECTIONS = [
  {
    id: 'create',
    title: 'Create',
    items: [
      { id: 'new-pack', name: 'New Resource Pack', icon: 'pack', desc: 'Start a pack for any Java version' },
      { id: 'texture-editor', name: 'Texture Editor', icon: 'brush', desc: 'Paint and tweak block and item textures' },
      { id: 'model-editor', name: 'Model Editor', icon: 'cube', desc: 'Edit block and item model JSON' },
      { id: 'sound-builder', name: 'Sound Builder', icon: 'note', desc: 'Swap and add sounds with sounds.json' },
      { id: 'font-maker', name: 'Font Maker', icon: 'font', desc: 'Design custom bitmap fonts' },
      { id: 'pack-icon', name: 'Pack Icon Maker', icon: 'picture', desc: 'Make the pack.png shown in the pack list' },
    ],
  },
  {
    id: 'tools',
    title: 'Tools',
    items: [
      { id: 'pack-converter', name: 'Pack Converter', icon: 'convert', desc: 'Move packs between game versions' },
      { id: 'pack-merger', name: 'Pack Merger', icon: 'merge', desc: 'Combine several packs into one' },
      { id: 'pack-validator', name: 'Pack Validator', icon: 'check', desc: 'Find broken JSON and missing files' },
      { id: 'format-updater', name: 'Format Updater', icon: 'upgrade', desc: 'Fix pack_format in pack.mcmeta' },
      { id: 'texture-finder', name: 'Texture Finder', icon: 'search', desc: 'Search every texture in a pack' },
      { id: 'open-pack', name: 'Open Pack', icon: 'folder', desc: 'Load an existing pack folder or .zip' },
    ],
  },
];

// Longer text for the Features section.
const LONG = {
  'new-pack': 'Pick a game version and mcStudio sets up pack.mcmeta with the right pack format, the folder layout and a pack icon, ready to drop into your resourcepacks folder.',
  'texture-editor': 'Open any block or item texture, paint over it pixel by pixel next to the original, and preview it before saving it into your pack.',
  'model-editor': 'Change the shape of blocks and items by editing their model JSON, with a live 3D preview.',
  'sound-builder': 'Replace game sounds with your own and generate sounds.json automatically.',
  'font-maker': 'Draw your own bitmap font characters and export the font files the game expects.',
  'pack-icon': 'Make the square pack.png that shows up next to your pack in the resource pack menu.',
  'pack-converter': 'Move a pack between game versions, renaming files and folders that changed between updates.',
  'pack-merger': 'Combine several packs into one, choosing which pack wins when two change the same file.',
  'pack-validator': 'Scan a pack for broken JSON, missing textures and wrong file names before you share it.',
  'format-updater': 'Set the correct pack_format in pack.mcmeta so the game stops saying your pack is outdated.',
  'texture-finder': 'Search every texture in a pack or the base game by name and see them all at once.',
  'open-pack': 'Load a pack folder or .zip from your computer to edit it in mcStudio.',
};

const ALL_ITEMS = SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title, href: `#/tool/${i.id}` })));
// Non-tool slots (pages)
const PAGES = [
  { id: 'settings', name: 'Settings', icon: 'gear', desc: 'GUI scale, background and textures', section: 'Page', href: '#/settings' },
  { id: 'about', name: 'About', icon: 'pack', desc: 'How mcStudio works', section: 'Page', href: '#/about' },
];
const findEntry = (id) => ALL_ITEMS.find((i) => i.id === id) ?? PAGES.find((p) => p.id === id);

// ---------- Inventory layout (texture pixels of the game's 176x166 inventory) ----------
const INV_W = 176;
const MAIN_GRID = [
  ['new-pack', 'texture-editor', 'model-editor', 'sound-builder', 'font-maker', 'pack-icon', null, null, null],
  ['pack-converter', 'pack-merger', 'pack-validator', 'format-updater', 'texture-finder', 'open-pack', null, null, null],
  [null, null, null, null, null, null, null, null, null],
];
const HOTBAR = ['new-pack', 'open-pack', 'pack-validator', 'pack-converter', 'texture-editor', null, null, 'settings', 'about'];
const ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'];
const app = document.getElementById('app');
const crumb = document.getElementById('crumb');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = iconSVG(el.dataset.icon, Number(el.dataset.size) || 36);
  });
  root.querySelectorAll('[data-tool-icon]').forEach((el) => {
    el.innerHTML = toolIcon(el.dataset.toolIcon, el.dataset.fallback, Number(el.dataset.size) || 36);
  });
}

// ---------- Settings ----------
const SETTINGS = {
  scale: { label: 'GUI Scale', options: ['Normal', 'Large', 'Small'], fallback: 'Normal', help: 'Makes the whole interface bigger or smaller.' },
  background: { label: 'Background', options: ['Dirt', 'Stone', 'Deepslate', 'Planks', 'Plain'], fallback: 'Dirt', help: 'The block pattern behind the panels.' },
};
const getSetting = (key) => localStorage.getItem(`mcstudio.${key}`) ?? SETTINGS[key].fallback;
function cycleSetting(key) {
  const { options } = SETTINGS[key];
  const next = options[(options.indexOf(getSetting(key)) + 1) % options.length];
  localStorage.setItem(`mcstudio.${key}`, next);
  applySettings();
}

function applySettings() {
  const zoom = { Normal: 1, Large: 1.2, Small: 0.85 }[getSetting('scale')];
  app.style.zoom = zoom;

  const block = BACKGROUNDS[getSetting('background')];
  document.body.style.setProperty('--bg-tile', texState().ready && block ? `url("${tex(block + '.png')}")` : 'none');
}

// ---------- Tooltip ----------
const tooltip = document.getElementById('tooltip');
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tool]');
  if (!el) { tooltip.hidden = true; return; }
  const item = findEntry(el.dataset.tool);
  if (!item) { tooltip.hidden = true; return; }
  tooltip.innerHTML = `${esc(item.name)}<div class="lore">${esc(item.desc)}</div><div class="kind">${esc(item.section)}</div>`;
  tooltip.hidden = false;
});
document.addEventListener('mousemove', (e) => {
  if (tooltip.hidden) return;
  const pad = 14;
  let x = e.clientX + pad;
  let y = e.clientY - pad;
  const r = tooltip.getBoundingClientRect();
  if (x + r.width > window.innerWidth) x = e.clientX - r.width - pad;
  if (y + r.height > window.innerHeight) y = window.innerHeight - r.height - 4;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${Math.max(4, y)}px`;
});

// ---------- Texture download (first run) ----------
const download = { busy: false, phase: '', pct: 0, error: '', versions: null, loading: false, failed: false };

function downloadPanelHTML() {
  const options = (download.versions?.releases ?? []).slice(0, 25)
    .map((v) => `<option value="${esc(v)}">${esc(v)}${v === download.versions.latest ? ' (latest)' : ''}</option>`).join('');
  const phaseText = { meta: 'Finding files...', download: 'Downloading from Mojang...', extract: 'Unpacking textures...', done: 'Done!' }[download.phase] ?? '';
  return `
    <section class="gui setup">
      <div class="setup-row">
        <span class="slot" data-tool-icon="new-pack" data-fallback="pack" data-size="36"></span>
        <div class="grow-text">
          <h2 class="h2 tight">${texState().ready ? `Game textures: Minecraft ${esc(texState().version)}` : 'Get the Minecraft textures'}</h2>
          <p class="small">${texState().ready
            ? 'Pick another version to switch to its textures. They download from Mojang into your browser only.'
            : "mcStudio uses the official game textures. Your browser downloads them straight from Mojang's servers and keeps them on this device only (about 40 MB, one time)."}</p>
        </div>
      </div>
      <div class="setup-row">
        <label class="small" for="ver">Version</label>
        <select id="ver" class="field" ${download.busy || !options ? 'disabled' : ''}>${options || `<option>${download.failed ? 'Offline' : 'Loading versions...'}</option>`}</select>
        ${download.failed
          ? '<button class="btn" id="retry-versions">Retry</button>'
          : `<button class="btn" id="get-textures" ${download.busy || !options ? 'disabled' : ''}>${download.busy ? 'Working...' : 'Download'}</button>`}
      </div>
      <div class="xp ${download.busy || download.phase === 'done' ? '' : 'hidden'}">
        <div class="xp-fill" id="xp-fill"></div>
      </div>
      <div class="small setup-status" id="setup-status">${download.error ? `<span class="err">${esc(download.error)}</span>` : esc(phaseText)}</div>
    </section>`;
}

async function loadVersions() {
  if (download.versions || download.loading || download.failed) return;
  download.loading = true;
  try {
    download.versions = await gamefiles.listVersions();
    download.error = '';
  } catch {
    download.failed = true; // wait for the user to press Retry
    download.error = "Couldn't reach Mojang's servers. Check your internet connection.";
  } finally {
    download.loading = false;
  }
  route();
}

async function startDownload(version) {
  download.busy = true;
  download.error = '';
  download.phase = 'meta';
  route();
  try {
    if (!swReady) swReady = await gamefiles.ensureServiceWorker();
    if (!swReady) throw new Error('Your browser blocked the storage this site needs. Try reloading the page.');
    const result = await gamefiles.install(version, onProgress);
    localStorage.setItem('mcstudio.gameVersion', result.version);
    enableTextures(result.version);
    applySettings();
    hydrateIcons(document.querySelector('.titlebar'));
  } catch (e) {
    download.error = e.name === 'QuotaExceededError'
      ? 'Not enough browser storage space for the textures.'
      : String(e.message || e);
  } finally {
    download.busy = false;
    route();
  }
}

function onProgress(p) {
    download.phase = p.phase;
    const weights = { meta: [0, 2], download: [2, 70], verify: [72, 2], extract: [74, 26], done: [100, 0] }[p.phase] ?? [0, 0];
    download.pct = weights[0] + weights[1] * (p.total ? p.done / p.total : 0);
    const fill = document.getElementById('xp-fill');
    if (fill) fill.style.setProperty('--pct', `${download.pct.toFixed(1)}%`);
    const status = document.getElementById('setup-status');
    if (status) status.textContent = { meta: 'Finding files...', download: `Downloading from Mojang... ${Math.round(download.pct)}%`, verify: 'Checking download...', extract: `Unpacking textures... ${Math.round(download.pct)}%`, done: 'Done!' }[p.phase] ?? '';
}

// ---------- Views ----------
const views = {
  home() {
    const player = getPlayer();
    const slot = (id, x, y, extra = '') => {
      const e = id && findEntry(id);
      if (!e) return `<span class="inv-slot empty ${extra}" data-x="${x}" data-y="${y}"></span>`;
      return `<a class="inv-slot ${extra}" href="${e.href}" data-tool="${e.id}" data-x="${x}" data-y="${y}" aria-label="${esc(e.name)}">
        <span data-tool-icon="${e.id}" data-fallback="${e.icon}" data-size="16"></span></a>`;
    };
    const slots = [
      ...ARMOR.map((a, r) => `<span class="inv-slot empty armor armor-${a}" data-x="7" data-y="${7 + r * 18}"></span>`),
      `<span class="inv-slot empty armor armor-shield" data-x="76" data-y="61"></span>`,
      ...MAIN_GRID.flatMap((row, r) => row.map((id, c) => slot(id, 7 + c * 18, 83 + r * 18))),
      ...HOTBAR.map((id, c) => slot(id, 7 + c * 18, 141)),
    ].join('');

    const featureRow = (item, n) => `
      <article class="gui feature-row ${n % 2 ? 'flip' : ''}">
        <span class="slot slot-lg" data-tool-icon="${item.id}" data-fallback="${item.icon}" data-size="64"></span>
        <div class="feature-text">
          <h3 class="feature-name">${esc(item.name)}</h3>
          <p>${esc(LONG[item.id] ?? item.desc)}</p>
        </div>
        <a class="btn" href="${item.href}">Open</a>
      </article>`;
    let n = 0;
    const groups = SECTIONS.map((sec) => `
      <h3 class="group-title">${esc(sec.title)}</h3>
      ${sec.items.map((i) => featureRow(findEntry(i.id), n++)).join('')}`).join('');

    return `
      ${texState().ready ? '' : downloadPanelHTML()}
      <section class="hero">
        <div class="inv ${texState().ready ? 'tex' : 'plain'}" id="inv">
          <div class="inv-player" id="inv-player"><canvas id="player-canvas"></canvas></div>
          <div class="inv-title">
            <div class="inv-name">mcStudio</div>
            <div class="inv-sub">Resource pack studio</div>
          </div>
          ${slots}
        </div>
        <div class="hero-under">
          <form class="skin-form" id="skin-form">
            <span class="nametag" id="nametag">${esc(player.name || 'Steve')}</span>
            <input class="field" id="username" maxlength="16" placeholder="Your username" value="${esc(player.name || '')}" spellcheck="false" autocomplete="off">
            <button class="btn btn-sm" type="submit">Load skin</button>
          </form>
          <div class="small skin-status" id="skin-status"></div>
          <a class="scroll-hint" href="#/" data-scroll="features">Scroll for features</a>
        </div>
      </section>

      <section class="features" id="features">
        <h2 class="section-title">Features</h2>
        ${groups}
        <h3 class="group-title">How the textures work</h3>
        <div class="gui how">
          <div class="how-step"><span class="slot" data-tool-icon="pack-converter" data-fallback="convert" data-size="36"></span>
            <p>Your browser downloads the official game file straight from Mojang.</p></div>
          <div class="how-step"><span class="slot" data-tool-icon="open-pack" data-fallback="folder" data-size="36"></span>
            <p>Only the textures are kept, in your browser's storage on this device.</p></div>
          <div class="how-step"><span class="slot" data-tool-icon="pack-validator" data-fallback="check" data-size="36"></span>
            <p>This website never hosts any Minecraft files.</p></div>
        </div>
      </section>`;
  },

  tool(id) {
    const item = ALL_ITEMS.find((i) => i.id === id);
    if (!item) return views.home();
    return `
      <section class="gui">
        <div class="tool-head">
          <span class="slot" data-tool-icon="${item.id}" data-fallback="${item.icon}" data-size="36"></span>
          <div>
            <h1 class="h1">${esc(item.name)}</h1>
            <p>${esc(item.desc)}</p>
          </div>
          <a class="btn btn-sm" href="#/">Done</a>
        </div>
      </section>
      ${TOOLS[id] ? TOOLS[id].render() : `
      <section class="gui grow">
        <div class="inset dark workspace">
          <div>
            <span data-tool-icon="${item.id}" data-fallback="${item.icon}" data-size="96" class="inline-icon"></span>
            <div class="text-shadow gap-top">Coming soon</div>
            <div class="muted small">The ${esc(item.name)} is being built. Check back soon!</div>
          </div>
        </div>
      </section>`}`;
  },

  about() {
    return `
      <section class="gui">
        <div class="tool-head">
          <span class="slot" data-tool-icon="home" data-fallback="pack" data-size="36"></span>
          <div><h1 class="h1">About mcStudio</h1><p>Version ${VERSION}</p></div>
          <a class="btn btn-sm" href="#/">Done</a>
        </div>
      </section>
      <section class="gui about">
        <p>mcStudio is a free website for making Minecraft: Java Edition resource packs.</p>
        <p><strong>Game textures.</strong> This site doesn't host any Minecraft files. When you click Download,
        your browser fetches the official game file straight from Mojang's servers and keeps only the
        textures in your browser's storage. Clearing your site data removes them.</p>
        <p><strong>Skins</strong> are loaded by username from mc-heads.net.</p>
        <p><strong>Credits:</strong> Monocraft font (SIL Open Font License), skinview3d (MIT License).</p>
        <p class="disclaimer">NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.</p>
      </section>`;
  },

  settings() {
    const rows = Object.entries(SETTINGS).map(([key, s]) => `
      <div class="setting">
        <div><strong>${esc(s.label)}</strong><p>${esc(s.help)}</p></div>
        <button class="btn" data-setting="${key}">${esc(s.label)}: ${esc(getSetting(key))}</button>
      </div>`).join('');
    return `
      <section class="gui">
        <div class="tool-head">
          <span class="slot" data-tool-icon="settings" data-fallback="gear" data-size="36"></span>
          <div><h1 class="h1">Settings</h1><p>Make mcStudio yours</p></div>
          <a class="btn btn-sm" href="#/">Done</a>
        </div>
      </section>
      <section class="gui">${rows}</section>
      ${downloadPanelHTML()}`;
  },
};

// ---------- Router ----------
function route() {
  unmountPlayer();
  activeTool?.unmount?.();
  activeTool = null;
  const [, view = '', arg] = location.hash.split('/');
  let html;
  let title = '';
  if (view === 'tool') { html = views.tool(arg); title = ALL_ITEMS.find((i) => i.id === arg)?.name ?? ''; }
  else if (view === 'settings') { html = views.settings(); title = 'Settings'; }
  else if (view === 'about') { html = views.about(); title = 'About'; }
  else html = views.home();

  app.innerHTML = html;
  hydrateIcons(app);
  crumb.textContent = title;
  document.querySelectorAll('[data-tool]').forEach((s) => s.classList.toggle('active', view === 'tool' && s.dataset.tool === arg));
  tooltip.hidden = true;

  const fill = document.getElementById('xp-fill');
  if (fill) fill.style.setProperty('--pct', `${download.pct.toFixed(1)}%`);
  layoutInventory();
  if (view === 'tool' && TOOLS[arg]) {
    activeTool = TOOLS[arg];
    activeTool.mount(app);
  }
  const canvas = document.getElementById('player-canvas');
  if (canvas) mountPlayer(canvas, { compact: !!document.getElementById('inv') });
  if (document.getElementById('ver')) loadVersions();
  if (pendingScroll) {
    document.getElementById(pendingScroll)?.scrollIntoView();
    pendingScroll = null;
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

// ---------- Inventory sizing ----------
// Pixel-perfect: the inventory is drawn at a whole-number scale of the
// game's 176x166 texture, picked to fit the screen.
let pendingScroll = null;

function fitInventory() {
  const inv = document.getElementById('inv');
  if (!inv) return false;
  const availW = Math.min(app.clientWidth - 36, 1100);
  // leave room for the top bar, skin box and scroll hint below the inventory
  const availH = window.innerHeight - 190;
  const scale = Math.max(2, Math.min(5, Math.floor(availW / INV_W), Math.floor(availH / 166)));
  const changed = inv.style.getPropertyValue('--s') !== String(scale);
  inv.style.setProperty('--s', scale);
  return changed;
}

function layoutInventory() {
  const inv = document.getElementById('inv');
  if (!inv) return;
  inv.querySelectorAll('[data-x]').forEach((el) => {
    el.style.setProperty('--x', el.dataset.x);
    el.style.setProperty('--y', el.dataset.y);
  });
  fitInventory();
}

function remountPlayer() {
  unmountPlayer();
  const canvas = document.getElementById('player-canvas');
  if (canvas) mountPlayer(canvas, { compact: true });
}

// ---------- Events ----------
// "Features" links: go home if needed, then scroll to the section.
document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-scroll]');
  if (!link) return;
  e.preventDefault();
  const target = link.dataset.scroll;
  if (document.getElementById(target)) document.getElementById(target).scrollIntoView();
  else {
    pendingScroll = target;
    location.hash = '#/';
  }
});

app.addEventListener('click', (e) => {
  const setting = e.target.closest('[data-setting]');
  if (setting) {
    cycleSetting(setting.dataset.setting);
    route();
    return;
  }
  if (e.target.closest('#get-textures')) startDownload(document.getElementById('ver').value);
  if (e.target.closest('#retry-versions')) {
    download.failed = false;
    download.error = '';
    loadVersions();
  }
});

app.addEventListener('submit', async (e) => {
  if (e.target.id !== 'skin-form') return;
  e.preventDefault();
  const name = document.getElementById('username').value.trim();
  const status = document.getElementById('skin-status');
  if (!name) {
    setPlayer({ name: '', skin: null, slim: false });
    status.textContent = 'Showing the default skin.';
    route();
    return;
  }
  status.textContent = 'Looking up skin...';
  try {
    setPlayer(await lookupSkin(name));
    route();
  } catch (err) {
    status.textContent = String(err.message || err);
  }
});

// ---------- Boot ----------
async function boot() {
  try {
    swReady = await gamefiles.ensureServiceWorker();
    const s = await gamefiles.status();
    if (swReady && s.ready) enableTextures(s.version);
  } catch {
    swReady = false; // e.g. private browsing: original icons are used
  }
  hydrateIcons(document.querySelector('.titlebar'));
  applySettings();
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', () => { if (fitInventory()) remountPlayer(); });
  route();
}
boot();
