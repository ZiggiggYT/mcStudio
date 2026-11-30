// Official textures, downloaded from Mojang into the visitor's own browser
// storage and served by sw.js (see js/gamefiles.js). Never hosted on this site.

import { iconSVG } from './icons.js';
import { textureURL } from './gamefiles.js';

export const tex = (p) => textureURL(p);

// Tool id -> item texture. Falls back to the pixel icon from icons.js.
export const ITEM_ICONS = {
  'new-pack': 'item/writable_book',
  'texture-editor': 'item/brush',
  'model-editor': 'item/armor_stand',
  'sound-builder': 'item/music_disc_cat',
  'font-maker': 'item/name_tag',
  'pack-icon': 'item/painting',
  'pack-converter': 'item/compass_00',
  'pack-merger': 'item/bundle',
  'pack-validator': 'item/spyglass',
  'format-updater': 'item/experience_bottle',
  'texture-finder': 'item/ender_eye',
  'open-pack': 'item/chest_minecart',
  settings: 'item/redstone',
  home: 'item/book',
  about: 'item/book',
};

export const BACKGROUNDS = {
  Dirt: 'block/dirt',
  Stone: 'block/stone',
  Deepslate: 'block/deepslate',
  Planks: 'block/oak_planks',
};

const state = { ready: false, version: null };
export const texState = () => state;

/** Called once textures are on disk: switch the UI over to them. */
export function enableTextures(version) {
  state.ready = true;
  state.version = version;
  const root = document.documentElement;
  root.classList.add('mc');
  const vars = {
    '--t-button': 'gui/sprites/widget/button.png',
    '--t-button-hl': 'gui/sprites/widget/button_highlighted.png',
    '--t-button-off': 'gui/sprites/widget/button_disabled.png',
    '--t-slot': 'gui/sprites/container/slot.png',
    '--t-panel': '_mcstudio/panel.png',
    '--t-popup': 'gui/sprites/popup/background.png',
    '--t-field': 'gui/sprites/widget/text_field.png',
    '--t-field-hl': 'gui/sprites/widget/text_field_highlighted.png',
    '--t-xp-bg': 'gui/sprites/hud/experience_bar_background.png',
    '--t-xp': 'gui/sprites/hud/experience_bar_progress.png',
    '--t-inventory': 'gui/container/inventory.png',
    '--t-armor-helmet': 'gui/sprites/container/slot/helmet.png',
    '--t-armor-chestplate': 'gui/sprites/container/slot/chestplate.png',
    '--t-armor-leggings': 'gui/sprites/container/slot/leggings.png',
    '--t-armor-boots': 'gui/sprites/container/slot/boots.png',
    '--t-armor-shield': 'gui/sprites/container/slot/shield.png',
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, `url("${tex(v)}")`);
}

/**
 * Icon markup for a tool: the real item texture when available,
 * otherwise the original pixel-art icon.
 */
export function toolIcon(id, fallbackIcon, size = 36) {
  const item = ITEM_ICONS[id];
  if (state.ready && item) {
    return `<img class="item-icon" src="${tex(item + '.png')}" width="${size}" height="${size}" alt="" data-fallback="${fallbackIcon}" data-size="${size}">`;
  }
  return iconSVG(fallbackIcon, size);
}

// Swap broken item images for the fallback icon (inline onerror is blocked by CSP).
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.dataset.fallback) {
    img.outerHTML = iconSVG(img.dataset.fallback, Number(img.dataset.size) || 36);
  }
}, true);
