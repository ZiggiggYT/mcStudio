// Minimal ZIP reader + writer for the browser.
// Reading inflates entries with the built-in DecompressionStream.
// Writing stores files uncompressed (pack files are small PNG/JSON), which
// every zip tool and Minecraft itself can open.

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function findEOCD(dv) {
  const min = Math.max(0, dv.byteLength - 65557);
  for (let i = dv.byteLength - 22; i >= min; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) return i;
  }
  throw new Error('Not a valid zip/jar file');
}

/**
 * Read the end-of-central-directory record from the last ~64 KB of a zip.
 * `tail` is an ArrayBuffer holding the end of the file.
 */
export function readEOCD(tail) {
  const dv = new DataView(tail);
  const eocd = findEOCD(dv);
  let count = dv.getUint16(eocd + 10, true);
  let cdSize = dv.getUint32(eocd + 12, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported for partial reads');
  }
  return { count, cdSize, cdOffset };
}

/** Parse `count` central-directory records starting at byte `start` of `buffer`. */
export function parseCentral(buffer, start, count) {
  const dv = new DataView(buffer);
  const decoder = new TextDecoder();
  const entries = [];
  let p = start;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== SIG_CENTRAL) throw new Error('Corrupt zip directory');
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    entries.push({
      name: decoder.decode(new Uint8Array(buffer, p + 46, nameLen)),
      method: dv.getUint16(p + 10, true),
      compSize: dv.getUint32(p + 20, true),
      size: dv.getUint32(p + 24, true),
      localOffset: dv.getUint32(p + 42, true),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** List entries of a whole zip in memory: [{ name, method, compSize, size, localOffset }] */
export function listEntries(buffer) {
  const dv = new DataView(buffer);
  const eocd = findEOCD(dv);
  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  if ((count === 0xffff || cdOffset === 0xffffffff) && eocd >= 20 && dv.getUint32(eocd - 20, true) === SIG_ZIP64_LOCATOR) {
    const z64 = Number(dv.getBigUint64(eocd - 20 + 8, true));
    count = Number(dv.getBigUint64(z64 + 32, true));
    cdOffset = Number(dv.getBigUint64(z64 + 48, true));
  }
  return parseCentral(buffer, cdOffset, count);
}

/** Inflate raw-deflate bytes (or return stored bytes) as a Blob. */
export async function inflate(bytes, method, type = 'application/octet-stream') {
  if (method === 0) return new Blob([bytes], { type });
  if (method !== 8) throw new Error('Unsupported zip compression');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Blob([await new Response(stream).blob()], { type });
}

/**
 * Get an entry's compressed bytes from a buffer holding its local header.
 * `base` is the absolute file offset where `buffer` starts.
 */
export function entryData(buffer, entry, base = 0) {
  const dv = new DataView(buffer);
  const at = entry.localOffset - base;
  if (dv.getUint32(at, true) !== SIG_LOCAL) throw new Error('Corrupt zip entry');
  const nameLen = dv.getUint16(at + 26, true);
  const extraLen = dv.getUint16(at + 28, true);
  return new Uint8Array(buffer, at + 30 + nameLen + extraLen, entry.compSize);
}

/** Read one entry's bytes from a whole zip in memory as a Blob. */
export function readEntry(buffer, entry, type) {
  return inflate(entryData(buffer, entry), entry.method, type);
}

// ---------- Writer ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/**
 * Build a zip. `files`: [{ path, data }] where data is a string, Uint8Array or
 * ArrayBuffer; a path ending in "/" is an (empty) folder. Returns a Blob.
 */
export function createZip(files) {
  const enc = new TextEncoder();
  const { time, date } = dosDateTime();
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const f of files) {
    const name = enc.encode(f.path);
    const isDir = f.path.endsWith('/');
    const data = isDir ? new Uint8Array(0)
      : typeof f.data === 'string' ? enc.encode(f.data)
      : f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, SIG_LOCAL, true);
    local.setUint16(4, 20, true);       // version needed
    local.setUint16(6, 0x0800, true);   // UTF-8 names
    local.setUint16(8, 0, true);        // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    chunks.push(local.buffer, name, data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, SIG_CENTRAL, true);
    cen.setUint16(4, 20, true);          // made by: MS-DOS (plain attributes, no Unix perms)
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(38, isDir ? 0x10 : 0x20, true); // DOS directory / archive attribute
    cen.setUint32(42, offset, true);
    central.push(cen.buffer, name);

    offset += 30 + name.length + data.length;
  }

  const cdSize = central.reduce((n, c) => n + c.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, SIG_EOCD, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end.buffer], { type: 'application/zip' });
}
