/**
 * Authentic 16-bit pixel-art 6-stage Screen Transition renderer
 * modeled directly after the user's Pixel Rider storyboard (IMG_2834):
 *  01 START WIPE       — Layered right-pointing cyan/navy pixel chevrons
 *  02 SWEEP            — Diagonal cyan checkered ribbon + crimson-gold energy stripe
 *  03 CENTER EMBLEM    — Golden V-crest Rider emblem, PIXEL RIDER plaque & LOADING bar
 *  04 TRANSITION FLASH — Cyan 8-point starburst, red shockwave ring & Rider silhouette
 *  05 REVEAL           — Layered left-pointing cyan/navy chevrons wiping right to reveal
 *  06 STAGE READY      — Crisp cyan-framed READY / GO! pixel plaque
 *
 * Uses strictly integer-snapped fillRect calls and cached offscreen pixel sprites
 * (zero anti-aliased paths or expensive CSS filters) for razor-sharp 16-bit pixels
 * and smooth 60fps performance on mobile devices.
 */

export interface TransitionRenderOptions {
  fast: boolean;
  showReadyBanner: boolean;
  readyText: string;
}

// 4x4 Bayer dithering matrix normalized to 0..15 for crisp retro shading
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// Crisp 5x7 uppercase pixel bitmap font (each row is a 5-bit mask)
const FONT_5X7: Record<string, number[]> = {
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01111, 0b10000, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b11111],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '0': [0b01110, 0b10011, 0b10101, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b01110, 0b10000, 0b11110, 0b10001, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
  '/': [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  ':': [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
  '>': [0b10000, 0b11000, 0b11100, 0b11110, 0b11100, 0b11000, 0b10000],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

function measurePixelText(text: string, scale: number, letterGap = 1): number {
  if (!text.length) return 0;
  return (text.length * (5 + letterGap) - letterGap) * scale;
}

function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  scale: number,
  colorTop: string,
  colorMid?: string,
  colorBottom?: string,
  shadowColor?: string,
  letterGap = 1
) {
  const upper = text.toUpperCase();
  const sx = x | 0;
  const sy = y | 0;
  const step = (5 + letterGap) * scale;

  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    const gx = sx + i * step;

    if (shadowColor) {
      ctx.fillStyle = shadowColor;
      for (let r = 0; r < 7; r++) {
        const bits = glyph[r];
        if (!bits) continue;
        for (let c = 0; c < 5; c++) {
          if (bits & (1 << (4 - c))) {
            ctx.fillRect(gx + c * scale, sy + r * scale + scale, scale, scale);
          }
        }
      }
    }

    for (let r = 0; r < 7; r++) {
      const bits = glyph[r];
      if (!bits) continue;
      if (colorMid && colorBottom) {
        ctx.fillStyle = r <= 1 ? colorTop : r <= 4 ? colorMid : colorBottom;
      } else {
        ctx.fillStyle = colorTop;
      }
      for (let c = 0; c < 5; c++) {
        if (bits & (1 << (4 - c))) {
          ctx.fillRect(gx + c * scale, sy + r * scale, scale, scale);
        }
      }
    }
  }
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const p = 1 - clamp01(t);
  return 1 - p * p * p;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Draw a notched-corner beveled pixel plaque (used for PIXEL RIDER and READY / GO!).
 */
function drawPixelPlaque(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  borderMain: string,
  borderTop: string,
  borderBottom: string,
  outerOutline = '#03080F'
) {
  const ix = x | 0;
  const iy = y | 0;
  const iw = w | 0;
  const ih = h | 0;

  // Outer dark outline (notched 2px corners)
  ctx.fillStyle = outerOutline;
  ctx.fillRect(ix + 1, iy - 1, iw - 2, ih + 2);
  ctx.fillRect(ix - 1, iy + 1, iw + 2, ih - 2);
  ctx.fillRect(ix, iy, iw, ih);

  // Main border shell
  ctx.fillStyle = borderMain;
  ctx.fillRect(ix + 2, iy, iw - 4, ih);
  ctx.fillRect(ix, iy + 2, iw, ih - 4);
  ctx.fillRect(ix + 1, iy + 1, iw - 2, ih - 2);

  // Top highlight & bottom bevel
  ctx.fillStyle = borderTop;
  ctx.fillRect(ix + 2, iy, iw - 4, 1);
  ctx.fillStyle = borderBottom;
  ctx.fillRect(ix + 2, iy + ih - 1, iw - 4, 1);

  // Inner dark fill
  ctx.fillStyle = fill;
  ctx.fillRect(ix + 2, iy + 2, iw - 4, ih - 4);
  ctx.fillRect(ix + 1, iy + 3, iw - 2, ih - 6);

  // Subtle top interior sheen line
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(ix + 2, iy + 2, iw - 4, 1);
}

/**
 * Palette for the sculpted golden Kamen Rider V-Crest emblem (Panel 03).
 */

const EMBLEM_PALETTE: Record<string, string> = {
  k: '#160803',
  b: '#78280E',
  r: '#B9380C',
  o: '#F97316',
  a: '#F59E0B',
  g: '#FACC15',
  y: '#FEF08A',
  w: '#FFFDF0',
};

/**
 * Heroic Kamen Rider henshin-stance silhouette (Panel 04), 34x48 pixels.
 * Classic stance: twin antennae, glowing red compound eyes, right hand raised,
 * left fist angled down-right, silver/red Typhoon belt, wide planted boots.
 *  . = transparent
 *  # = jet black silhouette (auto-outlined with 1px bright cyan rim-light!)
 *  e = glowing crimson eye (#EF4444)
 *  p = bright pink-white eye glint (#FECACA)
 *  s = silver belt strap (#CBD5E1)
 *  t = glowing red typhoon buckle (#EF4444)
 *  w = white buckle glint (#FFFFFF)
 */
const RIDER_SILHOUETTE_ROWS: string[] = [
  '.............#......#.............',
  '.............#......#.............',
  '..............#....#..............',
  '..............#....#..............',
  '..............######..............',
  '.............########.............',
  '.............#pe##ep#.............',
  '.............#ee##ee#.............',
  '.............########.............',
  '..............######..............',
  '.......##......####...............',
  '......###.....######..............',
  '......###...##########............',
  '......####.############...........',
  '......####.#############..........',
  '.......#################..........',
  '.......##################.........',
  '........####..######..###.........',
  '.........##...######..####........',
  '..............######...###........',
  '...............######..###........',
  '...............######..####.......',
  '...............######...###.......',
  '...............######...###.......',
  '..............sssttwss...##.......',
  '..............ssstttss............',
  '..............########............',
  '.............##########...........',
  '.............##########...........',
  '............#####..#####..........',
  '............#####..#####..........',
  '...........#####....#####.........',
  '...........#####....#####.........',
  '..........#####......#####........',
  '..........####........####........',
  '.........#####........#####.......',
  '.........####..........####.......',
  '........#####..........#####......',
  '........####............####......',
  '.......#####............#####.....',
  '.......####..............####.....',
  '.......####..............####.....',
  '......#####..............#####....',
  '......####................####....',
  '......####................####....',
  '.....#####................#####...',
  '.....#####................#####...',
  '....######................######..',
];

let cachedEmblemCanvas: HTMLCanvasElement | null = null;
let cachedRiderCanvas: HTMLCanvasElement | null = null;

function getEmblemCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedEmblemCanvas) return cachedEmblemCanvas;

  const size = 44;
  const cx = 22;
  const cy = 22;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  // 1. Crisp golden halo ring behind the V-crest (matches Panel 03)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 12.6 && d <= 18.4) {
        if (d < 13.7 || d > 17.3) {
          ctx.fillStyle = '#4A1D08';
        } else {
          // Metallic directional shading around the ring
          const shade = dx * -0.55 + dy * -0.75;
          if (shade > 9) ctx.fillStyle = '#FFFBEB';
          else if (shade > 3) ctx.fillStyle = '#FEF08A';
          else if (shade > -4) ctx.fillStyle = '#FACC15';
          else if (shade > -10) ctx.fillStyle = '#F59E0B';
          else ctx.fillStyle = '#B45309';
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Dark inner cutout disc for high-contrast V-crest legibility
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 12.6) {
        ctx.fillStyle = d > 9.5 ? '#1B110A' : '#0E0A08';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 2. Sculpted symmetric Kamen Rider V-crest & faceted visor emblem (matches Panel 03)
  const grid: (string | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const setSym = (lx: number, y: number, color: string) => {
    const rx = size - 1 - lx;
    if (y >= 0 && y < size && lx >= 0 && lx < size) {
      grid[y][lx] = color;
      grid[y][rx] = color;
    }
  };

  // Fill angled V-horn wings (sweeping from top-outer down-inward to forehead center)
  for (let i = 0; i <= 15; i++) {
    const x = 5 + i;
    const topY = Math.round(4 + i * 0.62);
    const botY = Math.round(12 + i * 0.42);
    for (let y = topY; y <= botY; y++) {
      const rel = (y - topY) / Math.max(1, botY - topY);
      const col =
        rel < 0.22 ? 'y' : rel < 0.48 ? 'g' : rel < 0.72 ? 'a' : rel < 0.88 ? 'o' : 'r';
      setSym(x, y, col);
    }
  }
  // Tapered flared tips of V-horns
  for (let i = 0; i < 4; i++) {
    setSym(4 - (i >> 1), 3 + i, i === 0 ? 'w' : 'y');
  }

  // Central diamond crest (forehead jewel & vertical nose bridge)
  for (let y = 10; y <= 24; y++) {
    const halfW = y <= 14 ? (y - 10) * 0.55 + 0.4 : Math.max(1, 2.6 - (y - 14) * 0.14);
    for (let dx = 0; dx <= Math.floor(halfW); dx++) {
      const col = y <= 13 ? 'w' : dx === 0 ? 'y' : y <= 18 ? 'g' : 'o';
      setSym(21 - dx, y, col);
    }
  }

  // Twin bold angular geometric compound-eye / visor plates
  for (let y = 17; y <= 29; y++) {
    const t = (y - 17) / 12;
    const xOuter = Math.round(8 + t * 4.5);
    const xInner = Math.round(19 - (t < 0.4 ? t * 2 : (1 - t) * 1.5));
    for (let x = xOuter; x <= xInner; x++) {
      // Leave crisp hollow/dark visor cutout inside the golden metallic frame
      const distOuter = x - xOuter;
      const distInner = xInner - x;
      const distTop = y - 17;
      const distBot = 29 - y;
      const isFrame = distOuter <= 1 || distInner <= 1 || distTop <= 1 || distBot <= 1;
      if (isFrame) {
        const col =
          distTop <= 1 ? 'y' : distOuter <= 1 ? 'g' : distBot <= 1 ? 'r' : 'a';
        setSym(x, y, col);
      } else {
        // Dark metallic navy-bronze recess inside eye opening
        grid[y][x] = 'k';
        grid[y][size - 1 - x] = 'k';
      }
    }
  }

  // Lower jaw / angular Rider mouthpiece crest extending below ring center
  for (let y = 26; y <= 38; y++) {
    const t = (y - 26) / 12;
    const xOuter = Math.round(13 + t * 5.2);
    const xInner = Math.round(20 - (t < 0.7 ? 1 : 0));
    for (let x = xOuter; x <= xInner; x++) {
      const isEdge = x === xOuter || x === xInner || y === 38 || y === 26;
      const col = isEdge ? (y < 31 ? 'g' : 'a') : y < 32 ? 'o' : 'r';
      setSym(x, y, col);
    }
  }

  // Blend subtle top highlight & ensure crisp 1px dark outline around the entire crest
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  ctx.fillStyle = '#160803';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x] !== null) continue;
      let touches = false;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size && grid[ny][nx] !== null) {
          touches = true;
          break;
        }
      }
      if (touches) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const key = grid[y][x];
      if (!key) continue;
      ctx.fillStyle = EMBLEM_PALETTE[key] || '#FACC15';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  cachedEmblemCanvas = canvas;
  return canvas;
}

function getRiderSilhouetteCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedRiderCanvas) return cachedRiderCanvas;

  const srcH = RIDER_SILHOUETTE_ROWS.length;
  const srcW = RIDER_SILHOUETTE_ROWS[0].length;
  const pad = 2;
  const canvas = document.createElement('canvas');
  canvas.width = srcW + pad * 2;
  canvas.height = srcH + pad * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  const isSolid = (x: number, y: number) => {
    if (y < 0 || y >= srcH || x < 0 || x >= srcW) return false;
    return RIDER_SILHOUETTE_ROWS[y][x] !== '.';
  };

  // Pass 1: 1px crisp electric-cyan rim light around the silhouette
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (let y = -1; y <= srcH; y++) {
    for (let x = -1; x <= srcW; x++) {
      if (isSolid(x, y)) continue;
      let touches = false;
      for (const [dx, dy] of dirs) {
        if (isSolid(x + dx, y + dy)) {
          touches = true;
          break;
        }
      }
      if (touches) {
        ctx.fillStyle = (x + y) % 3 === 0 ? '#BAE6FD' : '#38BDF8';
        ctx.fillRect(x + pad, y + pad, 1, 1);
      }
    }
  }

  // Pass 2: Jet-black Rider body + glowing red compound eyes & typhoon belt
  for (let y = 0; y < srcH; y++) {
    const row = RIDER_SILHOUETTE_ROWS[y];
    for (let x = 0; x < srcW; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      if (ch === '#') ctx.fillStyle = '#03070E';
      else if (ch === 'e') ctx.fillStyle = '#EF4444';
      else if (ch === 'p') ctx.fillStyle = '#FECACA';
      else if (ch === 's') ctx.fillStyle = '#CBD5E1';
      else if (ch === 't') ctx.fillStyle = '#EF4444';
      else if (ch === 'w') ctx.fillStyle = '#FFFFFF';
      else continue;
      ctx.fillRect(x + pad, y + pad, 1, 1);
    }
  }

  cachedRiderCanvas = canvas;
  return canvas;
}

function drawNextTag(ctx: CanvasRenderingContext2D, vw: number, vh: number, blinkOn: boolean) {
  if (!blinkOn) return;
  const label = 'NEXT >';
  const scale = 1;
  const w = measurePixelText(label, scale, 1);
  const x = vw - w - 9;
  const y = vh - 12;
  drawPixelText(ctx, label, x, y, scale, '#D6F6FF', undefined, undefined, '#040B14', 1);
}

/**
 * Shared layered chevron curtain drawer.
 * direction = 'RIGHT': Panel 01 (covers x <= edgeX, bright leading apex pointing right)
 * direction = 'LEFT' : Panel 05 (covers x >= edgeX, bright leading apex pointing left)
 */
const CHEVRON_BANDS: ReadonlyArray<[number, number, string, string?]> = [
  [96, 108, '#0D2640'],
  [72, 84, '#113A5E'],
  [48, 61, '#185E8B', '#113A5E'],
  [24, 38, '#238EB8', '#185E8B'],
  [2, 17, '#3ECDE0', '#238EB8'],
  [0, 2, '#7FF0FF'],
];

function drawChevronCurtain(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  tipX: number,
  direction: 'RIGHT' | 'LEFT'
) {
  const cy = (vh / 2) | 0;
  const slope = 0.92;

  for (let y = 0; y < vh; y++) {
    const dy = y > cy ? y - cy : cy - y;
    const edgeX =
      direction === 'RIGHT' ? Math.round(tipX - dy * slope) : Math.round(tipX + dy * slope);

    if (direction === 'RIGHT') {
      if (edgeX <= 0) continue;
      const clampRight = Math.min(vw, edgeX);
      // Solid deep navy behind the chevron stripes
      ctx.fillStyle = '#081320';
      ctx.fillRect(0, y, clampRight, 1);

      // 5 receding chevron stripes matching Panel 01
      for (const [dStart, dEnd, color, ditherAlt] of CHEVRON_BANDS) {
        const bx0 = Math.max(0, edgeX - dEnd);
        const bx1 = Math.min(vw, edgeX - dStart);
        if (bx1 <= bx0) continue;
        ctx.fillStyle = color;
        ctx.fillRect(bx0, y, bx1 - bx0, 1);
        // Subtle 2px dithered trailing edge inside brighter bands
        if (ditherAlt && bx0 + 2 <= bx1) {
          const bRow = BAYER_4[y & 3];
          ctx.fillStyle = ditherAlt;
          for (let px = bx0; px < bx0 + 3 && px < bx1; px++) {
            const thresh = (px - bx0) * 5 + 3;
            if (bRow[px & 3] >= thresh) {
              ctx.fillRect(px, y, 1, 1);
            }
          }
        }
      }
    } else {
      if (edgeX >= vw) continue;
      const clampLeft = Math.max(0, edgeX);
      ctx.fillStyle = '#081320';
      ctx.fillRect(clampLeft, y, vw - clampLeft, 1);

      for (const [dStart, dEnd, color, ditherAlt] of CHEVRON_BANDS) {
        const bx0 = Math.max(0, edgeX + dStart);
        const bx1 = Math.min(vw, edgeX + dEnd);
        if (bx1 <= bx0) continue;
        ctx.fillStyle = color;
        ctx.fillRect(bx0, y, bx1 - bx0, 1);
        if (ditherAlt && bx1 - 2 >= bx0) {
          const bRow = BAYER_4[y & 3];
          ctx.fillStyle = ditherAlt;
          for (let px = bx1 - 3; px < bx1; px++) {
            if (px < bx0) continue;
            const thresh = (bx1 - 1 - px) * 5 + 3;
            if (bRow[px & 3] >= thresh) {
              ctx.fillRect(px, y, 1, 1);
            }
          }
        }
      }
    }
  }
}

/**
 * Panel 02: Diagonal cyan racing checkerboard ribbon + crimson-gold energy stripe.
 */
function drawSweepStage(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  local: number
) {
  const cy = (vh / 2) | 0;
  ctx.fillStyle = '#081320';
  ctx.fillRect(0, 0, vw, vh);

  const diagCenter = -60 + easeInOutQuad(local) * (vw + 120);
  const halfW = 36;
  const scrollV = Math.floor(local * 32);

  for (let y = 0; y < vh; y++) {
    const centerX = Math.round(diagCenter + (cy - y) * 0.96);
    const nearCenterY = Math.abs(y - cy) < 28;
    const v = Math.floor((y + scrollV) / 9);

    // Outer thin diagonal pinstripes
    const p1L = centerX - halfW - 5;
    const p1R = centerX + halfW + 4;
    ctx.fillStyle = '#1E608C';
    if (p1L >= 0 && p1L < vw) ctx.fillRect(p1L, y, 2, 1);
    if (p1R >= 0 && p1R < vw) ctx.fillRect(p1R, y, 2, 1);

    const p2L = centerX - halfW - 10;
    const p2R = centerX + halfW + 9;
    ctx.fillStyle = '#113754';
    if (p2L >= 0 && p2L < vw) ctx.fillRect(p2L, y, 1, 1);
    if (p2R >= 0 && p2R < vw) ctx.fillRect(p2R, y, 1, 1);

    // Main checkered ribbon
    const rx0 = Math.max(0, centerX - halfW);
    const rx1 = Math.min(vw, centerX + halfW);
    if (rx1 > rx0) {
      const cellW = 10;
      let x = rx0;
      while (x < rx1) {
        const dx = x - (centerX - halfW);
        const u = Math.floor(dx / cellW);
        const nextBoundary = Math.min(rx1, centerX - halfW + (u + 1) * cellW);
        const isLight = ((u + v) & 1) === 0;
        if (isLight) {
          ctx.fillStyle = nearCenterY ? '#6BE4F5' : '#45C4DA';
        } else {
          ctx.fillStyle = nearCenterY ? '#24739F' : '#184E73';
        }
        ctx.fillRect(x, y, nextBoundary - x, 1);
        x = nextBoundary;
      }
      // Crisp cyan rails along both edges of the ribbon
      ctx.fillStyle = '#55DCF0';
      if (centerX - halfW >= 0 && centerX - halfW < vw) ctx.fillRect(centerX - halfW, y, 2, 1);
      if (centerX + halfW - 2 >= 0 && centerX + halfW - 2 < vw) {
        ctx.fillRect(centerX + halfW - 2, y, 2, 1);
      }
    }
  }

  // Horizontal crimson-to-gold blazing speed stripe across the center
  const openRatio = clamp01(local * 4.5);
  const barHalfH = Math.max(2, Math.round(11 * openRatio));
  const topY = cy - barHalfH;
  const barH = barHalfH * 2;

  // Outer red laser pinstripes
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(0, topY - 3, vw, 1);
  ctx.fillRect(0, topY + barH + 2, vw, 1);

  // Red stripe background
  ctx.fillStyle = '#8A151B';
  ctx.fillRect(0, topY, vw, barH);
  ctx.fillStyle = '#C81E24';
  ctx.fillRect(0, topY + 2, vw, Math.max(1, barH - 4));
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(0, topY, vw, 1);
  ctx.fillRect(0, topY + barH - 1, vw, 1);

  // Racing gold-orange chevron arrowheads embedded inside the red stripe
  const arrowShift = Math.floor(local * 210);
  const spacing = 14;
  for (let y = topY + 2; y < topY + barH - 2; y++) {
    const dy = Math.abs(y - cy);
    for (let base = ((arrowShift % spacing) - spacing); base < vw + spacing; base += spacing) {
      const ax = base - dy;
      if (ax + 4 < 0 || ax >= vw) continue;
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(ax, y, 3, 1);
      ctx.fillStyle = '#F97316';
      ctx.fillRect(ax - 2, y, 2, 1);
    }
  }

  // Central blazing golden-white core beam sweeping across
  const coreSpan = Math.round(vw * (0.28 + easeOutCubic(local) * 0.44));
  const coreX = ((vw - coreSpan) / 2 + (local - 0.5) * 40) | 0;
  ctx.fillStyle = '#F97316';
  ctx.fillRect(coreX - 10, cy - Math.max(2, barHalfH - 2), coreSpan + 20, Math.max(4, barH - 4));
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(coreX - 4, cy - Math.max(2, barHalfH - 4), coreSpan + 8, Math.max(4, barH - 8));
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(coreX, cy - Math.max(1, barHalfH - 6), coreSpan, Math.max(2, barH - 12));
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(coreX + 8, cy - 1, Math.max(8, coreSpan - 16), 2);

  drawNextTag(ctx, vw, vh, true);
}

/**
 * Panel 03: Center golden V-crest emblem, PIXEL RIDER plaque, LOADING text & segmented bar.
 */
function drawCenterEmblemStage(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  local: number
) {
  const cx = (vw / 2) | 0;
  const cy = (vh / 2) | 0;

  // Deep navy tactical backdrop
  ctx.fillStyle = '#07111D';
  ctx.fillRect(0, 0, vw, vh);

  // Subtle pixel checkerboard along the left and right wings (fading toward center)
  const tile = 6;
  const fadeStart = Math.round(vw * 0.14);
  const fadeEnd = Math.round(vw * 0.34);
  for (let ty = 0; ty < vh; ty += tile) {
    for (let tx = 0; tx < vw; tx += tile) {
      const dist = Math.abs(tx + tile / 2 - cx);
      if (dist < fadeStart) continue;
      if ((((tx / tile) | 0) + ((ty / tile) | 0)) % 2 !== 0) continue;
      if (dist < fadeEnd) {
        const ratio = (dist - fadeStart) / Math.max(1, fadeEnd - fadeStart);
        if (ratio < 0.5 && ((tx + ty) % 12 !== 0)) continue;
        ctx.fillStyle = '#0A1727';
      } else {
        ctx.fillStyle = '#0D1D31';
      }
      ctx.fillRect(tx, ty, tile, tile);
    }
  }

  // Pixel-stepped horizontal golden gleam behind emblem
  const emblemCy = cy - 22;
  const pulse = Math.sin(local * Math.PI * 4) * 0.5 + 0.5;
  const flareHalfW = Math.round(64 + pulse * 14);
  ctx.fillStyle = '#3B2308';
  ctx.fillRect(cx - flareHalfW, emblemCy - 2, flareHalfW * 2, 5);
  ctx.fillStyle = '#92400E';
  ctx.fillRect(cx - Math.round(flareHalfW * 0.78), emblemCy - 2, Math.round(flareHalfW * 1.56), 4);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(cx - Math.round(flareHalfW * 0.56), emblemCy - 1, Math.round(flareHalfW * 1.12), 2);
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(cx - Math.round(flareHalfW * 0.34), emblemCy, Math.round(flareHalfW * 0.68), 1);

  // Golden V-crest pixel emblem (44x44 baked sprite drawn crisp at 2x = 88x88? Wait: 78x78 or 2x 88x88)
  // On 180px height, 1.5x isn't integer; let's keep 2x = 88x88 for exact 1:1 square pixels?
  // 88px centered at cy-24 leaves top=22, bottom=110; plaque at 104..122, LOADING at 128, bar at 138..146! Perfect fit!
  const emblem = getEmblemCanvas();
  if (emblem) {
    const enterPop = local < 0.14 ? Math.round((1 - easeOutCubic(local / 0.14)) * 5) : 0;
    const drawW = emblem.width * 2;
    const drawH = emblem.height * 2;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      emblem,
      Math.round(cx - drawW / 2),
      Math.round(emblemCy - drawH / 2 + enterPop),
      drawW,
      drawH
    );
  }

  // Tiny twinkling 4-point gold pixel sparkles flanking the emblem
  const sparkCoords: Array<[number, number, number]> = [
    [-46, -26, 0],
    [45, -24, 0.33],
    [-42, 6, 0.66],
    [44, 4, 0.18],
  ];
  for (const [sx, sy, phase] of sparkCoords) {
    const cycle = (local * 2.5 + phase) % 1;
    if (cycle < 0.55) {
      const px = cx + sx;
      const py = emblemCy + sy;
      ctx.fillStyle = cycle < 0.25 ? '#FEFCE8' : '#FACC15';
      ctx.fillRect(px, py, 1, 1);
      if (cycle > 0.1 && cycle < 0.4) {
        ctx.fillRect(px - 1, py, 3, 1);
        ctx.fillRect(px, py - 1, 1, 3);
      }
    }
  }

  // PIXEL RIDER golden beveled plaque
  const titleText = 'PIXEL RIDER';
  const titleW = measurePixelText(titleText, 1, 2);
  const plaqueW = titleW + 22;
  const plaqueH = 19;
  const plaqueX = Math.round(cx - plaqueW / 2);
  const plaqueY = cy + 16;
  drawPixelPlaque(
    ctx,
    plaqueX,
    plaqueY,
    plaqueW,
    plaqueH,
    '#081322',
    '#FACC15',
    '#FEF08A',
    '#B45309'
  );
  drawPixelText(
    ctx,
    titleText,
    Math.round(cx - titleW / 2),
    plaqueY + 6,
    1,
    '#FEFCE8',
    '#FACC15',
    '#F59E0B',
    '#2B1404',
    2
  );

  // LOADING label
  const loadText = 'LOADING';
  const loadW = measurePixelText(loadText, 1, 1);
  drawPixelText(
    ctx,
    loadText,
    Math.round(cx - loadW / 2),
    plaqueY + 25,
    1,
    '#B8D4E8',
    undefined,
    undefined,
    '#03080F',
    1
  );

  // Slim segmented crimson-to-gold pixel progress bar (14 segments)
  const totalSegs = 14;
  const segW = 4;
  const segGap = 1;
  const innerW = totalSegs * (segW + segGap) - segGap;
  const barW = innerW + 6;
  const barH = 9;
  const barX = Math.round(cx - barW / 2);
  const barY = plaqueY + 35;

  // Cyan-steel outer border
  ctx.fillStyle = '#03080F';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  ctx.fillStyle = '#2E8BB0';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = '#67E8F9';
  ctx.fillRect(barX, barY, barW, 1);
  ctx.fillStyle = '#06101C';
  ctx.fillRect(barX + 1, barY + 1, barW - 2, barH - 2);

  const filled = Math.max(1, Math.min(totalSegs, Math.ceil(easeInOutQuad(local) * totalSegs)));
  for (let i = 0; i < totalSegs; i++) {
    const sx = barX + 3 + i * (segW + segGap);
    if (i < filled) {
      const ratio = i / (totalSegs - 1);
      const topCol =
        ratio < 0.3
          ? '#FCA5A5'
          : ratio < 0.6
            ? '#FDBA74'
            : ratio < 0.85
              ? '#FEF08A'
              : '#E0F2FE';
      const baseCol =
        ratio < 0.3
          ? '#EF4444'
          : ratio < 0.6
            ? '#F97316'
            : ratio < 0.85
              ? '#FACC15'
              : '#7DD3FC';
      ctx.fillStyle = baseCol;
      ctx.fillRect(sx, barY + 2, segW, barH - 4);
      ctx.fillStyle = topCol;
      ctx.fillRect(sx, barY + 2, segW, 1);
    } else {
      ctx.fillStyle = '#0F2236';
      ctx.fillRect(sx, barY + 2, segW, barH - 4);
    }
  }
}

/**
 * Panel 04: 8-point cyan pixel starburst + red shockwave ring + Kamen Rider silhouette.
 */
function drawTransitionFlashStage(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  local: number
) {
  const cx = (vw / 2) | 0;
  const cy = (vh / 2) | 0;

  ctx.fillStyle = '#071220';
  ctx.fillRect(0, 0, vw, vh);

  const burst = easeOutCubic(clamp01(local * 1.4));
  const mainLen = Math.round(70 + burst * 56);
  const diagLen = Math.round(40 + burst * 38);
  const coreR = Math.round(16 + burst * 8);

  // Integer-snapped 8-point cyan starburst
  const drawStarLayer = (scale: number, color: string) => {
    ctx.fillStyle = color;
    const ml = Math.round(mainLen * scale);
    const dl = Math.round(diagLen * scale);
    const cr = Math.round(coreR * scale);

    // Central glowing diamond core
    for (let dy = -cr; dy <= cr; dy++) {
      const span = cr - Math.abs(dy);
      ctx.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
    }
    // Horizontal spike
    const hMaxThick = Math.max(2, Math.round(9 * scale));
    for (let dx = -ml; dx <= ml; dx++) {
      const adx = Math.abs(dx);
      const thick = Math.max(0, Math.round(hMaxThick * Math.pow(1 - adx / Math.max(1, ml), 1.65)));
      if (thick > 0) {
        ctx.fillRect(cx + dx, cy - thick, 1, thick * 2 + 1);
      }
    }
    // Vertical spike
    const vMaxThick = Math.max(2, Math.round(10 * scale));
    for (let dy = -ml; dy <= ml; dy++) {
      const ady = Math.abs(dy);
      const thick = Math.max(0, Math.round(vMaxThick * Math.pow(1 - ady / Math.max(1, ml), 1.65)));
      if (thick > 0) {
        ctx.fillRect(cx - thick, cy + dy, thick * 2 + 1, 1);
      }
    }
    // 45-degree diagonal spikes
    const dMaxThick = Math.max(1, Math.round(7 * scale));
    for (let i = 1; i <= dl; i++) {
      const thick = Math.max(0, Math.round(dMaxThick * Math.pow(1 - i / Math.max(1, dl), 1.5)));
      if (thick <= 0) continue;
      ctx.fillRect(cx + i - thick, cy + i - thick, thick * 2 + 1, thick * 2 + 1);
      ctx.fillRect(cx - i - thick, cy + i - thick, thick * 2 + 1, thick * 2 + 1);
      ctx.fillRect(cx + i - thick, cy - i - thick, thick * 2 + 1, thick * 2 + 1);
      ctx.fillRect(cx - i - thick, cy - i - thick, thick * 2 + 1, thick * 2 + 1);
    }
  };

  drawStarLayer(1.0, '#0284C7');
  drawStarLayer(0.76, '#38BDF8');
  drawStarLayer(0.48, '#BAE6FD');
  drawStarLayer(0.26, '#FFFFFF');

  // Red circular henshin shockwave ring (span-rasterized for mobile speed)
  const ringR = Math.round(28 + burst * 22);
  const rOut = ringR + 1.25;
  const rIn = Math.max(0, ringR - 1.25);
  const rOutSq = rOut * rOut;
  const rInSq = rIn * rIn;
  const ringOuter = Math.ceil(rOut);
  for (let dy = -ringOuter; dy <= ringOuter; dy++) {
    const dySq = dy * dy;
    if (dySq > rOutSq) continue;
    const xOuter = Math.floor(Math.sqrt(rOutSq - dySq));
    const xInner = dySq < rInSq ? Math.ceil(Math.sqrt(rInSq - dySq)) : 0;
    const span = xOuter - xInner + 1;
    if (span <= 0) continue;
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(cx - xOuter, cy + dy, span, 1);
    ctx.fillRect(cx + xInner, cy + dy, span, 1);
    const xMid = Math.round(Math.sqrt(Math.max(0, ringR * ringR - dySq)));
    ctx.fillStyle = '#FCA5A5';
    ctx.fillRect(cx - xMid, cy + dy, 1, 1);
    ctx.fillRect(cx + xMid, cy + dy, 1, 1);
  }

  // Crisp 4-point red pixel sparkle bursts around the ring
  const angles = [0.42, 1.18, 2.02, 2.74, 3.68, 4.46, 5.2, 5.88];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const dist = ringR + 5 + (i % 2) * 7 + Math.round(burst * 4);
    const sx = Math.round(cx + Math.cos(a) * dist);
    const sy = Math.round(cy + Math.sin(a) * dist);
    const arm = i % 2 === 0 ? 3 : 2;
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(sx - arm, sy, arm * 2 + 1, 1);
    ctx.fillRect(sx, sy - arm, 1, arm * 2 + 1);
    ctx.fillStyle = '#FECACA';
    ctx.fillRect(sx, sy, 1, 1);
  }

  // Iconic Kamen Rider henshin silhouette centered at 2x scale (76x104)
  const rider = getRiderSilhouetteCanvas();
  if (rider) {
    const drawW = rider.width * 2;
    const drawH = rider.height * 2;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(rider, Math.round(cx - drawW / 2), Math.round(cy - drawH / 2 + 4), drawW, drawH);
  }

  // Brief crisp cyan-white entry flash pulse
  if (local < 0.16) {
    const alpha = Math.round((1 - local / 0.16) * 3) / 4;
    if (alpha > 0) {
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha * 0.55})`;
      ctx.fillRect(0, 0, vw, vh);
    }
  }
}

/**
 * Panel 06: Crisp cyan-framed READY / GO! banner over the newly revealed stage.
 */
function drawReadyBannerStage(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  local: number,
  readyText: string
) {
  const cx = (vw / 2) | 0;
  const cy = (vh / 2) | 0;

  const text = readyText || 'READY / GO!';
  const textW = measurePixelText(text, 2, 1);
  const plaqueW = Math.min(vw - 20, textW + 24);
  const fullH = 26;

  // Snappy vertical slam-open on enter, fade-out on exit
  let alpha = 1;
  let drawH = fullH;
  if (local < 0.22) {
    const e = easeOutCubic(local / 0.22);
    drawH = Math.max(8, Math.round(fullH * (0.45 + 0.55 * e)));
  } else if (local > 0.72) {
    alpha = clamp01(1 - (local - 0.72) / 0.28);
  }

  if (alpha <= 0.02) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const px = Math.round(cx - plaqueW / 2);
  const py = Math.round(cy - drawH / 2);
  drawPixelPlaque(
    ctx,
    px,
    py,
    plaqueW,
    drawH,
    '#0A192B',
    '#4FD7E8',
    '#A5F3FC',
    '#1B6B8A'
  );

  if (drawH >= fullH - 4) {
    // Use scale 1 if text is too wide for narrow canvas
    const useScale = textW + 18 <= plaqueW ? 2 : 1;
    const tw = measurePixelText(text, useScale, 1);
    const th = 7 * useScale;
    drawPixelText(
      ctx,
      text,
      Math.round(cx - tw / 2),
      Math.round(cy - th / 2),
      useScale,
      '#FEFCE8',
      '#FACC15',
      '#F59E0B',
      '#03080F',
      1
    );
  }
  ctx.restore();
}

export interface TransitionFrameResult {
  /** Whether the screen is 100% opaque (safe to swap the underlying React scene) */
  isOpaque: boolean;
  /** Whether the optional subtitle caption should be visible */
  showSubtitle: boolean;
  /** Whether the transition is in the final READY overlay where clicks may pass through */
  isInteractiveReveal: boolean;
}

export function renderTransitionFrame(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  progress: number,
  options: TransitionRenderOptions
): TransitionFrameResult {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, vw, vh);

  const t = clamp01(progress);

  if (options.fast) {
    // Snappy 4-beat condensed sequence: Wipe In -> Flash -> Reveal (-> optional READY)
    const revealEnd = options.showReadyBanner ? 0.84 : 1.0;
    if (t < 0.28) {
      const local = easeOutCubic(t / 0.28);
      const tipX = -20 + local * (vw + 135);
      drawChevronCurtain(ctx, vw, vh, tipX, 'RIGHT');
      return { isOpaque: false, showSubtitle: false, isInteractiveReveal: false };
    }
    if (t < 0.56) {
      const local = (t - 0.28) / 0.28;
      drawTransitionFlashStage(ctx, vw, vh, local);
      return { isOpaque: true, showSubtitle: true, isInteractiveReveal: false };
    }
    if (t < revealEnd) {
      const local = easeInOutCubic((t - 0.56) / (revealEnd - 0.56));
      const tipX = -92 + local * (vw + 104);
      drawChevronCurtain(ctx, vw, vh, tipX, 'LEFT');
      return { isOpaque: false, showSubtitle: false, isInteractiveReveal: false };
    }
    const local = (t - revealEnd) / (1 - revealEnd);
    drawReadyBannerStage(ctx, vw, vh, local, options.readyText);
    return { isOpaque: false, showSubtitle: false, isInteractiveReveal: true };
  }

  // Full 6-stage retro storyboard sequence matching IMG_2834.png
  const s1End = 0.16; // 01 START WIPE
  const s2End = 0.31; // 02 SWEEP
  const s3End = 0.58; // 03 CENTER EMBLEM
  const s4End = 0.72; // 04 TRANSITION FLASH
  const s5End = options.showReadyBanner ? 0.86 : 1.0; // 05 REVEAL
  // s5End .. 1.0      // 06 STAGE READY

  if (t < s1End) {
    const local = easeOutCubic(t / s1End);
    const tipX = -20 + local * (vw + 135);
    drawChevronCurtain(ctx, vw, vh, tipX, 'RIGHT');
    drawNextTag(ctx, vw, vh, local > 0.25);
    return { isOpaque: false, showSubtitle: false, isInteractiveReveal: false };
  }

  if (t < s2End) {
    const local = (t - s1End) / (s2End - s1End);
    drawSweepStage(ctx, vw, vh, local);
    return { isOpaque: true, showSubtitle: false, isInteractiveReveal: false };
  }

  if (t < s3End) {
    const local = (t - s2End) / (s3End - s2End);
    drawCenterEmblemStage(ctx, vw, vh, local);
    return { isOpaque: true, showSubtitle: true, isInteractiveReveal: false };
  }

  if (t < s4End) {
    const local = (t - s3End) / (s4End - s3End);
    drawTransitionFlashStage(ctx, vw, vh, local);
    return { isOpaque: true, showSubtitle: false, isInteractiveReveal: false };
  }

  if (t < s5End) {
    const local = easeInOutCubic((t - s4End) / (s5End - s4End));
    const tipX = -92 + local * (vw + 104);
    drawChevronCurtain(ctx, vw, vh, tipX, 'LEFT');
    return { isOpaque: false, showSubtitle: false, isInteractiveReveal: false };
  }

  const local = (t - s5End) / (1 - s5End);
  drawReadyBannerStage(ctx, vw, vh, local, options.readyText);
  return { isOpaque: false, showSubtitle: false, isInteractiveReveal: true };
}

/**
 * Returns the normalized timestamp (0..1) where a user tap can skip straight
 * into the Stage 05 Reveal chevron wipe.
 */
export function getRevealStartProgress(fast: boolean): number {
  return fast ? 0.56 : 0.72;
}
