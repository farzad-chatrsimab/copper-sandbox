/**
 * What the parts look like in the landscape of the charges: a battery is a lift, a resistor a
 * slope with pegs in it, an LED a drop with a flash at the bottom, a capacitor two plates where
 * charges gather, a transistor a sluice that a trickle at its side opens. All sizes are in art
 * pixels, and everything stretches between the heights its pins happen to have.
 */
import {
  damageOf,
  meterDisplay,
  resistorBands,
  type CompiledPart,
  type PartInstance,
  type Pt,
} from '../../engine';
import type { Readouts } from '../../engine/devices/device';
import { arrayLeds, LEDS } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { glow, ledBrightness, overheat, ripples } from '../bench/live';
import { AP, num } from '../bench/painter';
import { bandColor } from '../bench/sprites';
import { beads, px, type Brush } from './brush';
import type { Stand } from './terrain';

const { VOID, INK, SLATE, STEEL, FOG, BONE, LIME, AMBER, COPPER, BRICK, SKY, BROWN, PATINA, VIOLET } = SLOT;

/** Everything there is to know about one part at this moment. */
export interface Piece {
  s: Stand;
  part: PartInstance;
  p: CompiledPart;
  /** Where its pins are (art pixels), and the colours of their voltages. */
  x: number[];
  y: number[];
  hue: number[];
  /** Between what heights a pin goes up and down, when that is too quick to follow. */
  swing: ([number, number] | null)[];
  /** Volts at a pin, and amps that go into the part there. */
  volts: number[];
  amps: number[];
  /** Whether there is power, and the volts from the bottom of the scale to the top. */
  on: boolean;
  span: number;
  r: Readouts;
  watts: number;
  clock: number;
  /** How far the charges on one of its paths have come (0 to 1 of the way to the next one). */
  phase: (path: number) => number;
}

/** The ways charges take through a part. */
export interface Way {
  pts: Pt[];
  amps: number;
}

/** Balls lie on top of the ground, not in it (cells). */
export const LIFT = 3 / AP;

/** The top of a slope from one spot to another, with a short landing at both ends. */
function ramp(xa: number, ya: number, xb: number, yb: number): (x: number) => number {
  const land = Math.min(3, Math.abs(xb - xa) / 4);
  const from = xa + land * Math.sign(xb - xa);
  const len = xb - xa - 2 * land * Math.sign(xb - xa);
  return (x) => ya + (yb - ya) * Math.min(1, Math.max(0, (x - from) / len));
}

// ------------------------------------------------------------------ where charges go

const isPnp = (s: Stand): boolean => s.unit.shape === 'pnp' || s.unit.shape === 'pmos';
const isMos = (s: Stand): boolean => s.unit.shape === 'nmos' || s.unit.shape === 'pmos';

/** Where the wiper of a potentiometer is, from pin a (0) to pin b (1). */
const wiperAt = (part: PartInstance): number => Math.min(0.9, Math.max(0.1, num(part.props.turn, 0.5)));

/** Which of its ends the middle of a changeover switch leads to. */
export function closedEnd(part: PartInstance, r: Readouts): 0 | 1 {
  if (part.type === 'relay') return r.energized ? 1 : 0;
  return part.props.right === true ? 1 : 0;
}

/** Whether charges can get across a switch. */
export function isClosed(part: PartInstance, r: Readouts): boolean {
  const broken = damageOf(part.type, part.props);
  switch (part.type) {
    case 'switch':
      return part.props.on === true;
    case 'button':
      return !!r.pressed;
    case 'tilt':
      return part.props.tilted !== true;
    case 'reed':
      return part.props.magnet === true || !!broken;
    default:
      return !broken;
  }
}

/** The bends of a slope, so that balls roll along it (cells). */
function rolling(c: Piece, a: number, b: number, at = [c.x[a]!, c.x[b]!]): Pt[] {
  const [xa, xb] = at as [number, number];
  const land = Math.min(3, Math.abs(xb - xa) / 4) * Math.sign(xb - xa);
  return [
    [xa / AP, c.y[a]! / AP - LIFT],
    [(xa + land) / AP, c.y[a]! / AP - LIFT],
    [(xb - land) / AP, c.y[b]! / AP - LIFT],
    [xb / AP, c.y[b]! / AP - LIFT],
  ];
}

/** Where the four diodes of a rectifier are, from its middle (art pixels). */
const NEAR = 9;
const FAR = 17;

export function waysOf(c: Piece): Way[] {
  const { s, x, y, amps } = c;
  const cx = s.cx;
  const at = (pin: number): number => y[pin]! / AP;
  const fall = (from: number, to: number): Pt[] => [
    [cx, at(from) - LIFT],
    [cx, at(to) - LIFT],
  ];
  switch (s.kind) {
    case 'lift':
      return [{ pts: fall(1, 0), amps: -amps[0]! }];
    case 'slope':
    case 'bridge':
      return [{ pts: rolling(c, 0, 1), amps: amps[0]! }];
    case 'gauge': {
      const through = String(c.part.props.dial).match(/^m?a$/);
      return [{ pts: through ? rolling(c, 0, 1) : [], amps: amps[0]! }];
    }
    case 'drop':
      return [{ pts: fall(0, 1), amps: amps[0]! }];
    case 'track': {
      const contact = x[0]! + (x[1]! - x[0]!) * wiperAt(c.part);
      return [
        { pts: rolling(c, 0, 2, [x[0]!, contact]), amps: amps[0]! },
        { pts: rolling(c, 1, 2, [x[1]!, contact]), amps: amps[1]! },
        {
          pts: [
            [x[2]! / AP, at(2) - LIFT],
            [contact / AP, at(2) - LIFT],
          ],
          amps: amps[2]!,
        },
      ];
    }
    case 'points':
      return [0, 1].map((k) => ({
        pts: closedEnd(c.part, c.r) === k ? rolling(c, k, 2) : [],
        amps: amps[k]!,
      }));
    case 'valve': {
      const foot = isPnp(s) ? 0 : 1;
      const main = isPnp(s) ? -amps[1]! : amps[0]!;
      if (isMos(s)) return [{ pts: fall(0, 1), amps: amps[0]! }];
      return [
        { pts: fall(0, 1), amps: main },
        {
          pts: [
            [x[2]! / AP, at(2) - LIFT],
            [cx, at(2) - LIFT],
            [cx, at(foot) - LIFT],
          ],
          amps: amps[2]!,
        },
      ];
    }
    case 'rectifier':
      // Into a ~ and out at +, or in at − and out at a ~: never both at once.
      return [2, 3].flatMap((pin) => {
        const dir = Math.sign(x[pin]! - px(cx));
        const via = (off: number, from: number, to: number): Pt[] => [
          [(from < 2 ? px(cx) : x[from]!) / AP, at(from) - LIFT],
          [cx + (dir * off) / AP, at(from) - LIFT],
          [cx + (dir * off) / AP, at(to) - LIFT],
          [(to < 2 ? px(cx) : x[to]!) / AP, at(to) - LIFT],
        ];
        return [
          { pts: via(NEAR, pin, 0), amps: Math.max(0, amps[pin]!) },
          { pts: via(FAR, 1, pin), amps: Math.max(0, -amps[pin]!) },
        ];
      });
    default:
      return [];
  }
}

// ------------------------------------------------------------------ what they look like

/** Heat rises: little waves above a spot, the more the hotter. */
function haze(b: Brush, c: Piece, x: number, y: number, wide: number, strength: number): void {
  const n = Math.round(Math.min(1, strength) * 9);
  for (let k = 0; k < n; k++) {
    const t = (c.clock * 0.5 + k * 0.37) % 1;
    const at = x - wide / 2 + ((k * 7.3) % wide) + Math.sin(t * 9 + k) * 1.5;
    b.rect(Math.round(at), Math.round(y - 7 - t * 16), 1, 3, t < 0.45 ? BRICK : COPPER, 1 - t);
  }
}

/** Light flying off, in the colour it has. */
function photons(b: Brush, c: Piece, x: number, y: number, slot: number, bright: number): void {
  const n = Math.ceil(bright * 6);
  for (let k = 0; k < n; k++) {
    const t = (c.clock * 0.9 + k / n) % 1;
    const angle = -0.9 + ((k * 2.4) % 1.9);
    const side = k % 2 ? 1 : -1;
    const d = 7 + t * 16;
    const wave = Math.round(Math.sin(t * 24) * 1.2);
    b.rect(
      Math.round(x + side * Math.cos(angle) * d),
      Math.round(y + Math.sin(angle) * d * 0.7) + wave,
      2,
      1,
      slot,
      1 - t * t,
    );
  }
}

/** How thick the ground under a slope is (art pixels, straight down from its top). */
const thickness = (xa: number, ya: number, xb: number, yb: number, thick: number): number =>
  Math.round(Math.min(16, thick * Math.hypot(1, (yb - ya) / Math.max(1, Math.abs(xb - xa) - 6))));

/**
 * A straight piece of ground that goes up or down: solid, with its edge in the light. `skin` says
 * what colour it has at each column (by default the same everywhere).
 */
function ground(
  b: Brush,
  xa: number,
  ya: number,
  xb: number,
  yb: number,
  slot: number,
  thick = 4,
  skin?: (x: number) => number,
): void {
  const f = ramp(xa, ya, xb, yb);
  const [from, to] = xa < xb ? [xa, xb] : [xb, xa];
  const deep = thickness(xa, ya, xb, yb, thick);
  // (It ends at the bottom with the same thickness as on the level.)
  const floor = Math.max(ya, yb) + thick;
  let last = Math.round(f(from + 0.5));
  for (let x = from; x < to; x++) {
    const y = Math.round(f(x + 0.5));
    // (Steep ground has high steps: their edge is in the light as well.)
    const edge = Math.max(1, Math.abs(y - last));
    const top = Math.min(y, last) - 1;
    const low = Math.min(top + edge + deep, floor);
    b.rect(x, top, 1, low - top, skin?.(x) ?? slot);
    b.rect(x, top, 1, Math.min(edge, low - top), BONE);
    b.rect(x, low - 1, 1, 1, VOID, 0.5);
    last = y;
  }
}

/** A wheel with spokes, turned by `angle`. */
function wheel(
  b: Brush,
  x: number,
  y: number,
  r: number,
  angle: number,
  rim: number,
  spoke: number,
  thick: number,
): void {
  b.ring(x, y, r, r, VOID, 0.6);
  for (let k = 0; k < 4; k++) {
    const a = angle + (k * Math.PI) / 2;
    b.line(x, y, x + Math.cos(a) * (r - 1), y + Math.sin(a) * (r - 1), spoke);
  }
  if (thick) b.ring(x, y, r, thick, rim);
  b.rect(x - 1, y - 1, 3, 3, BONE);
}

function slope(b: Brush, c: Piece): void {
  const { s, part, x, y } = c;
  const shape = s.unit.shape;
  const mid = (x[0]! + x[1]!) / 2;
  const f = ramp(x[0]!, y[0]!, x[1]!, y[1]!);
  const deep = Math.round(f(mid));
  const amps = Math.abs(c.amps[0]!);
  const dead = damageOf(part.type, part.props) === 'burnt';
  const along = (t: number): [number, number] => {
    const at = Math.round(x[0]! + (x[1]! - x[0]!) * t);
    return [at, Math.round(f(at))];
  };
  // The ground itself (with a hole in it when the part is broken).
  if (dead) {
    const [ax] = along(0.35);
    const [bx] = along(0.65);
    ground(b, x[0]!, y[0]!, ax, y[0]!, STEEL);
    ground(b, bx, y[1]!, x[1]!, y[1]!, STEEL);
    return;
  }
  const warm = shape === 'bulb' && (c.r.glow ?? 0) > 0.03;
  if (warm)
    glow(b.ctx, b.cam, [mid / AP, deep / AP - 0.4], 1.6 + 2 * c.r.glow!, AMBER, 0.25 + 0.5 * c.r.glow!);
  // Resistors have their colour bands on the slope.
  const bands = shape === 'resistor' ? resistorBands(num(part.props.ohms, 220), num(part.props.tol, 5)) : [];
  const spots = bands.map((band, k): [number, number] => [
    along(k < bands.length - 1 ? 0.2 + (k * 0.5) / (bands.length - 1) : 0.8)[0],
    bandColor(band).c,
  ]);
  const body = { ldr: VIOLET, ntc: PATINA, bulb: STEEL, resistor: FOG }[shape as string] ?? COPPER;
  ground(b, x[0]!, y[0]!, x[1]!, y[1]!, body, 5, (at) => {
    if (shape === 'ldr') return at % 5 === 0 ? BRICK : BONE;
    return spots.find(([from]) => at >= from - 1 && at <= from + 1)?.[1] ?? body;
  });

  switch (shape) {
    case 'ldr':
    case 'ntc': {
      if (shape === 'ldr') {
        // Light falling on it knocks pegs out of the way.
        const lit = Math.min(1, Math.log10(1 + num(part.props.lux, 300)) / 4.5);
        for (const dx of [-6, 0, 6])
          for (let k = 0; k < 3; k++)
            b.rect(
              mid + dx - k * 2 + 6,
              deep - 20 + k * 2 + (((c.clock * 6 + dx) % 3) | 0),
              2,
              1,
              AMBER,
              0.2 + 0.8 * lit,
            );
      } else {
        const hot = Math.min(1, Math.max(0, num(part.props.celsius, 25) / 100));
        b.rect(mid - 1, deep - 19, 3, 11, BONE);
        b.rect(mid, deep - 18, 1, 9, INK);
        b.rect(mid, deep - 9 - Math.round(hot * 8), 1, Math.round(hot * 8) + 1, BRICK);
        b.rect(mid - 2, deep - 10, 5, 4, BRICK);
      }
      break;
    }
    case 'bulb': {
      // The filament: a wire so thin that charges make it glow while they squeeze through.
      const g = c.r.glow ?? 0;
      const hue = g > 0.5 ? BONE : g > 0.03 ? AMBER : STEEL;
      const from = Math.min(x[0]!, x[1]!) + 6;
      for (let k = from; k < Math.max(x[0]!, x[1]!) - 6; k++)
        b.rect(k, Math.round(f(k)) - 5 - ((k - from) % 4 < 2 ? 0 : 2), 1, 3, hue);
      break;
    }
    case 'inductor': {
      // A heavy wheel: hard to get going, and hard to stop. Its field is what it stores.
      const strength = Math.min(1, amps / 0.1);
      for (const [r, a] of [
        [14, 0.35],
        [18, 0.2],
      ] as const)
        b.ring(mid, deep - 13, r, 1, SKY, a * Math.sqrt(strength));
      const turn = c.phase(0) * (Math.PI / 2) * Math.sign(x[1]! - x[0]!);
      wheel(b, mid, deep - 13, 9, turn, COPPER, STEEL, 3);
      break;
    }
    case 'motor':
      wheel(b, mid, deep - 12, 9, (c.r.angle ?? 0) * Math.sign(x[1]! - x[0]!), FOG, BONE, 1);
      break;
    case 'coil': {
      // Windings round an iron core, which is a magnet for as long as current goes round it.
      const on = !!c.r.energized;
      b.rect(mid - 13, deep - 13, 26, 4, on ? LIME : STEEL);
      for (let k = -10; k <= 8; k += 3) b.rect(mid + k, deep - 15, 2, 8, COPPER);
      if (on) for (const r of [17, 21]) b.ring(mid, deep - 11, r, 1, LIME, 0.25);
      break;
    }
    case 'buzzer':
    case 'speaker': {
      b.rect(mid - 5, deep - 14, 4, 8, FOG);
      for (let k = 0; k < 5; k++) b.rect(mid - 1 + k, deep - 14 - k, 1, 8 + 2 * k, k === 4 ? BONE : STEEL);
      const loud = shape === 'buzzer' ? (amps >= 0.003 ? 1 : 0) : (c.r.loud ?? 0);
      if (loud > 0)
        ripples(b.ctx, b.cam, [mid / AP + 1.6, deep / AP - 1.3], c.clock, Math.min(1, 0.25 + loud));
      break;
    }
  }
  const spec = Math.max(0.1, num(part.props.watts, 0.25));
  if (shape !== 'motor' && shape !== 'inductor') haze(b, c, mid, deep, 22, Math.sqrt(c.watts / spec) - 0.12);
}

function track(b: Brush, c: Piece): void {
  const { part, x, y } = c;
  const contact = Math.round(x[0]! + (x[1]! - x[0]!) * wiperAt(part));
  ground(b, x[0]!, y[0]!, contact, y[2]!, BROWN, 5);
  ground(b, contact, y[2]!, x[1]!, y[1]!, BROWN, 5);
  // The wiper: whatever height the track has there, its stretch has as well.
  const [from, to] = contact < x[2]! ? [contact, x[2]!] : [x[2]!, contact];
  b.rect(from, y[2]! - 1, to - from + 1, 2, c.hue[2]!);
  b.rect(contact - 3, y[2]! - 12, 7, 5, BROWN);
  b.rect(contact - 2, y[2]! - 11, 5, 1, COPPER);
  b.rect(contact, y[2]! - 7, 1, 5, BONE);
  b.rect(contact - 1, y[2]! - 4, 3, 1, BONE);
}

/** A post at the end of a bridge. */
function post(b: Brush, x: number, y: number): void {
  b.rect(x - 2, y - 2, 4, 4, BONE);
  b.rect(x - 1, y - 1, 2, 2, INK);
}

function bridge(b: Brush, c: Piece): void {
  const { s, part, x, y } = c;
  const closed = isClosed(part, c.r);
  const [l, r] = x[0]! < x[1]! ? [0, 1] : [1, 0];
  const [xl, xr, yl, yr] = [x[l]!, x[r]!, y[l]!, y[r]!];
  const mid = Math.round((xl + xr) / 2);
  if (s.unit.shape === 'fuse') {
    // A wire thin enough to melt, in a tube of glass.
    const top = Math.min(yl, yr) - 5;
    const low = Math.max(yl, yr) + 4;
    b.rect(xl + 4, top, xr - xl - 8, low - top, SKY, 0.15);
    b.rect(xl + 4, top, xr - xl - 8, 1, FOG);
    b.rect(xl + 4, low, xr - xl - 8, 1, FOG);
    if (closed) b.line(xl, yl - 1, xr, yr - 1, COPPER, 2);
    else {
      b.line(xl, yl - 1, mid - 5, yl + 1, STEEL, 2);
      b.line(mid + 5, yr + 1, xr, yr - 1, STEEL, 2);
      b.rect(mid - 5, yl + 1, 2, 2, VOID);
      b.rect(mid + 4, yr + 1, 2, 2, VOID);
    }
    return;
  }
  if (closed) b.line(xl, yl - 1, xr, yr - 1, COPPER, 2);
  if (part.type === 'button') {
    const lid = closed ? Math.min(yl, yr) - 3 : Math.min(yl, yr) - 9;
    b.rect(xl, lid, xr - xl, 2, COPPER);
    b.rect(mid - 1, lid - 4, 2, 4, FOG);
    b.rect(mid - 4, lid - 7, 8, 3, BRICK);
  } else if (!closed) {
    // A drawbridge that is up.
    b.line(xl + 1, yl - 1, xl + 13, yl - 17, COPPER, 2);
  }
  if (part.type === 'reed' && part.props.magnet === true) {
    b.rect(mid - 7, Math.min(yl, yr) - 14, 7, 5, BRICK);
    b.rect(mid, Math.min(yl, yr) - 14, 7, 5, SKY);
  }
  post(b, xl, yl);
  post(b, xr, yr);
}

function points(b: Brush, c: Piece): void {
  const { part, x, y } = c;
  const to = closedEnd(part, c.r);
  b.line(x[2]!, y[2]! - 1, x[to]!, y[to]! - 1, COPPER, 2);
  for (const k of [0, 1, 2]) post(b, x[k]!, y[k]!);
}

/** The walls of a drop. */
function shaft(b: Brush, x: number, top: number, low: number, half: number, wall: number): void {
  b.rect(x - half, top, 2 * half, low - top, VOID, 0.7);
  b.rect(x - half - 1, top, 1, low - top, wall);
  b.rect(x + half, top, 1, low - top, wall);
}

/** Which way is allowed: a small arrowhead. */
function arrow(b: Brush, x: number, y: number, down: boolean, slot: number): void {
  for (let k = 0; k < 3; k++) b.rect(x - 3 + k, down ? y + k : y - k, 6 - 2 * k, 1, slot);
}

/** One way only: a lid that opens when something pushes from the right side. */
function lid(b: Brush, x: number, y: number, half: number, open: boolean): void {
  if (open) {
    b.rect(x - half, y + 1, 1, 4, BONE);
    b.rect(x + half - 1, y + 1, 1, 4, BONE);
  } else b.rect(x - half - 1, y - 1, 2 * half + 2, 2, BONE);
}

function drop(b: Brush, c: Piece): void {
  const { s, part, p, y } = c;
  const x = px(s.cx);
  const top = Math.min(y[0]!, y[1]!);
  const low = Math.max(y[0]!, y[1]!);
  const amps = c.amps[0]!;
  const open = Math.abs(amps) > 2e-6;
  const led =
    s.unit.shape === 'led'
      ? s.unit.sub
        ? arrayLeds(p.type, null).find((l) => l.leg === s.unit.sub)!.led
        : (LEDS[String(part.props.color)] ?? LEDS.red!)
      : null;
  const bright = led ? ledBrightness(amps) : 0;
  if (led && bright > 0.03)
    glow(b.ctx, b.cam, [s.cx, (top + low) / 2 / AP], 1.6 + 1.6 * bright, led.slot, 0.2 + 0.4 * bright);
  shaft(b, x, top, low, 4, led ? led.slot : STEEL);
  if (led) b.rect(x - 4, top, 8, low - top, led.slot, 0.12 + 0.5 * bright);
  // (It points from the anode to the cathode, so a diode the wrong way round points up.)
  if (low - top >= 12)
    arrow(b, x, Math.round((top + low) / 2) + (y[0]! <= y[1]! ? -1 : 1), y[0]! <= y[1]!, open ? BONE : STEEL);
  lid(b, x, top, 4, open);
  if (s.unit.shape === 'zener') {
    // The lid that gives way at its voltage has a spring.
    b.rect(x + 6, top - 3, 2, 1, AMBER);
    b.rect(x + 7, top - 1, 2, 1, AMBER);
    b.rect(x + 6, top + 1, 2, 1, AMBER);
  }
  if (s.unit.shape === 'phototransistor') {
    const lit = Math.min(1, Math.log10(1 + num(part.props.lux, 300)) / 4.5);
    for (const dy of [0, 5])
      for (let k = 0; k < 3; k++) b.rect(x - 14 + k * 2, top + dy + k, 2, 1, AMBER, 0.2 + 0.8 * lit);
  }
  if (led && bright > 0.03) photons(b, c, x, Math.round((top + low) / 2), led.slot, bright);
  else if (!led) haze(b, c, x, low, 8, Math.sqrt(c.watts) - 0.15);
}

/** Half the width of the plates: more farads, bigger plates. */
const plateSize = (farads: number): number =>
  Math.round(Math.min(11, Math.max(5, 5 + (Math.log10(Math.max(farads, 1e-12)) + 11) * 0.75)));

function plates(b: Brush, c: Piece): void {
  const { s, part, y } = c;
  const x = px(s.cx);
  const size = plateSize(num(part.props.farads, 1e-7));
  const higher = c.volts[0]! >= c.volts[1]! ? 0 : 1;
  const push = Math.abs(c.volts[0]! - c.volts[1]!) / c.span;
  const n = c.on ? Math.round(Math.min(1, push * 1.15) * (size / 2)) : 0;
  const top = y[0]! < y[1]! ? 0 : 1;
  const low = 1 - top;
  // The field between the plates: that is where the energy is.
  for (let k = -size + 2; k < size; k += 4)
    for (let at = y[top]! + 4; at < y[low]! - 3; at += 4) b.rect(x + k, at, 1, 2, VIOLET, 0.15 + 0.7 * push);
  for (const pin of [top, low]) {
    b.rect(x - size, y[pin]! - 1, 2 * size, 3, part.type === 'electrolytic' && pin === 1 ? FOG : BONE);
    // Charges that arrived gather here; just as many have left the other side.
    const inner = pin === top ? y[pin]! + 3 : y[pin]! - 5;
    const plus = pin === higher;
    for (let k = 0; k < n; k++) {
      const at = x + Math.round((k - (n - 1) / 2) * 4);
      b.rect(at - 1, inner + 1, 3, 1, plus ? BRICK : SKY);
      if (plus) b.rect(at, inner, 1, 3, BRICK);
    }
  }
  if (part.type === 'electrolytic') {
    // The leg that has to be the higher one.
    b.rect(x - size - 5, y[0]! - 4, 3, 1, BRICK);
    b.rect(x - size - 4, y[0]! - 5, 1, 3, BRICK);
  }
}

/** How far a transistor lets its gate open, from 0 to 1. */
export function opening(c: Piece): number {
  const amps = Math.abs(isPnp(c.s) ? c.amps[1]! : c.amps[0]!);
  if (amps < 2e-6) return 0;
  if (Math.abs(c.volts[0]! - c.volts[1]!) < 0.3) return 1;
  return Math.min(0.9, Math.max(0.2, 0.3 + 0.2 * Math.log10(amps / 1e-4)));
}

function valve(b: Brush, c: Piece): void {
  const { s, x, y } = c;
  const cx = px(s.cx);
  const top = Math.min(y[0]!, y[1]!);
  const low = Math.max(y[0]!, y[1]!);
  const gate = Math.round(low - top > 10 ? (top + low) / 2 : top);
  const side = Math.sign(x[2]! - cx);
  const o = opening(c);
  shaft(b, cx, top, low, 5, STEEL);
  // The rod from its base or its gate.
  const bend = cx + side * 10;
  const hue = c.hue[2]!;
  b.line(x[2]!, y[2]! - 1, isMos(s) ? bend : cx + side * 5, y[2]! - 1, hue, 2);
  b.line(bend, y[2]! - 1, bend, gate, hue, 1);
  if (isMos(s)) {
    // Nothing gets in here: the gate only feels how high it is.
    b.rect(bend - 1, gate - 5, 2, 11, hue);
    b.rect(cx + side * 7, gate - 5, 1, 11, PATINA, 0.8);
  } else b.line(bend, gate, cx + side * 6, gate, hue, 1);
  // Two doors that slide apart.
  const door = Math.round(5 * (1 - o));
  b.rect(cx - 5, gate - 1, door, 3, AMBER);
  b.rect(cx + 5 - door, gate - 1, door, 3, AMBER);
  haze(b, c, cx, low, 10, Math.sqrt(c.watts) - 0.15);
}

function rectifier(b: Brush, c: Piece): void {
  const { s, x, y } = c;
  const cx = px(s.cx);
  for (const pin of [2, 3]) {
    const dir = Math.sign(x[pin]! - cx);
    const near = cx + dir * NEAR;
    const far = cx + dir * FAR;
    const bar = (from: number, to: number, level: number, hue: number): void =>
      b.rect(Math.min(from, to), level - 1, Math.abs(to - from), 2, hue);
    bar(x[pin]!, near, y[pin]!, c.hue[pin]!);
    bar(cx, near, y[0]!, c.hue[0]!);
    bar(cx, far, y[1]!, c.hue[1]!);
    for (const [at, from, to, open] of [
      [near, pin, 0, c.amps[pin]! > 2e-6],
      [far, 1, pin, c.amps[pin]! < -2e-6],
    ] as const) {
      const top = Math.min(y[from]!, y[to]!);
      const low = Math.max(y[from]!, y[to]!);
      shaft(b, at, top, low, 2, STEEL);
      if (low - top >= 9) {
        const down = y[from]! <= y[to]!;
        const mid = Math.round((top + low) / 2);
        for (let k = 0; k < 2; k++)
          b.rect(at - 2 + k, down ? mid + k : mid - k, 4 - 2 * k, 1, open ? BONE : STEEL);
      }
      lid(b, at, top, 2, open);
    }
  }
}

function lift(b: Brush, c: Piece): void {
  const { s, part, y } = c;
  const x = px(s.cx);
  // (High enough for wherever it gets to.)
  const reach = [...y, ...c.swing.flatMap((r) => r ?? [])];
  const top = Math.min(...reach) - 6;
  const low = Math.max(...reach) + 4;
  const h = low - top;
  const case_ = { battery: INK, supply: SLATE, solar: SLATE, generator: SLATE }[part.type] ?? SLATE;
  b.rect(x - 11, top, 22, h, VOID);
  b.rect(x - 10, top + 1, 20, h - 2, case_);
  if (part.type === 'battery') {
    // A copper top, at the end that is +.
    const plus = y[0]! < y[1]! || !c.on;
    b.rect(x - 10, plus ? top + 1 : low - 5, 20, 4, COPPER);
    if (c.r.soc !== undefined) {
      // How much is left in it.
      const full = Math.max(0, Math.min(1, c.r.soc));
      b.rect(x + 7, top + 7, 2, h - 14, VOID);
      const left = Math.round((h - 14) * full);
      b.rect(x + 7, low - 7 - left, 2, left, full > 0.25 ? LIME : BRICK);
    }
  }
  if (part.type === 'solar')
    for (let at = top + 4; at < low - 3; at += 6) b.rect(x - 9, at, 18, 4, SKY, 0.55);
  if (part.type === 'supply' && c.r.limiting) b.rect(x + 6, top + 2, 3, 3, BRICK);
  if (part.type === 'generator') {
    // The wave it makes, going by.
    for (let k = 0; k < 18; k++)
      b.rect(x - 9 + k, low - 6 - Math.round(3 * Math.sin((k / 18) * 6.28 + c.clock * 2)), 1, 1, LIME);
  }
  // The shaft, with a bucket under every charge.
  b.rect(x - 5, top + 5, 10, h - 8, VOID);
  if (!c.on) return;
  for (const [bx, by] of beads(waysOf(c)[0]!.pts, c.phase(0))) {
    b.rect(px(bx) - 4, px(by) + 2, 8, 1, STEEL);
    b.rect(px(bx) - 4, px(by) + 1, 1, 1, STEEL);
    b.rect(px(bx) + 3, px(by) + 1, 1, 1, STEEL);
  }
}

/** Plus and minus next to a lift. */
function poles(b: Brush, c: Piece): void {
  const x = px(c.s.cx) - 17;
  for (const pin of [0, 1]) {
    const at = c.y[pin]! - (c.y[pin]! <= c.y[1 - pin]! ? 6 : -4);
    b.rect(x, at, 5, 1, pin ? SKY : BRICK);
    if (!pin) b.rect(x + 2, at - 2, 1, 5, BRICK);
  }
}

function gauge(b: Brush, c: Piece): void {
  const { s, part, x, y } = c;
  const cx = px(s.cx);
  const dial = String(part.props.dial ?? 'off');
  const top = Math.min(y[0]!, y[1]!);
  const low = Math.max(y[0]!, y[1]!);
  if (/^m?a$/.test(dial)) {
    // Set to amps it is a bridge with a turnstile that counts whoever passes.
    if (damageOf(part.type, part.props) && dial === 'ma') {
      post(b, x[0]!, y[0]!);
      post(b, x[1]!, y[1]!);
    } else {
      b.line(x[0]!, y[0]! - 1, x[1]!, y[1]! - 1, COPPER, 2);
      const turn = c.phase(0) * (Math.PI / 2) * Math.sign(x[1]! - x[0]!);
      wheel(b, cx, Math.round((top + low) / 2) - 8, 5, turn, LIME, LIME, 0);
    }
  } else {
    // Set to anything else it measures how far it is from one side to the other.
    for (const [pin, hue] of [
      [0, BRICK],
      [1, FOG],
    ] as const)
      for (let k = Math.min(x[pin]!, cx); k < Math.max(x[pin]!, cx); k += 3)
        b.rect(k, y[pin]! - 1, 2, 1, hue);
    if (dial !== 'off' && low - top > 4) {
      b.rect(cx, top, 1, low - top, LIME);
      for (let at = top + 4; at < low - 2; at += 4) b.rect(cx + 1, at, at % 8 ? 2 : 4, 1, LIME, 0.7);
      for (let k = 0; k < 3; k++) {
        b.rect(cx - k, top + k, 2 * k + 1, 1, LIME);
        b.rect(cx - k, low - 1 - k, 2 * k + 1, 1, LIME);
      }
    }
  }
  if (!c.on || dial === 'off') return;
  const { text, unit } = meterDisplay(dial, c.r);
  const said = `${text} ${unit}`.trim().replace(/m(?=[AVΩ])/, 'ₘ');
  const w = Math.max(20, said.length * 4 + 3);
  const at = Math.round((top + low) / 2) - (/^m?a$/.test(dial) ? 24 : 4);
  b.rect(cx - w / 2 - 1, at - 1, w + 2, 11, BONE);
  b.rect(cx - w / 2, at, w, 9, VOID);
  b.text(said, cx + 1, at + 2, LIME, 'center');
}

/** Keep things in a row at least `least` apart, near where they want to be. */
export function spread(want: readonly number[], least: number, from: number, to: number): number[] {
  const turn = want.map((_, k) => k).sort((p, q) => want[p]! - want[q]! || p - q);
  const out = [...want];
  let last = from - least;
  for (const k of turn) last = out[k] = Math.max(want[k]!, last + least);
  last = to + least;
  for (const k of [...turn].reverse()) last = out[k] = Math.min(out[k]!, last - least);
  return out;
}

/** The box of a chip: from the lowest of its pins to the highest, and big enough for their names. */
export function boxOf(s: Stand, y: readonly number[]): [top: number, low: number] {
  const used = s.pins.flatMap((p, k) => (p.joined ? [y[k]!] : []));
  const rows = { left: 0, right: 0, up: 0, down: 0 };
  s.pins.forEach((p, k) => {
    if (p.out) rows[p.out < 0 ? 'left' : 'right']++;
    else rows[s.unit.pins[k]!.side === 'up' ? 'up' : 'down']++;
  });
  const need = Math.max(rows.left, rows.right) * 7 + 10 + (rows.up ? 7 : 0) + (rows.down ? 7 : 0);
  let top = Math.min(...used, 1e6);
  let low = Math.max(...used, -1e6);
  if (top > low) top = low = y[0] ?? 0;
  const more = Math.max(0, need - (low - top));
  // It grows downwards from its highest pin, unless there is only room above.
  top -= Math.round(more / 2);
  low = Math.max(low + Math.round(more / 2), top + need);
  return [top, low];
}

function box(b: Brush, c: Piece): void {
  const { s, y, x, part } = c;
  const [top, low] = boxOf(s, y);
  const [x0, x1] = [px(s.body[0]), px(s.body[1])];
  const cx = px(s.cx);
  const frame = damageOf(part.type, part.props) ? STEEL : BONE;
  b.rect(x0, top, x1 - x0, low - top, frame);
  b.rect(x0 + 1, top + 1, x1 - x0 - 2, low - top - 2, VOID);
  const flat = s.unit.pins.map((p, k) => (s.pins[k]!.out ? null : p.side));
  if (part.type === 'timer' && c.on) {
    // It compares THR and TRG with these two heights.
    const ctl = s.unit.pins.findIndex((p) => p.name === 'CTL');
    const gnd = s.unit.pins.findIndex((p) => p.name === 'GND');
    const mark = (at: number): void => {
      for (let k = x0 + 2; k < x1 - 2; k += 4) b.rect(k, Math.round(at), 2, 1, PATINA);
    };
    if (y[ctl]! !== undefined && y[gnd] !== undefined) {
      mark(y[ctl]!);
      mark((y[ctl]! + y[gnd]!) / 2);
    }
  }
  // What it is, in the middle.
  const name = { timer: '555', regulator: '', tmp36: '', opamp: '', scope: '', display: '' }[part.type] ?? '';
  if (name) b.text(name, cx, Math.round((top + low) / 2) - 5, STEEL, 'center', 2);
  if (part.type === 'opamp') {
    const mid = Math.round((top + low) / 2);
    for (let k = 0; k < 9; k++) b.rect(cx - 6 + k, mid - 8 + k, 1, 17 - 2 * k, SLATE);
  }
  for (const side of ['left', 'right'] as const) {
    const mine = s.pins.flatMap((p, k) => ((side === 'left' ? p.out < 0 : p.out > 0) ? [k] : []));
    const rows = spread(
      mine.map((k) => (s.pins[k]!.joined ? y[k]! : (top + low) / 2)),
      7,
      top + 5 + (flat.includes('up') ? 6 : 0),
      low - 5 - (flat.includes('down') ? 6 : 0),
    );
    mine.forEach((k, n) => {
      const at = Math.round(rows[n]!);
      const edge = side === 'left' ? x0 : x1;
      const pin = s.unit.pins[k]!;
      if (s.pins[k]!.joined) {
        const from = Math.min(edge, x[k]!);
        b.rect(from, at - 1, Math.abs(edge - x[k]!) + 1, 2, c.hue[k]!);
        b.rect(x[k]! - 1, Math.min(at, y[k]!) - 1, 2, Math.abs(at - y[k]!) + 2, c.hue[k]!);
      }
      const lit = part.type === 'timer' && pin.name === 'OUT' && !!c.r.high;
      b.text(
        pin.name === '-' ? '−' : pin.name,
        side === 'left' ? edge + 3 : edge - 2,
        at - 2,
        lit ? LIME : s.pins[k]!.joined ? FOG : STEEL,
        side === 'left' ? 'left' : 'right',
      );
    });
  }
  flat.forEach((side, k) => {
    if (!side || !s.pins[k]!.joined) return;
    const up = side === 'up';
    const edge = up ? top : low;
    b.rect(cx - 1, Math.min(edge, y[k]!), 2, Math.abs(edge - y[k]!), c.hue[k]!);
    b.text(s.unit.pins[k]!.name, cx, up ? top + 3 : low - 8, FOG, 'center');
  });
  if (part.type === 'display') {
    // The digit as it looks at this moment.
    const led = LEDS[String(part.props.color)] ?? LEDS.red!;
    const mid = Math.round((top + low) / 2) - 9;
    for (const [k, [dx, dy, w, h]] of BARS.entries()) {
      const bright = ledBrightness(c.amps[k]!);
      b.rect(cx + 4 + dx, mid + dy, w, h, bright > 0.03 ? led.slot : INK);
    }
  }
}

/** The bars of a digit: A to G and the point. */
const BARS: [number, number, number, number][] = [
  [2, 0, 6, 2],
  [8, 2, 2, 6],
  [8, 10, 2, 6],
  [2, 16, 6, 2],
  [0, 10, 2, 6],
  [0, 2, 2, 6],
  [2, 8, 6, 2],
  [11, 16, 2, 2],
];

function stake(b: Brush, c: Piece): void {
  const { s, y } = c;
  const cx = px(s.cx);
  if (s.unit.shape === 'ground') {
    // Tied to 0 V.
    b.rect(cx, y[0]!, 1, 5, BONE);
    for (let k = 0; k < 3; k++) b.rect(cx - 6 + 2 * k, y[0]! + 5 + 3 * k, 13 - 4 * k, 1, BONE);
    return;
  }
  b.rect(cx - 12, y[0]! - 16, 1, 16, BONE);
}

const DRAW: Record<Stand['kind'], (b: Brush, c: Piece) => void> = {
  lift,
  slope,
  track,
  bridge,
  points,
  drop,
  plates,
  valve,
  rectifier,
  gauge,
  box,
  post: stake,
};

export function drawPiece(b: Brush, c: Piece): void {
  DRAW[c.s.kind](b, c);
  if (c.s.kind === 'lift') poles(b, c);
  const hot = overheat(c.part, c.r.celsius);
  const [top, low] = [Math.min(...c.y), Math.max(...c.y)];
  if (hot > 0) glow(b.ctx, b.cam, [c.s.cx, (top + low) / 2 / AP], 1.8 + hot, BRICK, 0.25 + 0.45 * hot);
}
