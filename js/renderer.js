import { iconSVG } from './icons.js';
import { tex, toolIcon, enableTextures, texState, BACKGROUNDS } from './textures.js';
import { mountPlayer, unmountPlayer, getPlayer, setPlayer, lookupSkin } from './player.js';
import * as gamefiles from './gamefiles.js';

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

const ALL_ITEMS = SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title })));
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
  document.getElementById('layout').style.zoom = zoom;

  const block = BACKGROUNDS[getSetting('background')];
  document.body.style.setProperty('--bg-tile', texState().ready && block ? `url("${tex(block + '.png')}")` : 'none');
}

// ---------- Sidebar (tool "inventory") ----------
function renderSidebar() {
  const html = SECTIONS.map((s) => `
    <div class="sidebar-label">${esc(s.title)}</div>
    <div class="slot-grid">
      ${s.items.map((i) => `<a class="slot" href="#/tool/${i.id}" data-tool="${i.id}" aria-label="${esc(i.name)}"><span data-tool-icon="${i.id}" data-fallback="${i.icon}" data-size="36"></span></a>`).join('')}
      ${'<span class="slot empty"></span>'.repeat((4 - (s.items.length % 4)) % 4)}
    </div>`).join('');
  const box = document.getElementById('tool-slots');
  box.innerHTML = html;
  hydrateIcons(box);
  hydrateIcons(document.querySelector('.sidebar-home'));
  hydrateIcons(document.querySelector('.titlebar'));
}

// ---------- Tooltip ----------
const tooltip = document.getElementById('tooltip');
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tool]');
  if (!el) { tooltip.hidden = true; return; }
  const item = ALL_ITEMS.find((i) => i.id === el.dataset.tool);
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
    renderSidebar();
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
    const recent = JSON.parse(localStorage.getItem('mcstudio.recent') ?? '[]');
    const recentHTML = recent.length
      ? recent.map((p) => `<div class="tip">${esc(p.name)}</div>`).join('')
      : `<div class="empty-list">
           <span data-tool-icon="new-pack" data-fallback="pack" data-size="48"></span>
           <span>No packs yet</span>
           <span class="muted small">Packs you create or open will show up here.</span>
         </div>`;
    const player = getPlayer();

    return `
      ${texState().ready ? '' : downloadPanelHTML()}
      <div class="home-head">
        <div>
          <h1 class="h1">mcStudio</h1>
          <div class="sub">Resource packs and tools for Java Edition</div>
        </div>
        <span class="version">v${VERSION}${texState().version ? ` · textures ${esc(texState().version)}` : ''}</span>
      </div>

      <div class="home-grid">
        <section class="gui start">
          <h2 class="h2">Start</h2>
          <div class="menu-stack">
            <a class="btn btn-wide" href="#/tool/new-pack">New Resource Pack</a>
            <a class="btn btn-wide" href="#/tool/open-pack">Open Pack...</a>
            <div class="menu-row">
              <a class="btn" href="#/tool/pack-validator">Validate</a>
              <a class="btn" href="#/tool/pack-converter">Convert</a>
            </div>
            <div class="menu-row">
              <a class="btn" href="#/settings">Settings</a>
              <a class="btn" href="#/about">About</a>
            </div>
          </div>
        </section>

        <section class="gui player-panel">
          <div class="nametag" id="nametag">${esc(player.name || 'Steve')}</div>
          <div class="player-stage inset dark"><canvas id="player-canvas" width="240" height="300"></canvas></div>
          <form class="skin-form" id="skin-form">
            <input class="field" id="username" maxlength="16" placeholder="Username" value="${esc(player.name || '')}" spellcheck="false" autocomplete="off">
            <button class="btn btn-sm" type="submit">Load skin</button>
          </form>
          <div class="small skin-status" id="skin-status"></div>
        </section>

        <section class="gui recent">
          <h2 class="h2">Recent Packs</h2>
          <div class="inset">${recentHTML}</div>
        </section>
      </div>`;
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
      <section class="gui grow">
        <div class="inset dark workspace">
          <div>
            <span data-tool-icon="${item.id}" data-fallback="${item.icon}" data-size="96" class="inline-icon"></span>
            <div class="text-shadow gap-top">Not built yet</div>
            <div class="muted small">This is where the ${esc(item.name)} workspace will go.</div>
          </div>
        </div>
      </section>`;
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
  const canvas = document.getElementById('player-canvas');
  if (canvas) mountPlayer(canvas);
  if (document.getElementById('ver')) loadVersions();
}

// ---------- Events ----------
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
  renderSidebar();
  applySettings();
  window.addEventListener('hashchange', route);
  route();
}
boot();
