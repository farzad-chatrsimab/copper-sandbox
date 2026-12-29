/**
 * An original 3×5 pixel font for on-board labels and values. Each glyph is five rows of
 * characters (`#` = lit), three wide unless it needs more room (Ω is five). A glyph
 * advances its width plus one pixel; lines are 6 pixels. Lower-case letters are drawn
 * with the upper-case shapes, except the micro sign µ (and ₘ, for the milli in mV and mA).
 */
const G: Record<string, string> = {
  A: '.#.|#.#|###|#.#|#.#',
  B: '##.|#.#|##.|#.#|##.',
  C: '.##|#..|#..|#..|.##',
  D: '##.|#.#|#.#|#.#|##.',
  E: '###|#..|##.|#..|###',
  F: '###|#..|##.|#..|#..',
  G: '.##|#..|#.#|#.#|.##',
  H: '#.#|#.#|###|#.#|#.#',
  I: '###|.#.|.#.|.#.|###',
  J: '..#|..#|..#|#.#|.#.',
  K: '#.#|#.#|##.|#.#|#.#',
  L: '#..|#..|#..|#..|###',
  M: '#.#|###|#.#|#.#|#.#',
  N: '##.|#.#|#.#|#.#|#.#',
  O: '.#.|#.#|#.#|#.#|.#.',
  P: '##.|#.#|##.|#..|#..',
  Q: '.#.|#.#|#.#|##.|.##',
  R: '##.|#.#|##.|#.#|#.#',
  S: '.##|#..|.#.|..#|##.',
  T: '###|.#.|.#.|.#.|.#.',
  U: '#.#|#.#|#.#|#.#|###',
  V: '#.#|#.#|#.#|#.#|.#.',
  W: '#.#|#.#|#.#|###|#.#',
  X: '#.#|#.#|.#.|#.#|#.#',
  Y: '#.#|#.#|.#.|.#.|.#.',
  Z: '###|..#|.#.|#..|###',
  '0': '###|#.#|#.#|#.#|###',
  '1': '.#.|##.|.#.|.#.|###',
  '2': '##.|..#|.#.|#..|###',
  '3': '##.|..#|.#.|..#|##.',
  '4': '#.#|#.#|###|..#|..#',
  '5': '###|#..|##.|..#|##.',
  '6': '.##|#..|###|#.#|###',
  '7': '###|..#|.#.|.#.|.#.',
  '8': '###|#.#|###|#.#|###',
  '9': '###|#.#|###|..#|##.',
  ' ': '...|...|...|...|...',
  '.': '...|...|...|...|.#.',
  ',': '...|...|...|.#.|#..',
  ':': '...|.#.|...|.#.|...',
  ';': '...|.#.|...|.#.|#..',
  '!': '.#.|.#.|.#.|...|.#.',
  '?': '##.|..#|.#.|...|.#.',
  '-': '...|...|###|...|...',
  '+': '...|.#.|###|.#.|...',
  '=': '...|###|...|###|...',
  '/': '..#|..#|.#.|#..|#..',
  '\\': '#..|#..|.#.|..#|..#',
  '(': '.#.|#..|#..|#..|.#.',
  ')': '.#.|..#|..#|..#|.#.',
  '[': '##.|#..|#..|#..|##.',
  ']': '.##|..#|..#|..#|.##',
  '{': '.##|.#.|##.|.#.|.##',
  '}': '##.|.#.|.##|.#.|##.',
  '#': '#.#|###|#.#|###|#.#',
  $: '.##|##.|.#.|.##|##.',
  '%': '#.#|..#|.#.|#..|#.#',
  '&': '.#.|#.#|.#.|#.#|.##',
  '*': '...|#.#|.#.|#.#|...',
  '<': '..#|.#.|#..|.#.|..#',
  '>': '#..|.#.|..#|.#.|#..',
  _: '...|...|...|...|###',
  "'": '.#.|.#.|...|...|...',
  '"': '#.#|#.#|...|...|...',
  '@': '###|#.#|###|#..|.##',
  '^': '.#.|#.#|...|...|...',
  '|': '.#.|.#.|.#.|.#.|.#.',
  '~': '...|##.|#.#|..#|...',
  '`': '#..|.#.|...|...|...',
  // A few symbols used on the board.
  '→': '...|..#|###|..#|...',
  '←': '...|#..|###|#..|...',
  '↑': '.#.|###|.#.|.#.|.#.',
  '↓': '.#.|.#.|.#.|###|.#.',
  '·': '...|...|.#.|...|...',
  '▮': '###|###|###|###|###',
  // Electronics: ohms, milli, micro, degrees, minus, plus-minus, times.
  Ω: '.###.|#...#|#...#|.#.#.|##.##',
  ₘ: '.....|.....|####.|#.#.#|#.#.#',
  '−': '...|...|###|...|...',
  µ: '...|#.#|#.#|###|#..',
  '°': '.#.|#.#|.#.|...|...',
  '±': '.#.|###|.#.|...|###',
  '×': '...|#.#|.#.|#.#|...',
};

export const GLYPH_W = 3;
export const GLYPH_H = 5;
/** Advance of a standard three-pixel-wide glyph. */
export const ADVANCE = 4;
export const LINE_H = 6;

export interface Glyph {
  /** Width in pixels (3 for most characters). */
  w: number;
  /** Lit pixels, row-major, `w × GLYPH_H` long. */
  bits: boolean[];
}

const cache = new Map<string, Glyph>();

/** Characters that keep their own shape instead of the upper-case one. */
const KEEP_CASE = new Set(['µ']);

function keyOf(ch: string): string {
  return ch.length === 1 && !KEEP_CASE.has(ch) ? ch.toUpperCase() : ch;
}

/** A glyph's width and lit pixels. Unknown characters render as `?`. */
export function glyphOf(ch: string): Glyph {
  const key = keyOf(ch);
  let g = cache.get(key);
  if (!g) {
    const rows = (G[key] ?? G['?']!).split('|');
    g = {
      w: rows[0]!.length,
      bits: rows
        .join('')
        .split('')
        .map((c) => c === '#'),
    };
    cache.set(key, g);
  }
  return g;
}

/** Lit pixels of a glyph as a flat row-major array. */
export function glyph(ch: string): boolean[] {
  return glyphOf(ch).bits;
}

export function hasGlyph(ch: string): boolean {
  return keyOf(ch) in G;
}

/** Pixel width of a single line of text (no trailing spacing). */
export function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += glyphOf(ch).w + 1;
  return Math.max(0, w - 1);
}

/** Render text into rows of `#`/`.` (handy for pixel-art composition and tests). */
export function textBitmap(text: string): string[] {
  const w = textWidth(text);
  const rows = Array.from({ length: GLYPH_H }, () => Array<string>(Math.max(0, w)).fill('.'));
  let cx = 0;
  for (const ch of text) {
    const g = glyphOf(ch);
    for (let y = 0; y < GLYPH_H; y++) {
      for (let x = 0; x < g.w; x++) {
        if (g.bits[y * g.w + x]) rows[y]![cx + x] = '#';
      }
    }
    cx += g.w + 1;
  }
  return rows.map((r) => r.join(''));
}

/**
 * Draw text with `fillRect` into a 2D context at integer pixel positions.
 * `scale` is in context units per font pixel.
 */
export function drawText(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  scale = 1,
): void {
  ctx.fillStyle = fill;
  let cx = x;
  for (const ch of text) {
    const { w, bits } = glyphOf(ch);
    for (let gy = 0; gy < GLYPH_H; gy++) {
      let gx = 0;
      while (gx < w) {
        if (bits[gy * w + gx]) {
          let end = gx;
          while (end < w && bits[gy * w + end]) end++;
          ctx.fillRect(cx + gx * scale, y + gy * scale, (end - gx) * scale, scale);
          gx = end;
        } else gx++;
      }
    }
    cx += (w + 1) * scale;
  }
}
