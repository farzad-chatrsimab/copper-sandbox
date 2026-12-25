/**
 * Pixel-art sprites for every part and breadboard, drawn procedurally (original art, no
 * image files).
 *
 * One grid cell (a 0.1" hole pitch) is 8 "art pixels". Each look is painted once at that
 * resolution into an offscreen canvas and scaled up with nearest-neighbour sampling by the
 * renderer. Colours come from the active 16-colour palette, so switching theme re-skins
 * every sprite (the cache is cleared on a change).
 *
 * Parts are drawn in a slight three-quarter view: standing parts (LEDs, capacitors,
 * transistors) rise above the holes their legs go into; axial parts (resistors, diodes)
 * lie flat across the holes. Live state (glow, spin, smoke) is drawn on top by the renderer.
 */
import { drawText, textWidth } from '../../assets/font3x5';
import {
  boardLayout,
  formatSI,
  PART_DEFS,
  resistorBands,
  type Band,
  type PartInstance,
  type Props,
} from '../../engine';
import { BATTERIES, LEDS, SUPPLY } from '../../engine/parts/models';
import { BAND, SLOT } from '../../styles/palette';
import { color, onPaletteChange } from '../../styles/tokens';

/** Art pixels per grid cell. */
export const AP = 8;

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface Sprite {
  canvas: SpriteCanvas;
  /** Where the part's anchor (its first leg) is inside the sprite, in art pixels. */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

const {
  VOID,
  INK,
  SLATE,
  STEEL,
  FOG,
  BONE,
  MAT,
  GRID,
  LIME,
  AMBER,
  COPPER,
  BRICK,
  SKY,
  BROWN,
  VIOLET,
  PATINA,
} = SLOT;

/** A lighter and a darker neighbour for each colour, for edges and shading. */
const LIGHT: Record<number, number> = {
  [VOID]: SLATE,
  [INK]: SLATE,
  [SLATE]: STEEL,
  [STEEL]: FOG,
  [FOG]: BONE,
  [BONE]: BONE,
  [MAT]: GRID,
  [GRID]: PATINA,
  [LIME]: BONE,
  [AMBER]: BONE,
  [COPPER]: AMBER,
  [BRICK]: COPPER,
  [SKY]: BONE,
  [BROWN]: COPPER,
  [VIOLET]: BONE,
  [PATINA]: BONE,
};
const DARK: Record<number, number> = {
  [VOID]: VOID,
  [INK]: VOID,
  [SLATE]: INK,
  [STEEL]: SLATE,
  [FOG]: STEEL,
  [BONE]: FOG,
  [MAT]: VOID,
  [GRID]: MAT,
  [LIME]: GRID,
  [AMBER]: COPPER,
  [COPPER]: BROWN,
  [BRICK]: BROWN,
  [SKY]: GRID,
  [BROWN]: SLATE,
  [VIOLET]: SLATE,
  [PATINA]: GRID,
};

export const lighter = (c: number) => LIGHT[c] ?? BONE;
export const darker = (c: number) => DARK[c] ?? VOID;

export function makeCanvas(w: number, h: number): { canvas: SpriteCanvas; ctx: Ctx2D } {
  const W = Math.max(1, Math.ceil(w));
  const H = Math.max(1, Math.ceil(h));
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(W, H);
    return { canvas, ctx: canvas.getContext('2d')! };
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return { canvas, ctx: canvas.getContext('2d')! };
}

type Inside = (x: number, y: number) => boolean;

/** A tiny pixel painter: everything is in whole art pixels. */
export class Painter {
  constructor(readonly ctx: Ctx2D) {}

  rect(x: number, y: number, w: number, h: number, c: number): void {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = color(c);
    this.ctx.fillRect(x, y, w, h);
  }

  px(x: number, y: number, c: number): void {
    this.rect(x, y, 1, 1, c);
  }

  /** A 2-pixel metal leg running down from y0 to y1, centred on the grid line x. */
  vlead(x: number, y0: number, y1: number): void {
    this.rect(x - 1, y0, 1, y1 - y0, FOG);
    this.rect(x, y0, 1, y1 - y0, STEEL);
  }

  /** A 2-pixel metal lead running across from x0 to x1, centred on the grid line y. */
  hlead(x0: number, x1: number, y: number): void {
    this.rect(x0, y - 1, x1 - x0, 1, FOG);
    this.rect(x0, y, x1 - x0, 1, STEEL);
  }

  /**
   * Fill a shape given by a predicate: a dark outline, a light first row, a shaded last
   * row and `fill` in between. The look of almost every part body.
   */
  blob(
    x0: number,
    y0: number,
    w: number,
    h: number,
    inside: Inside,
    fill: number,
    outline: number = VOID,
  ): void {
    const light = lighter(fill);
    const dark = darker(fill);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!inside(x, y)) continue;
        const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
        let c = fill;
        if (edge) c = outline;
        else if (!inside(x, y - 2)) c = light;
        else if (!inside(x, y + 2)) c = dark;
        this.px(x0 + x, y0 + y, c);
      }
    }
  }

  /** Paint `c` over the inner pixels (not the outline) of a shape, where `where` says so. */
  inner(x0: number, y0: number, w: number, h: number, inside: Inside, c: number, where: Inside): void {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!where(x, y) || !inside(x, y)) continue;
        if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) continue;
        this.px(x0 + x, y0 + y, c);
      }
    }
  }

  box(x: number, y: number, w: number, h: number, fill: number, round = 1, outline: number = VOID): void {
    this.blob(x, y, w, h, roundRect(w, h, round), fill, outline);
  }

  text(s: string, x: number, y: number, c: number): void {
    drawText(this.ctx, s, x, y, color(c));
  }

  /** Text centred on x. */
  ctext(s: string, cx: number, y: number, c: number): void {
    this.text(s, Math.round(cx - textWidth(s) / 2), y, c);
  }
}

/** A rectangle `w`×`h` with its corners cut diagonally by `r` pixels. */
export function roundRect(w: number, h: number, r = 1, rBottom = r): Inside {
  return (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const rx = Math.min(x, w - 1 - x);
    if (y < r && rx + y < r) return false;
    const by = h - 1 - y;
    if (by < rBottom && rx + by < rBottom) return false;
    return true;
  };
}

export function ellipse(w: number, h: number): Inside {
  const rx = w / 2;
  const ry = h / 2;
  return (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const dx = (x + 0.5 - rx) / rx;
    const dy = (y + 0.5 - ry) / ry;
    return dx * dx + dy * dy <= 1;
  };
}

/** Deterministic speckle for soot, rust and dither (no randomness: sprites are cached). */
const speckle = (x: number, y: number, n = 3) => ((x * 73856093) ^ (y * 19349663)) % n === 0;

// ------------------------------------------------------------------ helpers

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const spanOf = (props: Props, d: number) => Math.max(1, Math.round(num(props.span, d)));

type Axis = (c: number) => number;
type DrawFn = (p: Painter, X: Axis, Y: Axis, props: Props) => void;

/**
 * It looks burnt. A MOSFET whose gate was punctured doesn't: that takes a spark too small to
 * see, and from the outside it looks as good as new.
 */
const burnt = (props: Props) => !!props.dead && props.dead !== 'gate';

/** Soot and scorch marks over a part that burned. */
function scorch(p: Painter, x0: number, y0: number, w: number, h: number, inside: Inside): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (speckle(x, y, 2)) p.px(x0 + x, y0 + y, VOID);
      else if (speckle(x + 7, y + 3, 3)) p.px(x0 + x, y0 + y, BROWN);
    }
  }
}

/** Vertical legs from a body's bottom edge down into the holes at the given columns. */
function legs(p: Painter, X: Axis, Y: Axis, cols: number[], from: number): void {
  for (const c of cols) p.vlead(X(c), from, Y(0) + 2);
}

// ------------------------------------------------------------------ axial parts

/** A body lying across the holes between two legs: returns its pixel box. */
function axialBox(X: Axis, Y: Axis, span: number, maxLen: number, h: number) {
  const L = Math.max(10, Math.min(maxLen, span * AP - 8));
  const x0 = Math.round((X(0) + X(span)) / 2 - L / 2);
  return { x0, y0: Y(0) - h / 2, L };
}

const resistorShape =
  (L: number): Inside =>
  (x, y) => {
    if (x < 0 || y < 0 || x >= L || y >= 8) return false;
    const cap = x < 4 || x >= L - 4;
    if (!cap && (y < 1 || y > 6)) return false;
    if ((x === 0 || x === L - 1) && (y === 0 || y === 7)) return false;
    return true;
  };

function bandColor(b: Band): { c: number; shine: boolean } {
  if (b.kind === 'digit') return { c: BAND.digits[b.digit]!, shine: false };
  if (b.kind === 'mult') {
    if (b.exp === -1) return { c: BAND.gold, shine: true };
    if (b.exp === -2) return { c: BAND.silver, shine: true };
    return { c: BAND.digits[b.exp]!, shine: false };
  }
  switch (b.pct) {
    case 1:
      return { c: BAND.digits[1]!, shine: false };
    case 2:
      return { c: BAND.digits[2]!, shine: false };
    case 0.5:
      return { c: BAND.digits[5]!, shine: false };
    case 10:
      return { c: BAND.silver, shine: true };
    default:
      return { c: BAND.gold, shine: true };
  }
}

const drawResistor: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 4);
  p.hlead(X(0) - 1, X(span) + 1, Y(0));
  const { x0, y0, L } = axialBox(X, Y, span, 22, 8);
  const tol = num(props.tol, 5);
  const shape = resistorShape(L);
  const dead = !!props.dead;
  p.blob(x0, y0, L, 8, shape, dead ? SLATE : tol <= 2 ? SKY : FOG);
  if (dead) {
    scorch(p, x0, y0, L, 8, shape);
    return;
  }
  const bands = resistorBands(num(props.ohms, 220), tol);
  const n = bands.length;
  const bw = L >= (n === 5 ? 19 : 18) ? 2 : 1;
  const pitch = L < 14 ? bw : bw + 1;
  const paint = (bx: number, b: Band) => {
    const { c, shine } = bandColor(b);
    p.inner(x0, y0, L, 8, shape, c, (x) => x >= bx && x < bx + bw);
    if (shine) p.px(x0 + bx, y0 + 2, BONE);
  };
  let bx = L < 14 ? 2 : 3;
  for (let i = 0; i < n - 1; i++) {
    paint(bx, bands[i]!);
    bx += pitch;
  }
  paint(L - 3 - bw, bands[n - 1]!);
};

const drawInductor: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 4);
  p.hlead(X(0) - 1, X(span) + 1, Y(0));
  const { x0, y0, L } = axialBox(X, Y, span, 22, 8);
  const shape = roundRect(L, 8, 2);
  const dead = !!props.dead;
  p.blob(x0, y0, L, 8, shape, dead ? SLATE : COPPER);
  if (dead) {
    scorch(p, x0, y0, L, 8, shape);
    // One winding came loose.
    p.rect(x0 + Math.floor(L / 2), y0 - 2, 1, 3, COPPER);
    p.rect(x0 + Math.floor(L / 2) + 1, y0 - 3, 3, 1, COPPER);
    return;
  }
  // The windings: every other column a shade darker.
  p.inner(x0, y0, L, 8, shape, BROWN, (x, y) => x % 2 === 1 && y > 1 && y < 6);
  p.inner(x0, y0, L, 8, shape, AMBER, (x, y) => x % 2 === 0 && y === 2);
};

const drawDiode = (zener: boolean): DrawFn => {
  return (p, X, Y, props) => {
    const span = spanOf(props, 4);
    p.hlead(X(0) - 1, X(span) + 1, Y(0));
    const glass = zener || props.model === '1N4148';
    const h = glass ? 6 : 8;
    const { x0, y0, L } = axialBox(X, Y, span, glass ? 12 : 14, h);
    const shape = roundRect(L, h, glass ? 2 : 1);
    const dead = !!props.dead;
    p.blob(x0, y0, L, h, shape, dead ? SLATE : glass ? (zener ? AMBER : COPPER) : INK);
    if (dead) {
      scorch(p, x0, y0, L, h, shape);
      return;
    }
    // The stripe marks the cathode (the leg current leaves by).
    const sx = L - 4;
    p.inner(x0, y0, L, h, shape, glass ? VOID : FOG, (x) => x >= sx && x < sx + 2);
    if (glass) p.px(x0 + 2, y0 + 2, BONE);
  };
};

const drawFuse: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 5);
  p.hlead(X(0) - 1, X(span) + 1, Y(0));
  const { x0, y0, L } = axialBox(X, Y, span, 30, 8);
  // Metal end caps; the glass between them is see-through.
  for (const cx of [x0, x0 + L - 5]) p.box(cx, y0, 5, 8, FOG, 1);
  p.rect(x0 + 5, y0, L - 10, 1, STEEL);
  p.rect(x0 + 5, y0 + 7, L - 10, 1, STEEL);
  p.rect(x0 + 5, y0 + 1, L - 10, 1, BONE);
  const mid = x0 + Math.floor(L / 2);
  if (props.blown) {
    p.rect(x0 + 5, y0 + 4, mid - x0 - 7, 1, STEEL);
    p.rect(mid + 2, y0 + 4, x0 + L - 5 - mid - 2, 1, STEEL);
    for (let x = x0 + 5; x < x0 + L - 5; x++)
      for (let y = y0 + 2; y < y0 + 7; y++) if (speckle(x, y, 3) && Math.abs(x - mid) < 6) p.px(x, y, SLATE);
  } else {
    p.rect(x0 + 5, y0 + 4, L - 10, 1, STEEL);
  }
};

// ------------------------------------------------------------------ standing parts

function capCode(farads: number): string {
  const pf = Math.round(farads * 1e12);
  if (pf < 100) return String(pf);
  const exp = Math.floor(Math.log10(pf)) - 1;
  const digits = Math.round(pf / 10 ** exp);
  return digits >= 100 ? `${Math.round(digits / 10)}${exp + 1}` : `${digits}${exp}`;
}

const drawCapacitor: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 2);
  // Legs bend out from under the disc to their holes.
  p.hlead(X(0) - 1, X(span) + 1, Y(0) - 3);
  legs(p, X, Y, [0, span], Y(0) - 3);
  const w = 18;
  const h = 14;
  const x0 = Math.round((X(0) + X(span)) / 2 - w / 2);
  const y0 = Y(0) - 4 - h;
  const shape = ellipse(w, h);
  const dead = !!props.dead;
  p.blob(x0, y0, w, h, shape, dead ? SLATE : PATINA);
  if (dead) {
    scorch(p, x0, y0, w, h, shape);
    return;
  }
  p.ctext(capCode(num(props.farads, 1e-7)), x0 + w / 2, y0 + 5, VOID);
};

const drawElectrolytic: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1], Y(0) - 5);
  const w = 18;
  const h = 22;
  const x0 = X(0.5) - w / 2;
  const y0 = Y(0) - 5 - h;
  const shape = roundRect(w, h, 2, 2);
  const dead = !!props.dead;
  p.blob(x0, y0, w, h, shape, dead ? SLATE : SKY);
  if (dead) {
    scorch(p, x0, y0, w, h, shape);
    // A bulged, split top.
    p.rect(x0 + 3, y0 - 1, w - 6, 2, FOG);
    p.rect(x0 + 8, y0 - 1, 2, 2, VOID);
    return;
  }
  // Aluminium top with its vent cross.
  p.inner(x0, y0, w, h, shape, FOG, (_x, y) => y <= 3);
  p.inner(x0, y0, w, h, shape, STEEL, (x, y) => (y <= 3 && x === 9) || y === 2);
  // The stripe on the minus side, with its row of minus signs.
  p.inner(x0, y0, w, h, shape, BONE, (x, y) => x >= w - 6 && y > 4);
  for (let y = y0 + 7; y < y0 + h - 3; y += 4) p.rect(x0 + w - 5, y, 3, 1, SKY);
  // The longer leg is the plus one.
  p.px(X(0) - 2, Y(0) - 3, FOG);
};

const drawLed: DrawFn = (p, X, Y, props) => {
  const model = LEDS[String(props.color)] ?? LEDS.red!;
  const c = model.slot;
  // The anode leg is longer: bent once on its way down.
  p.vlead(X(0), Y(0) - 5, Y(0) - 3);
  p.rect(X(0) - 2, Y(0) - 3, 2, 1, FOG);
  p.vlead(X(0), Y(0) - 2, Y(0) + 2);
  p.vlead(X(1), Y(0) - 5, Y(0) + 2);
  const x0 = X(0.5) - 8;
  const y0 = Y(0) - 23;
  const dome: Inside = (x, y) => {
    if (x < 0 || x >= 16 || y < 0 || y >= 16) return false;
    if (y >= 8) return true;
    const dx = x + 0.5 - 8;
    const dy = y + 0.5 - 8;
    return dx * dx + dy * dy <= 64;
  };
  const dead = !!props.dead;
  p.blob(x0, y0, 16, 16, dome, dead ? SLATE : c);
  // The rim, with a flat on the cathode side.
  p.rect(x0 - 1, y0 + 16, 17, 2, VOID);
  p.rect(x0, y0 + 16, 15, 1, dead ? STEEL : c);
  if (dead) {
    scorch(p, x0, y0, 16, 16, dome);
    p.rect(x0 + 7, y0 + 3, 1, 8, VOID);
    return;
  }
  // The reflector cup and post inside, and a glint on the plastic.
  p.rect(x0 + 8, y0 + 9, 5, 3, darker(c));
  p.rect(x0 + 4, y0 + 10, 2, 6, darker(c));
  p.px(x0 + 4, y0 + 3, BONE);
  p.px(x0 + 3, y0 + 4, BONE);
  p.px(x0 + 3, y0 + 5, BONE);
};

/** The short marking printed on a transistor's face. */
function marking(model: unknown): string {
  const m = String(model ?? '');
  return m.replace(/^(2N|BS|IRF|IRLZ)/, '').slice(0, 4);
}

const drawTo92: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1, 2], Y(0) - 6);
  const w = 22;
  const h = 15;
  const x0 = X(1) - w / 2;
  const y0 = Y(0) - 6 - h;
  const shape = roundRect(w, h, 5, 1);
  const dead = burnt(props);
  p.blob(x0, y0, w, h, shape, dead ? SLATE : INK, VOID);
  // A lighter rim so the black body reads on a dark mat.
  p.inner(x0, y0, w, h, shape, SLATE, (_x, y) => y === 1);
  if (dead) {
    scorch(p, x0, y0, w, h, shape);
    return;
  }
  p.ctext(marking(props.model), X(1), y0 + 6, FOG);
};

const drawTo220: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1, 2], Y(0) - 7);
  const w = 28;
  const x0 = X(1) - w / 2;
  // Metal tab with its mounting hole.
  const tabY = Y(0) - 45;
  p.box(x0, tabY, w, 20, FOG, 2);
  p.blob(X(1) - 4, tabY + 5, 8, 8, ellipse(8, 8), VOID, STEEL);
  // The black body.
  const bodyY = Y(0) - 27;
  const shape = roundRect(w - 2, 20, 1);
  const dead = burnt(props);
  p.blob(x0 + 1, bodyY, w - 2, 20, shape, dead ? SLATE : INK);
  p.inner(x0 + 1, bodyY, w - 2, 20, shape, SLATE, (_x, y) => y === 1);
  if (dead) {
    scorch(p, x0 + 1, bodyY, w - 2, 20, shape);
    return;
  }
  p.ctext(marking(props.model), X(1), bodyY + 7, FOG);
};

const drawToggle: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 2);
  legs(p, X, Y, [0, span], Y(0) - 5);
  const x0 = X(0) - 4;
  const w = X(span) + 4 - x0;
  const y0 = Y(0) - 13;
  p.box(x0, y0, w, 9, SLATE, 1);
  const cx = Math.round((X(0) + X(span)) / 2);
  // The bushing nut and the lever, thrown left (off) or right (on).
  p.rect(cx - 4, y0 - 2, 8, 3, STEEL);
  p.rect(cx - 3, y0 - 2, 6, 1, FOG);
  const on = props.on === true;
  const dir = on ? 1 : -1;
  for (let i = 0; i < 6; i++) {
    const x = cx + dir * Math.floor(i / 1.6) - (dir < 0 ? 1 : 0);
    p.rect(x - 1, y0 - 3 - i, 2, 1, i < 2 ? STEEL : FOG);
  }
  const tipX = cx + dir * 3 - (dir < 0 ? 2 : 1);
  p.rect(tipX, y0 - 10, 3, 2, BONE);
  // An indicator: green when on.
  p.rect(x0 + 2, y0 + 3, 2, 2, on ? LIME : INK);
};

const drawSlide: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1, 2], Y(0) - 4);
  const x0 = X(0) - 5;
  const w = X(2) + 5 - x0;
  const y0 = Y(0) - 13;
  p.box(x0, y0 + 2, w, 9, FOG, 1);
  p.rect(X(0), y0 + 5, X(2) - X(0), 3, VOID);
  const right = props.right === true;
  const kx = right ? X(1) + 1 : X(0);
  p.box(kx, y0, 7, 8, INK, 1);
  p.rect(kx + 2, y0 + 2, 3, 1, SLATE);
};

const drawButton: DrawFn = (p, X, Y) => {
  // Four legs at the corners, joined in pairs inside.
  for (const [cx, cy] of [
    [0, 0],
    [2, 0],
    [0, 3],
    [2, 3],
  ] as const) {
    p.rect(X(cx) - 2, Y(cy) - 2, 4, 4, FOG);
    p.rect(X(cx) - 1, Y(cy) - 1, 2, 2, STEEL);
  }
  const x0 = X(0) + 1;
  const y0 = Y(0) - 1;
  const w = X(2) - 1 - x0;
  const h = Y(3) + 1 - y0;
  p.box(x0, y0, w, h, INK, 1);
  p.rect(x0 + 2, y0 + 2, w - 4, h - 4, STEEL);
  p.rect(x0 + 2, y0 + 2, w - 4, 1, FOG);
  const d = 10;
  p.blob(X(1) - d / 2, Math.round((Y(0) + Y(3)) / 2) - d / 2, d, d, ellipse(d, d), BRICK);
};

const drawPot: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1, 2], Y(0) - 5);
  const x0 = X(0) - 5;
  const w = X(2) + 5 - x0;
  const h = 21;
  const y0 = Y(0) - 5 - h;
  p.box(x0, y0, w, h, props.dead ? SLATE : SKY, 2);
  if (props.dead) scorch(p, x0, y0, w, h, roundRect(w, h, 2));
  // The knob, with its slot showing how far it is turned.
  const d = 16;
  const kx = X(1) - d / 2;
  const ky = y0 + 3;
  p.blob(kx, ky, d, d, ellipse(d, d), BONE);
  const turn = Math.min(1, Math.max(0, num(props.turn, 0.5)));
  const a = ((-135 + 270 * turn) * Math.PI) / 180;
  const cx = kx + d / 2;
  const cy = ky + d / 2;
  for (let r = 1; r < 7; r += 0.5) {
    p.rect(Math.floor(cx + Math.sin(a) * r - 0.5), Math.floor(cy - Math.cos(a) * r - 0.5), 2, 2, VOID);
  }
};

const drawBulb: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 2], Y(0) - 4);
  // The socket plate and screw base.
  p.box(X(0) - 4, Y(0) - 6, X(2) - X(0) + 8, 4, SLATE, 1);
  const bx = X(1) - 6;
  for (let i = 0; i < 6; i++) p.rect(bx + (i % 2), Y(0) - 12 + i, 12 - 2 * (i % 2), 1, i % 2 ? STEEL : FOG);
  // The glass: only its outline and a glint, so you see through it.
  const d = 20;
  const gx = X(1) - d / 2;
  const gy = Y(0) - 12 - d + 2;
  const globe = ellipse(d, d);
  for (let y = 0; y < d; y++) {
    for (let x = 0; x < d; x++) {
      if (!globe(x, y) || y > d - 4) continue;
      const edge = !globe(x - 1, y) || !globe(x + 1, y) || !globe(x, y - 1);
      if (edge) p.px(gx + x, gy + y, BONE);
    }
  }
  p.px(gx + 5, gy + 4, BONE);
  p.px(gx + 4, gy + 5, BONE);
  // Supports and the coiled filament.
  const fy = gy + 8;
  p.rect(X(1) - 4, fy, 1, Y(0) - 12 - fy, STEEL);
  p.rect(X(1) + 3, fy, 1, Y(0) - 12 - fy, STEEL);
  if (props.dead) {
    p.rect(X(1) - 4, fy, 3, 1, STEEL);
    p.rect(X(1) + 1, fy + 1, 3, 1, STEEL);
    for (let y = gy + 2; y < gy + 10; y++)
      for (let x = gx + 4; x < gx + d - 4; x++)
        if (speckle(x, y, 3) && globe(x - gx, y - gy)) p.px(x, y, SLATE);
  } else {
    for (let x = X(1) - 4; x <= X(1) + 3; x++) p.px(x, fy + (x % 2 ? 0 : -1), FOG);
  }
};

const drawMotor: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 2], Y(0) - 5);
  for (const c of [0, 2]) p.rect(X(c) - 2, Y(0) - 7, 4, 3, COPPER);
  const d = 36;
  const x0 = X(1) - d / 2;
  const y0 = Y(0) - 6 - d;
  const can = ellipse(d, d);
  p.blob(x0, y0, d, d, can, props.dead ? SLATE : FOG);
  // The end bell and its bearing.
  const e = 16;
  p.blob(X(1) - e / 2, y0 + (d - e) / 2, e, e, ellipse(e, e), STEEL);
  p.blob(X(1) - 3, y0 + d / 2 - 3, 6, 6, ellipse(6, 6), BONE);
  if (props.dead) scorch(p, x0, y0, d, d, (x, y) => can(x, y) && y > d / 2);
};

const drawRelay: DrawFn = (p, X, Y, props) => {
  // Seen from above: the pins are underneath, marked with dots.
  const x0 = X(0) - 4;
  const y0 = Y(0) - 4;
  const w = X(4) + 4 - x0;
  const h = Y(3) + 4 - y0;
  p.box(x0, y0, w, h, props.dead ? SLATE : SKY, 2);
  // The coil is in the left half, and that is where it burns.
  if (props.dead) scorch(p, x0, y0, w, h, (x, y) => x > 1 && x < w / 2 && y > 1 && y < h - 2);
  for (const [cx, cy] of [
    [0, 0],
    [2, 0],
    [4, 0],
    [0, 3],
    [4, 3],
  ] as const) {
    p.rect(X(cx) - 1, Y(cy) - 1, 2, 2, COPPER);
  }
  p.ctext('RELAY', X(2), Y(1) - 2, BONE);
  p.ctext(String(props.volts ?? '5v').toUpperCase(), X(2), Y(2), BONE);
};

const drawBuzzer: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 3], Y(0) - 5);
  const w = 32;
  const h = 22;
  const x0 = X(1.5) - w / 2;
  const y0 = Y(0) - 5 - h;
  p.box(x0, y0, w, h, props.dead ? SLATE : INK, 4, VOID);
  if (props.dead) scorch(p, x0, y0, w, h, roundRect(w, h, 4));
  p.blob(X(1.5) - 10, y0 + 2, 20, 10, ellipse(20, 10), SLATE);
  p.blob(X(1.5) - 2, y0 + 5, 4, 4, ellipse(4, 4), VOID, VOID);
  p.text('+', X(0) - 1, y0 + h - 8, BONE);
};

const drawSpeaker: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 2], Y(0) - 5);
  for (const c of [0, 2]) p.rect(X(c) - 2, Y(0) - 7, 4, 3, COPPER);
  const d = 44;
  const x0 = X(1) - d / 2;
  const y0 = Y(0) - 6 - d;
  p.blob(x0, y0, d, d, ellipse(d, d), STEEL);
  const cone = ellipse(d - 6, d - 6);
  p.blob(x0 + 3, y0 + 3, d - 6, d - 6, cone, props.dead ? SLATE : BROWN, SLATE);
  if (props.dead) scorch(p, x0 + 3, y0 + 3, d - 6, d - 6, cone);
  // Rings on the paper cone and the dust cap.
  const ring = (r: number) => {
    const c = d / 2;
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      p.px(Math.floor(x0 + c + Math.cos(t) * r), Math.floor(y0 + c + Math.sin(t) * r), SLATE);
    }
  };
  ring(13);
  ring(9);
  p.blob(X(1) - 6, y0 + d / 2 - 6, 12, 12, ellipse(12, 12), INK);
};

const drawLdr: DrawFn = (p, X, Y, props) => {
  p.hlead(X(0) - 1, X(2) + 1, Y(0) - 3);
  legs(p, X, Y, [0, 2], Y(0) - 3);
  const w = 22;
  const h = 14;
  const x0 = X(1) - w / 2;
  const y0 = Y(0) - 4 - h;
  const shape = ellipse(w, h);
  p.blob(x0, y0, w, h, shape, props.dead ? SLATE : BONE, STEEL);
  if (props.dead) {
    scorch(p, x0, y0, w, h, shape);
    return;
  }
  // The light-sensitive track snakes between two electrodes.
  p.inner(x0, y0, w, h, shape, FOG, (x) => x < 4 || x >= w - 4);
  for (let y = 3; y < h - 3; y += 2) {
    const left = (y / 2) % 2 === 0;
    p.rect(x0 + (left ? 3 : 5), y0 + y, w - 8, 1, BRICK);
  }
};

const drawNtc: DrawFn = (p, X, Y) => {
  p.hlead(X(0) - 1, X(2) + 1, Y(0) - 3);
  legs(p, X, Y, [0, 2], Y(0) - 3);
  const w = 12;
  const h = 10;
  p.blob(X(1) - w / 2, Y(0) - 3 - h, w, h, ellipse(w, h), BROWN);
  p.px(X(1) - 3, Y(0) - 3 - h + 3, BONE);
};

const drawGround: DrawFn = (p, X, Y) => {
  p.vlead(X(0), Y(0) - 1, Y(0) + 5);
  p.rect(X(0) - 6, Y(0) + 5, 12, 2, BONE);
  p.rect(X(0) - 4, Y(0) + 8, 8, 2, BONE);
  p.rect(X(0) - 2, Y(0) + 11, 4, 1, BONE);
};

const drawBattery: DrawFn = (p, X, Y, props) => {
  const kind = String(props.kind ?? '9v');
  const model = BATTERIES[kind] ?? BATTERIES['9v']!;
  const w = kind === 'coin' ? 5 : kind === '9v' ? 8 : kind === 'aa' ? 10 : 11;
  const x0 = X(-w) - 4;
  const x1 = X(0) - 10;
  const y0 = Y(0) - 6;
  const y1 = Y(3) + 6;
  // The leads: red to +, blue to −, each ending in a pin.
  const lead = (y: number, c: number) => {
    p.rect(x1 - 2, y - 2, X(0) - x1 + 2, 4, VOID);
    p.rect(x1 - 2, y - 1, X(0) - x1 + 1, 2, c);
    p.rect(X(0) - 3, y - 1, 5, 2, FOG);
  };
  lead(Y(0), BRICK);
  lead(Y(3), SKY);
  const label = formatSI(model.volts, 'V', 2).replace(' ', '');
  if (kind === '9v') {
    p.box(x0, y0, x1 - x0, y1 - y0, INK, 2);
    // Copper top band and the snap terminals.
    p.rect(x1 - 12, y0 + 1, 11, y1 - y0 - 2, COPPER);
    p.rect(x1 - 12, y0 + 1, 11, 1, AMBER);
    p.rect(x1 - 1, Y(0) - 3, 3, 6, FOG);
    p.rect(x1 - 1, Y(3) - 3, 3, 6, FOG);
    drawText(p.ctx, label, x0 + 6, y0 + 10, color(BONE), 2);
  } else if (kind === 'coin') {
    p.box(x0, y0, x1 - x0, y1 - y0, INK, 2);
    const d = Math.min(x1 - x0 - 4, y1 - y0 - 4);
    p.blob(Math.round((x0 + x1) / 2 - d / 2), Math.round((y0 + y1) / 2 - d / 2), d, d, ellipse(d, d), FOG);
    p.ctext('+' + label, (x0 + x1) / 2, (y0 + y1) / 2 - 2, SLATE);
  } else {
    // A holder with one, two or four AA cells.
    p.box(x0, y0, x1 - x0, y1 - y0, INK, 2);
    const cells = kind === 'aa' ? 1 : kind === 'aa2' ? 2 : 4;
    const cols = cells === 4 ? 2 : 1;
    const rows = cells / cols;
    const cw = Math.floor((x1 - x0 - 4 - (cols - 1) * 2) / cols);
    const ch = Math.floor((y1 - y0 - 4 - (rows - 1) * 2) / rows);
    for (let i = 0; i < cells; i++) {
      const cx = x0 + 2 + (i % cols) * (cw + 2);
      const cy = y0 + 2 + Math.floor(i / cols) * (ch + 2);
      p.box(cx, cy, cw - 2, ch, AMBER, 2);
      p.inner(cx, cy, cw - 2, ch, roundRect(cw - 2, ch, 2), COPPER, (x) => x >= cw - 9);
      p.rect(cx + cw - 2, cy + Math.floor(ch / 2) - 1, 2, 3, FOG);
    }
    p.ctext(label, x0 + (x1 - x0) / 2, y0 + 2 + Math.floor(ch / 2) - 2, VOID);
  }
  p.text('+', X(0) - 8, Y(0) - 8, BRICK);
  p.text('-', X(0) - 8, Y(3) + 3, SKY);
};

/** Where the leads of a power source end, in pixels left of its legs. */
const SOURCE_LEAD = 10;

/** The two leads of a power source: red to +, blue to −, each ending in a pin. */
function sourceLeads(p: Painter, X: Axis, Y: Axis, x1: number): void {
  for (const [y, c] of [
    [Y(0), BRICK],
    [Y(3), SKY],
  ] as const) {
    p.rect(x1 - 2, y - 2, X(0) - x1 + 2, 4, VOID);
    p.rect(x1 - 2, y - 1, X(0) - x1 + 1, 2, c);
    p.rect(X(0) - 3, y - 1, 5, 2, FOG);
  }
  p.text('+', X(0) - 8, Y(0) - 8, BRICK);
  p.text('-', X(0) - 8, Y(3) + 3, SKY);
}

const drawSupply: DrawFn = (p, X, Y, props) => {
  const x1 = X(0) - SOURCE_LEAD;
  const x0 = X(-10) - 4;
  const y0 = Y(-2) + 1;
  const h = Y(5) - 1 - y0;
  sourceLeads(p, X, Y, x1);
  p.box(x0, y0, x1 - x0, h, STEEL, 2);
  // The display: volts in large, the current limit below it.
  p.box(x0 + 5, y0 + 5, 42, 26, VOID, 1, INK);
  const volts = num(props.volts, 5);
  const amps = num(props.limit, 0.5);
  drawText(p.ctx, `${volts.toFixed(volts < 10 ? 2 : 1)}V`, x0 + 8, y0 + 8, color(LIME), 2);
  p.text(
    `MAX ${amps < 0.1 ? `${Math.round(amps * 1000)}MA` : `${amps.toFixed(2)}A`}`,
    x0 + 8,
    y0 + 23,
    AMBER,
  );
  // Two knobs: how far they are turned shows what they are set to.
  const knob = (cx: number, share: number): void => {
    const cy = y0 + h - 11;
    p.blob(cx - 7, cy - 7, 14, 14, ellipse(14, 14), INK);
    const a = ((-135 + 270 * Math.min(1, share)) * Math.PI) / 180;
    for (let r = 1; r < 6; r++)
      p.px(Math.floor(cx + Math.sin(a) * r), Math.floor(cy - Math.cos(a) * r), BONE);
  };
  knob(x0 + 15, volts / SUPPLY.volts);
  knob(x0 + 37, amps / SUPPLY.amps);
  // The posts its leads go into.
  p.box(x1 - 9, Y(0) - 4, 8, 8, BRICK, 2);
  p.box(x1 - 9, Y(3) - 4, 8, 8, INK, 2);
};

const drawSolar: DrawFn = (p, X, Y, props) => {
  const x1 = X(0) - SOURCE_LEAD;
  const x0 = X(-10) - 4;
  const y0 = Y(-3) + 1;
  const w = x1 - x0;
  const h = Y(6) - 1 - y0;
  sourceLeads(p, X, Y, x1);
  p.box(x0, y0, w, h, FOG, 1);
  // Twelve cells, four by three, each with its thin silver fingers.
  const cw = Math.floor((w - 6) / 4);
  const ch = Math.floor((h - 6) / 3);
  for (let i = 0; i < 12; i++) {
    const cx = x0 + Math.ceil((w - 4 * cw + 1) / 2) + (i % 4) * cw;
    const cy = y0 + Math.ceil((h - 3 * ch + 1) / 2) + Math.floor(i / 4) * ch;
    p.rect(cx, cy, cw - 1, ch - 1, props.dead ? SLATE : INK);
    if (props.dead) continue;
    p.rect(cx, cy, cw - 1, 1, SKY);
    p.rect(cx + Math.floor(cw / 3), cy, 1, ch - 1, SKY);
    p.rect(cx + Math.floor((2 * cw) / 3), cy, 1, ch - 1, SKY);
    // A glint from corner to corner.
    for (let k = 0; k < 5; k++) p.px(cx + 2 + k, cy + ch - 5 - k, k === 2 ? BONE : SKY);
  }
  if (props.dead) scorch(p, x0 + 3, y0 + 3, w - 6, h - 6, () => true);
};

const drawTilt: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1], Y(0) - 5);
  const tilted = props.tilted === true;
  const w = 13;
  const h = 19;
  const y0 = Y(0) - 5 - h;
  const x0 = X(0.5) - Math.ceil(w / 2);
  // A little can; tilted, its top leans over to the right.
  const lean = (y: number): number => (tilted ? Math.floor((h - 1 - y) / 2) : 0);
  const can: Inside = (x, y) => y >= 0 && y < h && roundRect(w, h, 2, 1)(x - lean(y), y);
  p.blob(x0, y0, w + 10, h, can, COPPER);
  // A window into it: the ball sits on the two contacts, or has rolled away from them.
  p.inner(x0, y0, w + 10, h, can, VOID, (x, y) => {
    const q = x - lean(y);
    return q >= 3 && q < w - 3 && y >= 4 && y < h - 2;
  });
  for (const c of [4, w - 6]) p.rect(x0 + c, y0 + h - 4, 2, 2, FOG);
  const by = tilted ? 5 : h - 10;
  p.blob(x0 + lean(by + 3) + (w - 6) / 2 + (tilted ? 1 : 0), y0 + by, 6, 6, ellipse(6, 6), FOG, STEEL);
};

const drawReed: DrawFn = (p, X, Y, props) => {
  const span = spanOf(props, 5);
  p.hlead(X(0) - 1, X(span) + 1, Y(0));
  const { x0, y0, L } = axialBox(X, Y, span, 34, 8);
  // A glass tube, see-through, with a strip from either end that overlap in the middle.
  p.rect(x0 + 1, y0, L - 2, 1, PATINA);
  p.rect(x0 + 1, y0 + 7, L - 2, 1, PATINA);
  p.rect(x0, y0 + 1, 1, 6, PATINA);
  p.rect(x0 + L - 1, y0 + 1, 1, 6, PATINA);
  p.rect(x0 + 1, y0 + 1, L - 2, 6, MAT);
  p.rect(x0 + 2, y0 + 1, L - 6, 1, BONE);
  const mid = x0 + Math.floor(L / 2);
  const on = props.magnet === true || !!props.dead;
  p.rect(x0 + 1, y0 + 3, mid + 3 - x0, 1, BONE);
  p.rect(mid - 3, y0 + (on ? 4 : 5), x0 + L - mid + 2, 1, FOG);
  if (props.dead) {
    // Welded together, with soot on the glass.
    p.rect(mid - 3, y0 + 3, 6, 3, COPPER);
    for (let x = x0 + 2; x < x0 + L - 2; x++)
      for (let y = y0 + 1; y < y0 + 7; y++)
        if (speckle(x, y, 3) && Math.abs(x - mid) < 9 && Math.abs(x - mid) > 2) p.px(x, y, SLATE);
  }
  if (props.magnet === true) {
    p.box(mid - 9, y0 - 11, 9, 9, BRICK, 1);
    p.box(mid, y0 - 11, 9, 9, SKY, 1);
    p.ctext('N', mid - 4, y0 - 9, BONE);
    p.ctext('S', mid + 5, y0 - 9, BONE);
  }
};

const drawBridge: DrawFn = (p, X, Y, props) => {
  for (const [cx, cy] of [
    [0, 0],
    [2, 0],
    [0, 3],
    [2, 3],
  ] as const)
    p.rect(X(cx) - 2, Y(cy) - 3, 4, 6, FOG);
  const x0 = X(0) - 4;
  const y0 = Y(0) + 1;
  const w = X(2) + 4 - x0;
  const h = Y(3) - 1 - y0;
  p.box(x0, y0, w, h, props.dead ? SLATE : INK, 1);
  if (props.dead) return scorch(p, x0, y0, w, h, roundRect(w, h, 1));
  p.text('+', X(0) - 1, y0 + 3, BONE);
  p.text('-', X(2) - 1, y0 + 3, BONE);
  // A little wave at each input: it takes current either way.
  for (const cx of [X(0) - 2, X(2) - 3])
    [1, 0, 1, 2, 1].forEach((dy, i) => p.px(cx + i, y0 + h - 8 + dy, BONE));
};

/** A chip in a DIP-8 package, seen from above: pin 1 bottom left, the notch on the left. */
const drawDip =
  (name: string): DrawFn =>
  (p, X, Y, props) => {
    for (let c = 0; c < 4; c++)
      for (const [y, dir] of [
        [Y(0), 1],
        [Y(-3), -1],
      ] as const) {
        p.rect(X(c) - 2, y - 3, 4, 6, FOG);
        p.rect(X(c) - 1, y + (dir > 0 ? 0 : -2), 2, 2, STEEL);
      }
    const x0 = X(0) - 4;
    const y0 = Y(-3) + 2;
    const w = X(3) + 4 - x0;
    const h = Y(0) - 2 - y0;
    const shape = roundRect(w, h, 1);
    p.blob(x0, y0, w, h, shape, props.dead ? SLATE : INK);
    if (props.dead) {
      scorch(p, x0, y0, w, h, shape);
      // Its lid cracked.
      for (let i = 0; i < 9; i++) p.px(x0 + 11 + i, y0 + 5 + ((i * 5) % 7), VOID);
      return;
    }
    p.inner(x0, y0, w, h, shape, SLATE, (_x, y) => y === 1);
    p.rect(x0, y0 + h / 2 - 3, 3, 6, VOID);
    p.rect(x0 + 1, y0 + h / 2 - 2, 1, 4, SLATE);
    // The dot by pin 1.
    p.rect(x0 + 3, y0 + h - 5, 2, 2, STEEL);
    p.ctext(name, x0 + w / 2 + 1, y0 + h / 2 - 2, BONE);
  };

/** The rounded top and straight sides of an LED, `w` pixels wide. */
const domeShape =
  (w: number, h: number): Inside =>
  (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const r = w / 2;
    return y >= r || (x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2 <= r * r;
  };

const drawRgb: DrawFn = (p, X, Y, props) => {
  // Four legs, spread to the holes; the common one is the longest.
  p.rect(X(0) - 1, Y(0) - 4, X(3) - X(0) + 2, 1, STEEL);
  legs(p, X, Y, [0, 1, 2, 3], Y(0) - 4);
  p.rect(X(1) - 2, Y(0) - 3, 1, 2, FOG);
  const w = 18;
  const x0 = X(1.5) - w / 2;
  const y0 = Y(0) - 23;
  const dome = domeShape(w, 17);
  p.blob(x0, y0, w, 17, dome, props.dead ? STEEL : FOG);
  p.rect(x0 - 1, y0 + 17, w + 2, 2, VOID);
  p.rect(x0, y0 + 17, w, 1, FOG);
  if (props.dead) p.inner(x0, y0, w, 17, dome, SLATE, (x, y) => speckle(x, y, 2));
  // The three little chips inside: a dark one has burned out.
  const lost = props.dead ? num(props.lost, 7) || 7 : 0;
  [BRICK, LIME, SKY].forEach((c, i) => p.rect(x0 + 3 + i * 4, y0 + 9, 3, 3, lost & (1 << i) ? VOID : c));
  if (!props.dead) {
    p.px(x0 + 5, y0 + 3, BONE);
    p.px(x0 + 4, y0 + 4, BONE);
    p.px(x0 + 3, y0 + 6, BONE);
  }
};

/** The bars of a 7-segment display (and its dot), in pixels from its first leg: x, y, w, h. */
export const SEGMENT_BARS: readonly (readonly [number, number, number, number])[] = [
  [8, -43, 14, 4],
  [23, -39, 4, 13],
  [23, -22, 4, 13],
  [8, -9, 14, 4],
  [3, -22, 4, 13],
  [3, -39, 4, 13],
  [8, -26, 14, 4],
  [29, -9, 4, 4],
];

const drawDisplay: DrawFn = (p, X, Y, props) => {
  const x0 = X(0) - 4;
  const y0 = Y(-6) - 4;
  const w = X(4) + 4 - x0;
  const h = Y(0) + 4 - y0;
  p.box(x0, y0, w, h, INK, 1);
  // The pins are underneath: dots show where.
  for (let c = 0; c < 5; c++) for (const r of [0, -6]) p.rect(X(c) - 1, Y(r) - 1 + (r ? 0 : 1), 2, 2, COPPER);
  const lost = props.dead ? num(props.lost, 255) || 255 : 0;
  SEGMENT_BARS.forEach(([x, y, bw, bh], i) => {
    const gone = lost & (1 << i);
    p.rect(X(0) + x, Y(0) + y, bw, bh, gone ? VOID : SLATE);
    if (gone)
      for (let j = 0; j < bw; j++)
        for (let k = 0; k < bh; k++) if (speckle(j, k, 3)) p.px(X(0) + x + j, Y(0) + y + k, BROWN);
  });
};

const drawPhoto: DrawFn = (p, X, Y, props) => {
  legs(p, X, Y, [0, 1], Y(0) - 5);
  const w = 14;
  const h = 14;
  const x0 = X(0.5) - w / 2;
  const y0 = Y(0) - 21;
  const dome = domeShape(w, h);
  p.blob(x0, y0, w, h, dome, props.dead ? SLATE : INK);
  p.rect(x0 - 1, y0 + h, w + 1, 2, VOID);
  p.rect(x0, y0 + h, w - 1, 1, SLATE);
  if (props.dead) return scorch(p, x0, y0, w, h, dome);
  // Its eye, and a glint on the dark plastic.
  p.rect(x0 + 5, y0 + 8, 4, 3, VIOLET);
  p.px(x0 + 4, y0 + 3, BONE);
  p.px(x0 + 3, y0 + 4, BONE);
  p.px(x0 + 3, y0 + 5, STEEL);
};

const DRAW: Record<string, DrawFn> = {
  supply: drawSupply,
  solar: drawSolar,
  tilt: drawTilt,
  reed: drawReed,
  bridge: drawBridge,
  regulator: drawTo220,
  opamp: drawDip('358'),
  timer: drawDip('555'),
  rgb: drawRgb,
  display: drawDisplay,
  phototransistor: drawPhoto,
  tmp36: (p, X, Y, props) => drawTo92(p, X, Y, { ...props, model: 'T36' }),
  battery: drawBattery,
  ground: drawGround,
  resistor: drawResistor,
  pot: drawPot,
  capacitor: drawCapacitor,
  electrolytic: drawElectrolytic,
  inductor: drawInductor,
  switch: drawToggle,
  slide: drawSlide,
  button: drawButton,
  fuse: drawFuse,
  diode: drawDiode(false),
  zener: drawDiode(true),
  led: drawLed,
  npn: drawTo92,
  pnp: drawTo92,
  nmos: (p, X, Y, props) =>
    props.model === 'IRLZ44N' ? drawTo220(p, X, Y, props) : drawTo92(p, X, Y, props),
  pmos: (p, X, Y, props) =>
    props.model === 'IRF9540' ? drawTo220(p, X, Y, props) : drawTo92(p, X, Y, props),
  bulb: drawBulb,
  motor: drawMotor,
  relay: drawRelay,
  buzzer: drawBuzzer,
  speaker: drawSpeaker,
  ldr: drawLdr,
  ntc: drawNtc,
};

// ------------------------------------------------------------------ the cache

const cache = new Map<string, Sprite>();

onPaletteChange(() => cache.clear());

/** The props that change how a part looks (live values like the pot's knob are rounded). */
function lookKey(part: PartInstance): string {
  const props = { ...part.props };
  if (typeof props.turn === 'number') props.turn = Math.round(props.turn * 32) / 32;
  return `${part.type}|${JSON.stringify(props)}`;
}

/** The sprite of a part (unrotated), from the cache. */
export function partSprite(part: PartInstance): Sprite | null {
  if (part.type === 'breadboard') return boardSprite(part.props.size, part.props.split === true);
  const draw = DRAW[part.type];
  const def = PART_DEFS[part.type];
  if (!draw || !def) return null;
  const key = lookKey(part);
  const hit = cache.get(key);
  if (hit) return hit;
  const props = { ...part.props };
  if (typeof props.turn === 'number') props.turn = Math.round(props.turn * 32) / 32;
  const body = def.body(props);
  const left = Math.floor(body.x * AP) - 2;
  const top = Math.floor(body.y * AP) - 2;
  const w = Math.ceil((body.x + body.w) * AP) + 2 - left;
  const h = Math.ceil((body.y + body.h) * AP) + 2 - top;
  const { canvas, ctx } = makeCanvas(w, h);
  const painter = new Painter(ctx);
  const ox = -left;
  const oy = -top;
  draw(
    painter,
    (c) => ox + Math.round(c * AP),
    (c) => oy + Math.round(c * AP),
    props,
  );
  const sprite: Sprite = { canvas, ox, oy, w, h };
  if (cache.size > 400) cache.clear();
  cache.set(key, sprite);
  return sprite;
}

/** A breadboard: holes, rails, the centre channel, row letters and column numbers. */
export function boardSprite(size: unknown, split: boolean): Sprite {
  const L = boardLayout(size, split);
  const key = `breadboard|${L.size}|${split && L.size === 'full'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const w = L.body.w * AP;
  const h = L.body.h * AP;
  const ox = Math.round(-L.body.x * AP);
  const oy = Math.round(-L.body.y * AP);
  const { canvas, ctx } = makeCanvas(w, h);
  const p = new Painter(ctx);
  const X = (c: number) => ox + Math.round(c * AP);
  const Y = (c: number) => oy + Math.round(c * AP);
  // The plastic: a light top face over a darker edge.
  p.rect(0, 0, w, h, FOG);
  p.rect(1, 1, w - 2, h - 3, BONE);
  p.rect(0, h - 2, w, 2, STEEL);
  // The centre channel that a chip straddles.
  const rows = L.rows;
  const ch = (Y(rows.e!) + Y(rows.f!)) / 2;
  p.rect(2, ch - 3, w - 4, 6, FOG);
  p.rect(2, ch - 1, w - 4, 2, STEEL);
  // Power rails: a red line by each + rail and a blue line by each − rail.
  if (L.railRows) {
    const r = L.railRows;
    const gap = L.size === 'full' && split ? X(L.cols / 2 + 0.5) : -1;
    const line = (y: number, c: number) => {
      if (gap < 0) p.rect(X(1), y, X(L.cols) - X(1), 1, c);
      else {
        p.rect(X(1), y, gap - 3 - X(1), 1, c);
        p.rect(gap + 3, y, X(L.cols) - gap - 3, 1, c);
      }
    };
    line(Y(r['top+']) - 3, BRICK);
    line(Y(r['top-']) + 4, SKY);
    line(Y(r['bot+']) - 4, BRICK);
    line(Y(r['bot-']) + 3, SKY);
    for (const [rail, sign, c] of [
      ['top+', '+', BRICK],
      ['top-', '-', SKY],
      ['bot+', '+', BRICK],
      ['bot-', '-', SKY],
    ] as const) {
      p.ctext(sign, X(0), Y(r[rail]) - 2, c);
      p.ctext(sign, X(L.cols + 1), Y(r[rail]) - 2, c);
    }
    // Column numbers between the rails and the main area.
    for (let col = 1; col <= L.cols; col++) {
      if (col !== 1 && col % 5 !== 0) continue;
      p.ctext(String(col), X(col), Y(rows.a! - 1) - 2, STEEL);
      p.ctext(String(col), X(col), Y(rows.j! + 1) - 2, STEEL);
    }
  }
  for (const [letter, row] of Object.entries(rows)) {
    p.ctext(letter, X(0), Y(row) - 3, STEEL);
    p.ctext(letter, X(L.cols + 1), Y(row) - 3, STEEL);
  }
  // The holes. Rail holes get a coloured rim.
  for (const hole of L.holes) {
    const x = X(hole.dx);
    const y = Y(hole.dy);
    const rim =
      hole.strip.startsWith('top+') || hole.strip.startsWith('bot+')
        ? BRICK
        : hole.strip.startsWith('top-') || hole.strip.startsWith('bot-')
          ? SKY
          : STEEL;
    p.rect(x - 2, y - 2, 4, 4, rim);
    p.rect(x - 1, y - 1, 2, 2, VOID);
    p.px(x - 2, y - 2, FOG);
  }
  const sprite: Sprite = { canvas, ox, oy, w, h };
  cache.set(key, sprite);
  return sprite;
}

/** A colour that stands for a part at low zoom (and in the minimap). */
export function blockColor(type: string): number {
  switch (type) {
    case 'breadboard':
      return BONE;
    case 'battery':
      return COPPER;
    case 'resistor':
    case 'pot':
      return FOG;
    case 'led':
      return BRICK;
    case 'capacitor':
    case 'electrolytic':
      return PATINA;
    case 'relay':
      return SKY;
    case 'bulb':
      return AMBER;
    case 'rgb':
      return VIOLET;
    case 'solar':
      return SKY;
    case 'supply':
      return STEEL;
    default:
      return SLATE;
  }
}

/** Colours a jumper wire can have (palette slots), in the order the inspector offers them. */
export const WIRE_COLORS: { slot: number; name: string }[] = [
  { slot: BRICK, name: 'Red' },
  { slot: SKY, name: 'Blue' },
  { slot: INK, name: 'Black' },
  { slot: AMBER, name: 'Yellow' },
  { slot: LIME, name: 'Green' },
  { slot: COPPER, name: 'Orange' },
  { slot: BONE, name: 'White' },
  { slot: VIOLET, name: 'Violet' },
  { slot: BROWN, name: 'Brown' },
  { slot: STEEL, name: 'Grey' },
];

export const wireColorName = (slot: number) => WIRE_COLORS.find((c) => c.slot === slot)?.name ?? 'Coloured';
