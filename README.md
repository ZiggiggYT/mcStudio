# mcStudio

A free website for making Minecraft: Java Edition resource packs, plus other handy pack tools.

> Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.

It's a plain static site (HTML, CSS, JavaScript): no build step and no server code.

## Run it locally

Service workers need `http://localhost` or HTTPS, so open it through a local server, not by double-clicking the file:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, then choose `main` and `/ (root)`.
3. The site appears at `https://<your-username>.github.io/<repo-name>/`.

## Minecraft textures

This site never hosts Mojang's files. When a visitor clicks **Download**, their browser:

1. fetches the official client jar for the chosen version straight from Mojang (`piston-meta.mojang.com` / `piston-data.mojang.com`, which allow browser requests),
2. checks its SHA-1,
3. unzips **only** `assets/minecraft/textures/` in the browser (`js/zip.js`, using the built-in `DecompressionStream`),
4. stores the textures in that browser's Cache Storage.

`sw.js` (a service worker) then serves them at `./mc/textures/<path>`, so `<img>` tags and CSS can use them like normal files.
Until they're downloaded, or in browsers that block storage, the original pixel icons are used instead.

Skins are loaded by username from mc-heads.net, because Mojang's skin API doesn't allow requests from web pages.

**Never commit textures or screenshots containing them to this repo.**

## Project layout

```
index.html             Page shell: top bar, tool sidebar, main view, footer
sw.js                  Service worker that serves downloaded textures
css/styles.css         In-game GUI theme (plus texture mode when textures exist)
js/renderer.js         Tool catalogue, sidebar, tooltips, router, views, settings
js/gamefiles.js        Downloads the game jar from Mojang and stores textures
js/zip.js              Tiny zip reader
js/textures.js         Texture mode switch + tool -> item texture map
js/player.js           3D player and skin lookup
js/icons.js            Original pixel-art icons (fallback)
vendor/skinview3d/     skinview3d bundle (MIT)
assets/fonts/          Monocraft (SIL Open Font License)
```

## Adding a tool

Add an entry to `SECTIONS` in `js/renderer.js` (`id`, `name`, `icon`, `desc`) and, optionally,
an item texture for it in `ITEM_ICONS` in `js/textures.js`.
It appears as a slot in the sidebar and opens at `#/tool/<id>`.
