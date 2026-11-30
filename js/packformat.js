// Works out the resource pack format for any Java Edition release by reading
// the small version.json inside that version's official client jar on
// Mojang's servers, using HTTP range requests (about 100 KB instead of 40 MB).

import { readEOCD, parseCentral, entryData, inflate } from './zip.js';
import { getVersionMeta } from './gamefiles.js';

const CACHE_KEY = 'mcstudio.packFormats';

// Versions older than 1.14 have no version.json. Formats from the official changelogs.
function legacyFormat(id) {
  const [, minor = 0] = id.split('.').map(Number);
  if (minor <= 8) return 1;   // 1.6.1 – 1.8.9
  if (minor <= 10) return 2;  // 1.9 – 1.10.2
  if (minor <= 12) return 3;  // 1.11 – 1.12.2
  return 4;                   // 1.13 – 1.13.2
}

async function range(url, start, end) {
  const res = await fetch(url, { headers: { Range: `bytes=${start}-${end}` } });
  if (res.status !== 206) throw new Error(`Range request failed (HTTP ${res.status})`);
  return res.arrayBuffer();
}

async function readVersionJson(client) {
  const { url, size } = client;
  const tailStart = Math.max(0, size - 66000);
  const tail = await range(url, tailStart, size - 1);
  const { count, cdSize, cdOffset } = readEOCD(tail);

  // Central directory: reuse the tail if it's already inside it.
  const cd = cdOffset >= tailStart
    ? tail.slice(cdOffset - tailStart, cdOffset - tailStart + cdSize)
    : await range(url, cdOffset, cdOffset + cdSize - 1);
  const entry = parseCentral(cd, 0, count).find((e) => e.name === 'version.json');
  if (!entry) return null;

  const chunk = await range(url, entry.localOffset, entry.localOffset + 30 + 512 + entry.compSize);
  const blob = await inflate(entryData(chunk, entry, entry.localOffset), entry.method);
  return JSON.parse(await blob.text());
}

/**
 * Pack format for a version: { major, minor, legacy } where
 * legacy = true means the old single "pack_format" number (before 1.21.9).
 */
export async function packFormatFor(versionId) {
  const cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  if (cache[versionId]) return cache[versionId];

  // Releases before 1.14 have no version.json: use the known table.
  const [maj, min] = versionId.split('.').map(Number);
  const old = maj === 1 && min < 14;
  const meta = old ? null : await getVersionMeta(versionId);
  const info = meta?.downloads?.client ? await readVersionJson(meta.downloads.client) : null;
  const pv = info?.pack_version;

  let result;
  if (pv && typeof pv === 'object' && 'resource_major' in pv) {
    result = { major: pv.resource_major, minor: pv.resource_minor ?? 0, legacy: false };
  } else if (pv && typeof pv === 'object' && 'resource' in pv) {
    result = { major: pv.resource, minor: 0, legacy: true };
  } else if (typeof pv === 'number') {
    result = { major: pv, minor: 0, legacy: true };
  } else {
    result = { major: legacyFormat(versionId), minor: 0, legacy: true };
  }

  cache[versionId] = result;
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  return result;
}

/**
 * The "pack" object for pack.mcmeta.
 * 1.21.9+ (format 65+) uses min_format/max_format; older versions use pack_format.
 */
export function packSection(format, description) {
  if (format.legacy || format.major < 65) {
    return { pack_format: format.major, description };
  }
  const f = format.minor ? [format.major, format.minor] : format.major;
  return { description, min_format: f, max_format: f };
}
