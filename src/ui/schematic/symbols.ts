/**
 * The symbols of a schematic, drawn with a square pen two pixels wide. A symbol is made once
 * for every look it can have (a switch open or closed, an LED lit or not) and then only copied.
 *
 * Coordinates are art pixels, 8 to a cell: x from the middle line of the symbol, y from the top
 * of its body. The pen covers the pixels at −1 and 0, so what it draws lies centred on the grid
 * lines, just as the wires do.
 */
import { color } from '../../styles/tokens';
import { SLOT } from '../../styles/palette';
import { AP, makeCanvas, type Ctx2D, type Sprite } from '../bench/painter';
import type { ResistorStyle } from '../state/settings-data';
import type { Unit } from './units';

const { INK, STEEL, FOG, AMBER, BRICK, SKY } = SLOT;

/** How a symbol looks at the moment. */
export interface Look {
  /** Colour of its lines, and what is inside it. */
  line: number;
  fill: number | null;
  /** Switches: joined; a changeover: joined to its lower contact. */
  on: boolean;
  /** A generator's wave. */
  wave: string;
  /** Upside down. */
  flip: boolean;
  mirror: boolean;
  /** The + input of an op-amp is the lower one. */
  swap: boolean;
  /** Cells in the battery (one or more). */
  cells: number;
  resistors: ResistorStyle;
}

/** Room around a body for arrows of light and the like. */
const MARGIN = 6;

type XY = [number, number];

class Pen {
  constructor(
    private readonly ctx: Ctx2D,
    private readonly ox: number,
    private readonly oy: number,
    private readonly flip: number | null,
    private readonly mirror: boolean,
  ) {}

  /** One pixel; the flips happen here, so nothing else has to know about them. */
  dot(x: number, y: number): void {
    const px = this.mirror ? -1 - x : x;
    const py = this.flip === null ? y : this.flip - 1 - y;
    this.ctx.fillRect(this.ox + px, this.oy + py, 1, 1);
  }

  ink(slot: number): void {
    this.ctx.fillStyle = color(slot);
  }

  /** The square nib. */
  nib(x: number, y: number): void {
    this.dot(x - 1, y - 1);
    this.dot(x, y - 1);
    this.dot(x - 1, y);
    this.dot(x, y);
  }

  line(...pts: XY[]): void {
    for (let k = 1; k < pts.length; k++) this.stroke(pts[k - 1]!, pts[k]!, (x, y) => this.nib(x, y));
    if (pts.length === 1) this.nib(...pts[0]!);
  }

  /** One pixel wide. */
  thin(...pts: XY[]): void {
    for (let k = 1; k < pts.length; k++) this.stroke(pts[k - 1]!, pts[k]!, (x, y) => this.dot(x, y));
  }

  private stroke([x0, y0]: XY, [x1, y1]: XY, put: (x: number, y: number) => void): void {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++)
      put(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n));
  }

  /** From x0 up to (but without) x1, and the same downwards. */
  rect(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.dot(x, y);
  }

  /** Everything within a distance of a point (between the pixels at −1 and 0). */
  disc(cx: number, cy: number, r: number, inner = -1): void {
    for (let y = Math.floor(cy - r) - 1; y <= cy + r; y++)
      for (let x = Math.floor(cx - r) - 1; x <= cx + r; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= r && d > inner) this.dot(x, y);
      }
  }

  ring(cx: number, cy: number, r: number): void {
    this.disc(cx, cy, r, r - 1.8);
  }

  /** A solid triangle: a level side of half width `w` at y0, its tip on the middle line at y1. */
  wedge(cx: number, w: number, y0: number, y1: number): void {
    const step = Math.sign(y1 - y0);
    const n = Math.abs(y1 - y0);
    for (let k = 0; k <= n; k++) {
      const half = Math.max(1, Math.round(w * (1 - k / (n + 1))));
      const y = y0 + step * k - (step < 0 ? 1 : 0);
      for (let x = cx - half; x < cx + half; x++) this.dot(x, y);
    }
  }

  /** A small arrow from one point to another, with a head of three pixels. */
  arrow([x0, y0]: XY, [x1, y1]: XY): void {
    this.thin([x0, y0], [x1, y1]);
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    for (const side of [-1, 1])
      this.thin(
        [x1, y1],
        [Math.round(x1 - ux * 3 + uy * 2.4 * side), Math.round(y1 - uy * 3 - ux * 2.4 * side)],
      );
  }
}

/** Two arrows of light, on their way in or out, on the left of the body. */
function light(p: Pen, out: boolean, y: number, x = -7): void {
  for (const dy of [0, 8]) {
    const near: XY = [x, y + 5 + dy];
    const far: XY = [x - 5, y + dy];
    if (out) p.arrow(near, far);
    else p.arrow(far, near);
  }
}

/** The body of a resistor between y0 and y1, with its leads up to 0 and h. */
function resistor(p: Pen, look: Look, fill: number, y0 = 4, y1 = 20, h = 24): void {
  if (look.resistors === 'box') {
    p.ink(fill);
    p.rect(-4, y0, 4, y1);
    p.ink(look.line);
    p.line([0, 1], [0, y0]);
    p.line([0, y1], [0, h - 1]);
    p.line([-4, y0], [4, y0], [4, y1], [-4, y1], [-4, y0]);
    return;
  }
  p.ink(look.line);
  p.line([0, 1], [0, 2], [5, 4], [-5, 8], [5, 12], [-5, 16], [5, 20], [0, 22], [0, h - 1]);
}

/** The triangle and the bar of a diode, with its leads. `bar` draws the ends of the bar. */
function diode(p: Pen, look: Look, bar?: () => void): void {
  p.ink(look.line);
  p.line([0, 1], [0, 7]);
  p.line([0, 16], [0, 23]);
  p.wedge(0, 8, 7, 16);
  if (look.fill !== null) {
    p.ink(look.fill);
    p.wedge(0, 5, 9, 14);
  }
  p.ink(look.line);
  p.line([-7, 17], [7, 17]);
  bar?.();
}

/** The little ring of a switch contact. */
function contact(p: Pen, look: Look, x: number, y: number): void {
  p.ink(INK);
  p.disc(x, y, 1.5);
  p.ink(look.line);
  p.disc(x, y, 2.6, 1);
}

/** Three-legged semiconductors stand in a circle. */
function circle(p: Pen, look: Look): void {
  p.ink(look.fill ?? INK);
  p.disc(-1, 12, 10.5);
  p.ink(STEEL);
  p.disc(-1, 12, 11.2, 10.2);
}

type Draw = (p: Pen, look: Look) => void;

/** A bipolar transistor: the arrow on its emitter points the way the current goes. */
const bjt =
  (type: 'npn' | 'pnp', base = true): Draw =>
  (p, look) => {
    circle(p, look);
    p.ink(look.line);
    if (base) p.line([-11, 12], [-7, 12]);
    p.rect(-8, 5, -5, 19);
    p.line([-5, 9], [0, 4], [0, 1]);
    p.line([-5, 15], [0, 20], [0, 23]);
    p.ink(AMBER);
    for (let k = 0; k < 6; k++)
      if (type === 'npn') p.rect(1 - k, 16 + k, 2, 17 + k);
      else p.rect(-5, 5 + k, -4 + k, 6 + k);
  };

const mosfet =
  (channel: 'n' | 'p'): Draw =>
  (p, look) => {
    circle(p, look);
    p.ink(look.line);
    p.line([-11, 12], [-8, 12]);
    p.line([-8, 6], [-8, 18]);
    // The channel in three pieces: it is only there while the gate asks for it.
    p.rect(-5, 4, -3, 9);
    p.rect(-5, 10, -3, 14);
    p.rect(-5, 15, -3, 20);
    p.line([0, 1], [0, 7], [-3, 7]);
    p.line([-3, 17], [0, 17], [0, 23]);
    p.thin([-3, 11], [-1, 11]);
    p.thin([-3, 12], [-1, 12]);
    p.line([0, 12], [0, 17]);
    p.ink(AMBER);
    if (channel === 'n') {
      p.dot(-3, 11);
      p.dot(-3, 12);
      p.rect(-2, 10, -1, 14);
      p.rect(-1, 9, 0, 15);
    } else {
      p.dot(-1, 11);
      p.dot(-1, 12);
      p.rect(-2, 10, -1, 14);
      p.rect(-3, 9, -2, 15);
    }
  };

/** A ring with something in it, with its leads. */
const round =
  (inside?: Draw): Draw =>
  (p, look) => {
    p.ink(look.fill ?? INK);
    p.disc(0, 12, 10);
    p.ink(look.line);
    p.line([0, 1], [0, 2]);
    p.line([0, 23], [0, 23]);
    p.ring(0, 12, 11);
    inside?.(p, look);
  };

const SYMBOLS: Record<Exclude<Unit['shape'], 'box' | 'flag'>, Draw> = {
  resistor: (p, look) => resistor(p, look, look.fill ?? INK),
  pot: (p, look) => {
    resistor(p, look, look.fill ?? INK);
    p.ink(look.line);
    p.line([-11, 12], [-7, 12]);
    // The tip of the wiper.
    p.rect(-8, 9, -7, 15);
    p.rect(-7, 10, -6, 14);
    p.rect(-6, 11, -5, 13);
  },
  ldr: (p, look) => {
    resistor(p, look, look.fill ?? INK);
    p.ink(AMBER);
    light(p, false, 4, -6);
  },
  ntc: (p, look) => {
    resistor(p, look, look.fill ?? INK);
    p.ink(BRICK);
    p.line([-11, 20], [-7, 20], [7, 4]);
  },
  capacitor: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 9]);
    p.line([0, 15], [0, 23]);
    p.line([-7, 9], [7, 9]);
    p.line([-7, 15], [7, 15]);
  },
  electrolytic: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 9]);
    p.line([0, 15], [0, 23]);
    p.line([-7, 9], [7, 9]);
    p.line([-7, 17], [-4, 15], [4, 15], [7, 17]);
    p.ink(BRICK);
    p.rect(-8, 4, -3, 5);
    p.rect(-6, 2, -5, 7);
  },
  inductor: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 3]);
    p.line([0, 21], [0, 23]);
    for (const y of [3, 9, 15]) p.line([0, y], [3, y], [5, y + 2], [5, y + 4], [3, y + 6], [0, y + 6]);
  },
  battery: (p, look) => {
    const pairs = look.cells > 1 ? 2 : 1;
    const top = pairs === 2 ? 6 : 9;
    p.ink(look.line);
    p.line([0, 1], [0, top]);
    for (let k = 0; k < pairs; k++) {
      const y = top + k * 8;
      p.ink(look.line);
      p.line([-7, y], [7, y]);
      p.rect(-4, y + 3, 4, y + 6);
    }
    p.ink(look.line);
    p.line([0, top + (pairs - 1) * 8 + 5], [0, 23]);
    p.ink(BRICK);
    p.rect(-8, 2, -3, 3);
    p.rect(-6, 0, -5, 5);
  },
  solar: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 10]);
    p.line([-7, 10], [7, 10]);
    p.rect(-4, 13, 4, 16);
    p.line([0, 15], [0, 23]);
    p.ink(AMBER);
    light(p, false, 0, -9);
    p.ink(BRICK);
    p.rect(3, 4, 8, 5);
    p.rect(5, 2, 6, 7);
  },
  supply: round((p) => {
    p.ink(BRICK);
    p.rect(-3, 6, 3, 8);
    p.rect(-1, 4, 1, 10);
    p.ink(SKY);
    p.rect(-3, 16, 3, 18);
  }),
  generator: round((p, look) => {
    p.ink(AMBER);
    if (look.wave === 'square') p.thin([-6, 12], [-6, 8], [0, 8], [0, 16], [6, 16], [6, 12]);
    else if (look.wave === 'triangle') p.thin([-8, 12], [-4, 7], [3, 17], [7, 12]);
    else p.thin([-8, 12], [-7, 9], [-5, 7], [-3, 7], [-1, 10], [0, 13], [2, 16], [4, 16], [6, 14], [7, 11]);
  }),
  switch: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 3]);
    p.line([0, 21], [0, 23]);
    if (look.on) p.line([0, 18], [0, 7]);
    else p.line([0, 18], [-8, 7]);
    contact(p, look, 0, 5);
    contact(p, look, 0, 19);
  },
  button: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 3]);
    p.line([0, 21], [0, 23]);
    const x = look.on ? -3 : -7;
    p.line([x, 5], [x, 19]);
    p.line([x, 12], [x - 4, 12]);
    p.line([x - 5, 9], [x - 5, 15]);
    contact(p, look, 0, 5);
    contact(p, look, 0, 19);
  },
  tilt: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 6]);
    p.line([0, 18], [0, 23]);
    p.ink(STEEL);
    p.line([-8, 6], [-8, 18]);
    p.line([-8, 5], [4, 5]);
    p.line([-8, 19], [4, 19]);
    // A ball that rolls off its contacts.
    p.ink(look.on ? look.line : FOG);
    p.disc(look.on ? 1 : -4, 12, 4.4);
    p.ink(look.line);
    p.line([0, 6], [0, 8]);
    p.line([0, 16], [0, 18]);
  },
  reed: (p, look) => {
    p.ink(INK);
    p.rect(-5, 3, 5, 21);
    p.ink(STEEL);
    p.thin([-3, 2], [2, 2], [5, 5], [5, 18], [2, 21], [-3, 21], [-6, 18], [-6, 5], [-3, 2]);
    p.ink(look.line);
    p.line([0, 1], [0, 8]);
    if (look.on) p.line([0, 23], [0, 9]);
    else p.line([0, 23], [0, 18], [-4, 9]);
    if (look.on) {
      // The magnet that is near.
      p.ink(BRICK);
      p.rect(-13, 8, -9, 12);
      p.ink(SKY);
      p.rect(-13, 12, -9, 16);
    }
  },
  changeover: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 2]);
    p.line([0, 23], [0, 23]);
    p.line([-11, 12], [-9, 12]);
    if (look.on) p.line([-7, 12], [-1, 18]);
    else p.line([-7, 12], [-1, 6]);
    contact(p, look, 0, 4);
    contact(p, look, 0, 20);
    contact(p, look, -8, 12);
  },
  coil: (p, look) => {
    p.ink(look.fill ?? INK);
    p.rect(-10, 7, 10, 17);
    p.ink(look.line);
    p.line([0, 1], [0, 7]);
    p.line([0, 17], [0, 23]);
    p.line([-10, 7], [10, 7], [10, 17], [-10, 17], [-10, 7]);
    p.line([-4, 16], [4, 8]);
  },
  fuse: (p, look) => {
    p.ink(look.fill ?? INK);
    p.rect(-4, 4, 4, 20);
    p.ink(look.line);
    p.line([-4, 4], [4, 4], [4, 20], [-4, 20], [-4, 4]);
    if (look.on) p.line([0, 1], [0, 23]);
    else {
      p.line([0, 1], [0, 8]);
      p.line([0, 16], [0, 23]);
    }
  },
  diode: (p, look) => diode(p, look),
  schottky: (p, look) =>
    diode(p, look, () => {
      p.line([-7, 17], [-7, 14], [-5, 14]);
      p.line([7, 17], [7, 20], [5, 20]);
    }),
  zener: (p, look) =>
    diode(p, look, () => {
      p.line([-7, 17], [-9, 20]);
      p.line([7, 17], [9, 14]);
    }),
  led: (p, look) => {
    diode(p, look);
    p.ink(look.fill === null || look.fill === INK ? STEEL : look.fill);
    light(p, true, 4, -8);
  },
  bridge: (p, look) => {
    p.ink(look.fill ?? INK);
    for (let y = 2; y < 30; y++) {
      const half = 14 - Math.abs(y - 16);
      p.rect(-half, y, half, y + 1);
    }
    p.ink(look.line);
    p.line([0, 1], [0, 2]);
    p.line([0, 30], [0, 31]);
    p.line([-15, 16], [-14, 16]);
    p.line([14, 16], [15, 16]);
    p.line([0, 2], [14, 16], [0, 30], [-14, 16], [0, 2]);
    // Current only ever goes up through it.
    p.wedge(0, 5, 20, 13);
    p.line([-4, 12], [4, 12]);
    p.line([0, 20], [0, 23]);
    p.line([0, 9], [0, 12]);
  },
  npn: bjt('npn'),
  pnp: bjt('pnp'),
  phototransistor: (p, look) => {
    bjt('npn', false)(p, look);
    p.ink(AMBER);
    light(p, false, 5, -9);
  },
  nmos: mosfet('n'),
  pmos: mosfet('p'),
  amp: (p, look) => {
    p.ink(look.fill ?? INK);
    for (let x = -14; x < 15; x++) {
      const half = Math.max(0, Math.round((15 - x) * 0.5));
      p.rect(x, 16 - half, x + 1, 16 + half);
    }
    p.ink(look.line);
    p.line([-15, 1], [15, 16], [-15, 31], [-15, 1]);
    p.line([0, 0], [0, 8]);
    p.line([0, 24], [0, 32]);
    const sign = (y: number, plus: boolean): void => {
      p.ink(plus ? BRICK : SKY);
      p.rect(-11, y - 1, -6, y);
      if (plus) p.rect(-9, y - 3, -8, y + 2);
    };
    sign(8, !look.swap);
    sign(24, look.swap);
  },
  bulb: round((p, look) => {
    p.ink(look.line);
    p.line([-7, 5], [7, 19]);
    p.line([7, 5], [-7, 19]);
  }),
  motor: round(),
  meter: round(),
  buzzer: (p, look) => {
    p.ink(look.fill ?? INK);
    for (let y = 3; y < 21; y++) p.rect(0, y, Math.round(Math.sqrt(100 - (y + 0.5 - 12) ** 2)), y + 1);
    p.ink(look.line);
    p.line([0, 1], [0, 23]);
    for (let a = -90; a <= 90; a += 3)
      p.nib(
        Math.round(10 * Math.cos((a * Math.PI) / 180)),
        Math.round(12 + 9 * Math.sin((a * Math.PI) / 180)),
      );
  },
  speaker: (p, look) => {
    p.ink(look.fill ?? INK);
    p.rect(-3, 7, 4, 17);
    for (let x = 4; x < 11; x++) p.rect(x, 11 - x, x + 1, 13 + x);
    p.ink(look.line);
    p.line([0, 1], [0, 7]);
    p.line([0, 17], [0, 23]);
    p.line([-3, 7], [4, 7], [4, 17], [-3, 17], [-3, 7]);
    p.line([4, 7], [10, 1], [10, 23], [4, 17]);
  },
  ground: (p, look) => {
    p.ink(look.line);
    p.line([0, 1], [0, 2]);
    p.line([-7, 2], [7, 2]);
    p.line([-4, 5], [4, 5]);
    p.line([-1, 8], [1, 8]);
  },
};

const cache = new Map<string, Sprite>();

/** Colours changed: everything has to be drawn again. */
export const forgetSymbols = (): void => cache.clear();

/** A picture of a symbol. Its anchor is on its middle line, at the top of its body. */
export function symbolSprite(unit: Unit, look: Look): Sprite | null {
  const { shape } = unit;
  if (shape === 'box' || shape === 'flag') return null;
  const key = [
    shape,
    look.line,
    look.fill,
    look.on,
    look.wave,
    look.flip,
    look.mirror,
    look.swap,
    look.cells > 1,
    look.resistors,
  ].join();
  let s = cache.get(key);
  if (s) return s;
  const half = unit.hw * AP + MARGIN;
  const h = unit.h * AP;
  const { canvas, ctx } = makeCanvas(half * 2, h + MARGIN * 2);
  const pen = new Pen(ctx, half, MARGIN, look.flip ? h : null, look.mirror);
  SYMBOLS[shape](pen, look);
  s = { canvas, ox: half, oy: MARGIN, w: half * 2, h: h + MARGIN * 2 };
  cache.set(key, s);
  return s;
}
