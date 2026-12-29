/**
 * Looking inside a part: what all the close-ups have in common. Each of them is a small picture
 * that is drawn anew for every frame from the numbers the part has at that moment, so nothing in
 * it moves unless something in the circuit does.
 *
 * What moves is what really moves in there. In metal that is electrons, and they go the other way
 * than current is counted. Semiconductors have holes as well, and in a battery it is ions.
 */
import { textWidth } from '../../assets/font3x5';
import type { Damage, PartInstance } from '../../engine';
import type { Readouts } from '../../engine/devices/device';
import { SLOT } from '../../styles/palette';
import type { Camera } from '../bench/camera';
import { ampsText, dotSpeed, glow, NO_AMPS, ripples } from '../bench/live';
import { AP } from '../bench/painter';
import { Brush } from '../charges/brush';
import { small } from '../schematic/draw';
import type { Strip } from './board';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, COPPER, BRICK, SKY } = SLOT;

/** The size of every picture (art pixels). */
export const W = 160;
export const H = 88;

/** Everything there is to know about a part at this moment. */
export interface Inside {
  part: PartInstance;
  /** Whether there is power. */
  on: boolean;
  damage: Damage | '';
  /** Volts at a leg, and amps that go into the part there. */
  v: (leg: string) => number;
  i: (leg: string) => number;
  /** The colour a leg has because of its voltage, and the colour of any other voltage. */
  hue: (leg: string) => number;
  tint: (volts: number) => number;
  /** The voltage at a leg in words: "4.98 V", or "±5 V" when it goes up and down too quickly to follow. */
  text: (leg: string) => string;
  /** Between what it goes up and down in that case. */
  swing: (leg: string) => [lo: number, hi: number] | null;
  /** Whether any of them does. */
  busy: boolean;
  /** Whether anything else is connected to a leg. */
  wired: (leg: string) => boolean;
  r: Readouts;
  /** Heat it gives off (W), and how hot it is (°C). */
  watts: number;
  celsius: number;
  /** The highest voltage in the circuit (V). */
  vmax: number;
  /** The strips of metal in a breadboard (nothing else has any). */
  strips: readonly Strip[];
}

/** What is to be explained next to a picture. */
export type Sign =
  'electron' | 'hole' | 'plus' | 'minus' | 'photon' | 'atom' | 'field' | 'insulator' | 'current';

/** What there is to see inside a kind of part, and what to say about it. */
export interface CloseUp {
  /** What it is, on the inside. */
  title: string | ((s: Inside) => string);
  /** How it is made and why that works. */
  about: string | ((s: Inside) => string);
  /** What is going on in there right now. */
  now: (s: Inside) => string;
  /** The sum behind it, with the numbers of this moment. */
  sum?: (s: Inside) => string;
  signs: readonly Sign[];
  draw: (p: Pen, s: Inside) => void;
}

/** What to say about most parts without power. */
export const OFF = 'The power is off, so nothing moves.';

/** Too little current to talk about. */
export const still = (amps: number): boolean => Math.abs(amps) < 2e-6;

// ------------------------------------------------------------------ chance and motion

/** A number from 0 to 1 that looks like chance but is always the same for the same place. */
export function noise(a: number, b = 0): number {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** What is left after the whole number, also below 0. */
export const part1 = (x: number): number => x - Math.floor(x);

/** A voltage that is all over the place for this many frames in a row does so all the time. */
const HABIT = 8;

/** Remembers from frame to frame how far everything has come. */
export class Motion {
  /** Seconds it has been going. */
  clock = 0;
  private dt = 0;
  private readonly places = new Map<string, number>();
  private readonly rush = new Map<string, { frame: object; count: number }>();

  /** Whether something that is so in this frame is more than a jump: it has been for a while. */
  habit(key: string, frame: object, now: boolean): boolean {
    let r = this.rush.get(key);
    if (!r) this.rush.set(key, (r = { frame, count: now ? 1 : 0 }));
    else if (r.frame !== frame) {
      r.frame = frame;
      r.count = now ? r.count + 1 : 0;
    }
    return r.count >= HABIT;
  }

  /** A frame later. */
  tick(seconds: number): void {
    this.dt = seconds;
    this.clock += seconds;
  }

  /** How far something has come that moves this fast right now. (Ask once per frame.) */
  move(key: string, speed: number): number {
    const at = (this.places.get(key) ?? 0) + speed * this.dt;
    this.places.set(key, at);
    return at;
  }

  /** Something that goes to where it should be, in about `seconds`. */
  ease(key: string, goal: number, seconds = 0.08): number {
    const now = this.places.get(key);
    // (With time standing still it is there at once.)
    const at = now === undefined || !this.dt ? goal : goal + (now - goal) * Math.exp(-this.dt / seconds);
    this.places.set(key, at);
    return at;
  }

  clear(): void {
    this.places.clear();
    this.rush.clear();
    this.clock = 0;
    this.dt = 0;
  }
}

export type Pt = readonly [number, number];

/** A path from its places, one after the other: x, y, x, y, and so on. */
export const way = (...at: number[]): Pt[] =>
  Array.from({ length: at.length >> 1 }, (_, k): Pt => [at[2 * k]!, at[2 * k + 1]!]);

/** Points every `gap` along a path, starting `from` along it. */
export function every(
  pts: readonly Pt[],
  gap: number,
  from: number,
): [x: number, y: number, along: number][] {
  const out: [number, number, number][] = [];
  let left = part1(from / gap) * gap;
  let done = 0;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]!;
    const [bx, by] = pts[k]!;
    const len = Math.hypot(bx - ax, by - ay);
    for (; left < len; left += gap)
      out.push([ax + ((bx - ax) * left) / len, ay + ((by - ay) * left) / len, done + left]);
    left -= len;
    done += len;
  }
  return out;
}

// ------------------------------------------------------------------ the pen

/** Art pixels a second for charges at this many amps: the same pace as on the bench. */
export const pace = (amps: number): number => dotSpeed(amps) * AP * 0.7;

type Align = 'left' | 'center' | 'right';
export type Way = 'left' | 'right' | 'up' | 'down';

/** An arrow to the right, and one down: x, y and width of its rows of pixels. */
const HEADS: Record<'right' | 'down', readonly (readonly [number, number, number])[]> = {
  right: [
    [4, 0, 1],
    [4, 1, 2],
    [0, 2, 7],
    [4, 3, 2],
    [4, 4, 1],
  ],
  down: [
    [2, 0, 1],
    [2, 1, 1],
    [0, 2, 5],
    [1, 3, 3],
    [2, 4, 1],
  ],
};

export class Pen extends Brush {
  constructor(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    readonly s: Inside,
    readonly m: Motion,
  ) {
    super(ctx, cam);
  }

  /** Draw something this many art pixels lower than it says. */
  lower(by: number, draw: () => void): void {
    this.ctx.save();
    this.ctx.translate(0, Math.round(by * this.k));
    draw();
    this.ctx.restore();
  }

  /** A straight bar of something, `wide` art pixels wide, whichever way it points. */
  beam(x0: number, y0: number, x1: number, y1: number, wide: number, slot: number, alpha = 1): void {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const [ux, uy] = [(x1 - x0) / len, (y1 - y0) / len];
    const half = wide / 2;
    const [left, right] = [Math.min(x0, x1) - half, Math.max(x0, x1) + half];
    for (let y = Math.floor(Math.min(y0, y1) - half); y <= Math.max(y0, y1) + half; y++) {
      let [from, to] = [Infinity, -Infinity];
      for (let x = Math.floor(left); x <= right; x++) {
        const [dx, dy] = [x - x0, y - y0];
        const along = dx * ux + dy * uy;
        if (along < -0.5 || along > len + 0.5 || Math.abs(dx * uy - dy * ux) > half) continue;
        from = Math.min(from, x);
        to = Math.max(to, x);
      }
      if (to >= from) this.rect(from, y, to - from + 1, 1, slot, alpha);
    }
  }

  /** A small ball with a dark edge: solid, or hollow for something that is missing. */
  ball(x: number, y: number, slot: number, hollow = false): void {
    const [px, py] = [Math.round(x), Math.round(y)];
    this.rect(px - 2, py - 1, 5, 3, VOID);
    this.rect(px - 1, py - 2, 3, 5, VOID);
    this.rect(px - 1, py - 1, 3, 3, slot);
    if (hollow) this.rect(px, py, 1, 1, VOID);
    else this.rect(px - 1, py - 1, 1, 1, BONE);
  }

  electron(x: number, y: number): void {
    this.ball(x, y, SKY);
  }

  hole(x: number, y: number): void {
    this.ball(x, y, BRICK, true);
  }

  /** A + or a −: charge that stays where it is. */
  sign(x: number, y: number, plus: boolean, alpha = 1): void {
    const [px, py] = [Math.round(x), Math.round(y)];
    this.rect(px - 1, py, 3, 1, plus ? BRICK : SKY, alpha);
    if (plus) this.rect(px, py - 1, 1, 3, BRICK, alpha);
  }

  /** An ion: an atom that has too many electrons, or too few. */
  ion(x: number, y: number, plus: boolean): void {
    const [px, py] = [Math.round(x), Math.round(y)];
    this.rect(px - 3, py - 2, 7, 5, VOID);
    this.rect(px - 2, py - 3, 5, 7, VOID);
    this.rect(px - 2, py - 1, 5, 3, plus ? BRICK : SKY);
    this.rect(px - 1, py - 2, 3, 5, plus ? BRICK : SKY);
    this.rect(px - 1, py, 3, 1, BONE);
    if (plus) this.rect(px, py - 1, 1, 3, BONE);
  }

  /** A bit of light on its way in some direction: a short wave, white at its head. */
  photon(x: number, y: number, dx: number, dy: number, slot: number, alpha = 1): void {
    const len = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / len, dy / len];
    let last: Pt | null = null;
    for (let k = 0; k <= 12; k += 1.5) {
      const side = Math.sin(k * 1.05 - this.m.clock * 14) * 1.8;
      const at: Pt = [Math.round(x - ux * k - uy * side), Math.round(y - uy * k + ux * side)];
      if (last) this.line(...last, ...at, k < 3 ? BONE : slot, 1, alpha * (1 - Math.max(0, k - 8) / 7));
      last = at;
    }
  }

  /** A soft light. */
  shine(x: number, y: number, r: number, slot: number, strength: number): void {
    if (strength > 0.01) glow(this.ctx, this.cam, [x / AP, y / AP], r / AP, slot, strength);
  }

  /** Sound on its way to the right. */
  sound(x: number, y: number, loud: number): void {
    if (loud > 0) ripples(this.ctx, this.cam, [x / AP, y / AP], this.m.clock, Math.min(1, 0.3 + loud));
  }

  /** Warm air rising from somewhere. */
  haze(x: number, y: number, wide: number, strength: number): void {
    const n = Math.round(clamp(strength) * 12);
    for (let k = 0; k < n; k++) {
      const t = part1(this.m.clock * 0.6 + noise(k, 7));
      const at = x - wide / 2 + noise(k, 3) * wide + Math.sin(t * 9 + k) * 1.5;
      this.rect(Math.round(at), Math.round(y - t * 12), 1, 3, t < 0.45 ? BRICK : COPPER, 1 - t);
    }
  }

  /** A piece of wire: a tube in the colour of its voltage, `wide` art pixels on the inside. */
  wire(pts: readonly Pt[], hue: number, wide = 5): void {
    const half = (wide - 1) / 2;
    const boxes = pts.slice(1).map((b, k) => {
      const a = pts[k]!;
      const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
      const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      const flat = a[1] === b[1];
      // (Bends are square: a stretch goes on to the far side of the next one.)
      const [first, last] = [k === 0, k === pts.length - 2];
      const lead = (at: Pt, other: Pt, end: boolean): number =>
        end ? 0 : Math.sign(flat ? at[0] - other[0] : at[1] - other[1]) * half;
      const [ea, eb] = [lead(a, b, first), lead(b, a, last)];
      const [lo, hi] = [Math.min(0, ea, eb), Math.max(0, ea, eb)];
      return flat
        ? { x: x0 + lo, y: y0 - half, w: x1 - x0 + hi - lo, h: wide }
        : { x: x0 - half, y: y0 + lo, w: wide, h: y1 - y0 + hi - lo };
    });
    for (const r of boxes) this.rect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, hue);
    for (const r of boxes) this.rect(r.x, r.y, r.w, r.h, INK);
    // Open at both ends.
    const [a, z] = [pts[0]!, pts.at(-1)!];
    for (const [at, next] of [
      [a, pts[1]!],
      [z, pts.at(-2)!],
    ] as const)
      if (at[1] === next[1]) this.rect(at[0] < next[0] ? at[0] - 1 : at[0], at[1] - half, 1, wide, INK);
      else this.rect(at[0] - half, at[1] < next[1] ? at[1] - 1 : at[1], wide, 1, INK);
  }

  /** Electrons in a wire (or whatever else moves), for a current that goes from its start to its end. */
  stream(
    key: string,
    pts: readonly Pt[],
    amps: number,
    { gap = 9, plus = false, wobble = 1 }: { gap?: number; plus?: boolean; wobble?: number } = {},
  ): void {
    // Whatever is negative goes the other way. When the voltage changes too quickly to follow, it
    // shakes back and forth.
    const sway = this.s.busy ? 3 * Math.sin(this.m.clock * 10) : 0;
    const at = this.m.move(key, (plus ? 1 : -1) * pace(amps)) + sway;
    const first = Math.floor(at / gap);
    every(pts, gap, at).forEach(([x, y], k) => {
      const n = noise(k - first, key.length) * 6.28;
      const shake = wobble * Math.sin(this.m.clock * 5 + n);
      if (plus) this.hole(x, y + shake);
      else this.electron(x, y + shake);
    });
  }

  /** The atoms of something solid: the hotter, the more they shake. */
  atoms(x: number, y: number, w: number, h: number, step: number, slot: number, celsius = 25): void {
    const hot = clamp((celsius - 25) / 200);
    const far = 0.35 + 1.9 * hot;
    const hue = hot > 0.7 ? COPPER : hot > 0.35 ? BRICK : slot;
    for (let row = 0; row * step + 2 <= h; row++)
      for (let col = 0; col * step + 2 <= w; col++) {
        const n = noise(col + 31 * row, 5) * 6.28;
        const t = this.m.clock * (9 + 5 * noise(row, col));
        this.rect(
          Math.round(x + col * step + far * Math.sin(t + n)),
          Math.round(y + row * step + far * Math.cos(t * 1.3 + n)),
          2,
          2,
          hue,
        );
      }
  }

  /** Text with a dark edge, so that it can be read on anything. */
  say(text: string, x: number, y: number, slot: number = FOG, align: Align = 'left'): void {
    const said = small(text);
    const w = textWidth(said);
    // (What doesn't fit moves inwards.)
    const from = align === 'left' ? x : align === 'right' ? x - w : x - Math.floor(w / 2);
    const at = clamp(Math.round(from), 1, Math.max(1, W - w - 1));
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const)
      this.text(said, at + dx, Math.round(y) + dy, VOID);
    this.text(said, at, Math.round(y), slot);
  }

  /** The voltage at a leg, in its colour. */
  volts(leg: string, x: number, y: number, align: Align = 'left', name = ''): void {
    const { s } = this;
    if (!s.on) {
      if (name) this.say(name, x, y, FOG, align);
      return;
    }
    const range = s.swing(leg);
    const hue = range ? s.tint(Math.abs(range[0]) > range[1] ? range[0] : range[1]) : s.hue(leg);
    this.say(`${name}${name ? ' ' : ''}${s.text(leg)}`, x, y, hue === STEEL ? FOG : hue, align);
  }

  /** An arrow, five pixels high and seven wide (or the other way round), with a dark edge. */
  arrow(x: number, y: number, dir: Way, slot: number = AMBER): void {
    const flat = dir === 'left' || dir === 'right';
    const rows = HEADS[flat ? 'right' : 'down'].map(([dx, dy, w]) => {
      if (dir === 'left') return [x + 7 - dx - w, y + dy, w] as const;
      return [x + dx, dir === 'up' ? y + 4 - dy : y + dy, w] as const;
    });
    for (const [rx, ry, w] of rows) this.rect(rx - 1, ry - 1, w + 2, 3, VOID);
    for (const [rx, ry, w] of rows) this.rect(rx, ry, w, 1, slot);
  }

  /** How much current there is, with an arrow the way it is counted. */
  amps(
    amps: number,
    x: number,
    y: number,
    { forward = 'right', align = 'center' }: { forward?: Way; align?: Align } = {},
  ): void {
    if (!this.s.on) return;
    const said = ampsText(amps);
    const wide = textWidth(small(said));
    const still = Math.abs(amps) < NO_AMPS;
    const back = { left: 'right', right: 'left', up: 'down', down: 'up' } as const;
    const all = still ? wide : wide + 9;
    const from = align === 'left' ? x : align === 'right' ? x - all : x - Math.floor(all / 2);
    this.say(said, from, y, AMBER);
    if (!still) this.arrow(from + wide + 2, y, amps > 0 ? forward : back[forward]);
  }

  /** The line at the top for a part with two legs: a voltage at both ends, and the current between. */
  header(a: string, b: string): void {
    this.volts(a, 2, 2);
    this.volts(b, W - 2, 2, 'right');
    if (this.s.busy && Math.abs(this.s.i(a)) < 1e-4) this.say('back and forth', W / 2, 2, AMBER, 'center');
    else this.amps(this.s.i(a), W / 2, 2);
  }

  /** A gauge: how much of something there is. */
  gauge(x: number, y: number, w: number, share: number, slot: number): void {
    this.rect(x - 1, y - 1, w + 2, 5, STEEL);
    this.rect(x, y, w, 3, VOID);
    this.rect(x, y, Math.round(w * clamp(share)), 3, slot);
  }

  /** A block of something, with an edge. */
  block(x: number, y: number, w: number, h: number, slot: number, edge: number = STEEL): void {
    this.rect(x - 1, y - 1, w + 2, h + 2, edge);
    this.rect(x, y, w, h, VOID);
    this.rect(x, y, w, h, slot);
  }

  /** A layer of silicon: with electrons to spare (n), with holes (p), or with nothing that can move. */
  layer(x: number, y: number, w: number, h: number, kind: 'n' | 'p' | ''): void {
    this.rect(x, y, w, h, kind ? INK : VOID);
    if (kind) this.rect(x, y, w, h, kind === 'n' ? SKY : BRICK, 0.3);
  }

  /**
   * Everything that is free to move in a layer. It is always on the move a little, and drifts along
   * together at `speed` (art pixels a second to the right).
   */
  crowd(
    key: string,
    box: { x: number; y: number; w: number; h: number },
    { hole = false, speed = 0, gap = 14 }: { hole?: boolean; speed?: number; gap?: number } = {},
  ): void {
    const { x, y, w, h } = box;
    if (w < 5) return;
    const sway = this.s.busy ? 3 * Math.sin(this.m.clock * 10) : 0;
    const far = this.m.move(key, speed / w) + sway / w;
    const rows = Math.max(1, Math.round((h - 2) / 10));
    const n = Math.max(1, Math.round(w / gap));
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < n; k++) {
        const seed = k + 40 * r + key.length;
        const along = part1((k + 0.5 * (r % 2) + 0.4 * noise(seed, 1)) / n + far);
        const shake = this.m.clock * (3 + 3 * noise(seed, 2)) + seed;
        const cx = x + 2 + along * (w - 4) + Math.cos(shake * 0.8);
        const cy = y + (h * (r + 0.5)) / rows + 1.4 * Math.sin(shake);
        if (hole) this.hole(cx, cy);
        else this.electron(cx, cy);
      }
  }

  /** Metal, lit from above. */
  metal(x: number, y: number, w: number, h: number, slot: number = FOG): void {
    this.rect(x, y, w, h, slot);
    this.rect(x, y, w, 1, BONE);
    this.rect(x, y + h - 1, w, 1, slot === STEEL ? SLATE : STEEL);
  }
}
