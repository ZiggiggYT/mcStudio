// Pixel-art icons drawn from character grids, rendered as crisp SVG.
// Each character maps to a color in the palette; '.' is transparent.
// All icons are original art (no game textures are bundled).

const PALETTE = {
  K: '#1a1030', // outline
  w: '#f4f1ff', // white
  y: '#f7c843', // yellow
  d: '#8a5a2b', // wood dark
  b: '#c48a4a', // wood light
  l: '#7ee081', // grass light
  m: '#7a5230', // dirt mid
  g: '#3fbf6a', // green
  c: '#5ec8ff', // cyan
  p: '#b36bff', // purple
  s: '#7fb4ff', // sky
  r: '#ff5d6c', // red
  e: '#dfe3ee', // light grey
};

export const ICONS = {
  pack: [
    '............',
    '.KKKKKKKKKK.',
    '.KbbbbbbbbK.',
    '.KKKKKKKKKK.',
    '.KbbbKKbbbK.',
    '.KbbKyyKbbK.',
    '.KddKyyKddK.',
    '.KbbbKKbbbK.',
    '.KbbbbbbbbK.',
    '.KddddddddK.',
    '.KKKKKKKKKK.',
    '............',
  ],
  brush: [
    '.........KK.',
    '........KwwK',
    '.......KwwK.',
    '......KwwK..',
    '.....KwwK...',
    '....KddK....',
    '...KddK.....',
    '..KppK......',
    '.KpppK......',
    'KpppK.......',
    'KppK........',
    '.KK.........',
  ],
  cube: [
    '.....KK.....',
    '...KKllKK...',
    '.KKllllllKK.',
    'KKllllllllKK',
    'KmmKKllKKddK',
    'KmmmmKKddddK',
    'KmmmmmdddddK',
    'KmmmmmdddddK',
    'KmmmmmdddddK',
    '.KKmmmdddKK.',
    '...KKmdKK...',
    '.....KK.....',
  ],
  note: [
    '......KK....',
    '......KcKK..',
    '......KcccKK',
    '......KcKKcK',
    '......KcK.KK',
    '......KcK...',
    '......KcK...',
    '...KKKKcK...',
    '..KcccccK...',
    '.KccccccK...',
    '.KcccccK....',
    '..KKKKK.....',
  ],
  font: [
    '............',
    '...KKKKKK...',
    '..KwwwwwwK..',
    '.KwwKKKKwwK.',
    '.KwwK..KwwK.',
    '.KwwKKKKwwK.',
    '.KwwwwwwwwK.',
    '.KwwKKKKwwK.',
    '.KwwK..KwwK.',
    '.KwwK..KwwK.',
    '.KKKK..KKKK.',
    '............',
  ],
  picture: [
    '............',
    'KKKKKKKKKKKK',
    'KddddddddddK',
    'KdssssssyydK',
    'KdssssssyydK',
    'KdsssssssslK',
    'KdssssgsssdK',
    'KdsssgggssdK',
    'KdsgggggggdK',
    'KddddddddddK',
    'KKKKKKKKKKKK',
    '............',
  ],
  convert: [
    '........K...',
    '........KK..',
    '.KKKKKKKKgK.',
    '.KgggggggggK',
    '.KKKKKKKKgK.',
    '........KK..',
    '...K....K...',
    '..KK........',
    '.KpKKKKKKKK.',
    'KpppppppppK.',
    '.KpKKKKKKKK.',
    '..KK........',
  ],
  merge: [
    '....KKKKKKKK',
    '....KppppppK',
    '..KKKKKKKKpK',
    '..KccccccKpK',
    'KKKKKKKKcKpK',
    'KggggggKcKpK',
    'KggggggKKKpK',
    'KggggggKKKKK',
    'KggggggK....',
    'KggggggK....',
    'KKKKKKKK....',
    '............',
  ],
  check: [
    '.KKKKKKKKKK.',
    '.KggggggggK.',
    '.KgggggggwK.',
    '.KggggggwwK.',
    '.KwggggwwgK.',
    '.KwwggwwggK.',
    '.KgwwwwgggK.',
    '..KgwwgggK..',
    '...KggggK...',
    '....KggK....',
    '.....KK.....',
    '............',
  ],
  upgrade: [
    '.....KK.....',
    '....KyyK....',
    '...KyyyyK...',
    '..KyyyyyyK..',
    '.KyyyyyyyyK.',
    'KKKKyyyyKKKK',
    '...KyyyyK...',
    '...KyyyyK...',
    '...KyyyyK...',
    '.KKKKKKKKKK.',
    '.KddddddddK.',
    '.KKKKKKKKKK.',
  ],
  search: [
    '..KKKK......',
    '.KccccK.....',
    'KcwccccK....',
    'KwccccccK...',
    'KccccccK....',
    'KccccccK....',
    '.KccccK.....',
    '..KKKKdK....',
    '......KddK..',
    '.......KddK.',
    '........KddK',
    '.........KK.',
  ],
  gear: [
    '.....KK.....',
    '..KK.KK.KK..',
    '..KKKeeKKK..',
    '...KeeeeK...',
    'KKKeeKKeeKKK',
    'KeeeK..KeeeK',
    'KeeeK..KeeeK',
    'KKKeeKKeeKKK',
    '...KeeeeK...',
    '..KKKeeKKK..',
    '..KK.KK.KK..',
    '.....KK.....',
  ],
  folder: [
    '............',
    'KKKKK.......',
    'KyyyyK......',
    'KKKKKKKKKKKK',
    'KyyyyyyyyyyK',
    'KyyyyyyyyyyK',
    'KyyyyyyyyyyK',
    'KyyyyyyyyyyK',
    'KddddddddddK',
    'KKKKKKKKKKKK',
    '............',
    '............',
  ],
  sun: [
    '.....y......',
    '.y...y...y..',
    '..y.....y...',
    '....yyy.....',
    '...yyyyy....',
    'yy.yyyyy.yy.',
    '...yyyyy....',
    '....yyy.....',
    '..y.....y...',
    '.y...y...y..',
    '.....y......',
    '............',
  ],
  moon: [
    '....KKKK....',
    '..KKwwwK....',
    '.KwwwwK.....',
    '.KwwwK......',
    'KwwwwK......',
    'KwwwwK......',
    'KwwwwK......',
    'KwwwwwK.....',
    '.KwwwwwKKKK.',
    '.KwwwwwwwwK.',
    '..KKwwwwKK..',
    '....KKKK....',
  ],
};

/** Build an SVG element string for an icon name. */
export function iconSVG(name, size = 48) {
  const grid = ICONS[name];
  if (!grid) return '';
  const h = grid.length;
  const w = grid[0].length;
  let rects = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = grid[y][x];
      if (ch === '.' || !PALETTE[ch]) continue;
      rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${PALETTE[ch]}"/>`;
    }
  }
  return `<svg class="px-icon" width="${size}" height="${size}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
