/**
 * Building a circuit on a breadboard in code, in the words one would use at a real one: "a resistor
 * from the + rail down to a5, an LED from e5 to e6, and column 6 back to the − rail".
 *
 *   const b = new Bench('First light', { battery: '9v' });
 *   b.across('resistor', '+5', 'a5', { ohms: 470 });
 *   b.across('led', 'e5', 'e6');
 *   b.join('T6', '-');
 *
 * Places on the board, by the letters and numbers printed on it:
 *   'e5'          the hole e5
 *   'T5', 'B5'    any free hole of column 5 in the top half (a to e) or the bottom half (f to j)
 *   '+5', '-5'    the rails at the top, above column 5; '_+5', '_-5' the ones at the bottom
 *   '+', '-'      any free hole of a rail ('_+' and '_-' at the bottom)
 *   'V.+'         the + leg of the part called V, which lies next to the board
 */
import {
  CircuitBuilder,
  holesOf,
  legsOf,
  type Circuit,
  type PartInstance,
  type Props,
  type Pt,
} from '../engine';
import type { Rot } from '../engine';
import { SLOT } from '../styles/palette';
import { Router } from './route';

export interface PutOptions {
  id?: string;
  label?: string;
  rot?: Rot;
}

export interface BenchOptions {
  size?: 'half' | 'full' | 'mini';
  /** A battery to the left of the board, called V, with its leads on the rails at the top. */
  battery?: string;
  /** A bench supply in its place, with these settings. */
  supply?: Props;
  /** Join the rails at the bottom to those at the top. */
  rails?: boolean;
}

/** Wires that don't go to a rail take turns with these. */
const COLORS = [SLOT.AMBER, SLOT.LIME, SLOT.VIOLET, SLOT.COPPER, SLOT.BONE] as const;

/** Parts whose two legs can be bent to fit. */
const BENDS = new Set(['resistor', 'capacitor', 'inductor', 'switch', 'reed', 'fuse', 'diode', 'zener']);

export class Bench {
  private readonly b: CircuitBuilder;
  private readonly board: PartInstance;
  /** Holes by name, and all holes of a strip. */
  private readonly holes = new Map<string, Pt>();
  private readonly strips = new Map<string, Pt[]>();
  private readonly wires: { from: string; to: string; color?: number }[] = [];
  private turn = 0;

  constructor(name: string, { size = 'half', battery, supply, rails }: BenchOptions = {}) {
    this.b = new CircuitBuilder(name);
    this.b.part('breadboard', 0, 0, { size }, { id: 'board' });
    this.board = this.b.circuit.parts[0]!;
    for (const h of holesOf(this.board)) {
      const rail = /^(top|bot)([+-])/.exec(h.name);
      const strip = rail
        ? (rail[1] === 'top' ? '' : '_') + rail[2]!
        : (/^[a-e]/.test(h.name) ? 'T' : 'B') + h.x;
      this.holes.set(rail ? strip + h.x : h.name, [h.x, h.y]);
      const all = this.strips.get(strip);
      if (all) all.push([h.x, h.y]);
      else this.strips.set(strip, [[h.x, h.y]]);
    }
    if (battery || supply) {
      this.beside(battery ? 'battery' : 'supply', -2, -2, battery ? { kind: battery } : supply, { id: 'V' });
      this.b.wire([-2, -2], [2, 0], SLOT.BRICK, [[2, -2]]);
      this.b.wire([-2, 1], [2, 1], SLOT.SKY);
    }
    if (rails) {
      const last = size === 'full' ? 61 : 30;
      this.b.wire([last, 0], [last, 16], SLOT.BRICK, [
        [last + 3, 0],
        [last + 3, 16],
      ]);
      this.b.wire([last, 1], [last, 17], SLOT.SKY, [
        [last + 4, 1],
        [last + 4, 17],
      ]);
    }
  }

  /** Put a part in the board, with its first leg in this hole. */
  put(type: string, hole: string, props: Props = {}, opts: PutOptions = {}): string {
    const [x, y] = this.hole(hole);
    return this.b.part(type, x, y, props, opts);
  }

  /** Put in a part with two legs, from one hole to another. */
  across(type: string, from: string, to: string, props: Props = {}, opts: PutOptions = {}): string {
    const [a, z] = [this.hole(from), this.hole(to)];
    const [dx, dy] = [z[0] - a[0], z[1] - a[1]];
    if (dx && dy) throw new Error(`${type} from ${from} to ${to}: that is neither straight across nor down`);
    const rot: Rot = dx > 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : 3;
    const id = this.b.part(type, ...a, BENDS.has(type) ? { ...props, span: Math.abs(dx + dy) } : props, {
      rot,
      ...opts,
    });
    const end = legsOf(this.b.circuit.parts[this.b.circuit.parts.length - 1]!)[1]!;
    if (end.x !== z[0] || end.y !== z[1]) throw new Error(`${type} doesn't reach from ${from} to ${to}`);
    return id;
  }

  /** Lay a part next to the board. */
  beside(type: string, x: number, y: number, props: Props = {}, opts: PutOptions = {}): string {
    return this.b.part(type, x, y, props, opts);
  }

  /** A wire between two places. It finds its own way. */
  join(from: string, to: string, color?: number): this {
    this.wires.push({ from, to, ...(color === undefined ? {} : { color }) });
    return this;
  }

  note(x: number, y: number, text: string, w = 14, h = 4, color?: number): this {
    this.b.note(x, y, text, w, h, color);
    return this;
  }

  /** The finished circuit. */
  done(): Circuit {
    const router = new Router(this.b.circuit);
    for (const w of this.wires.splice(0)) {
      const pts = router.find(this.places(w.from, router), this.places(w.to, router));
      if (!pts) throw new Error(`No way from ${w.from} to ${w.to}`);
      router.add(pts);
      this.b.wire(pts[0]!, pts[pts.length - 1]!, w.color ?? this.color(w.from, w.to), pts.slice(1, -1));
    }
    return this.b.circuit;
  }

  private hole(name: string): Pt {
    const p = this.holes.get(name);
    if (!p) throw new Error(`The board has no hole ${name}`);
    return p;
  }

  /** Every point a wire to this place may end at. */
  private places(at: string, router: Router): Pt[] {
    const [id, leg] = at.split('.');
    if (leg) return [this.b.leg(id!, leg)];
    const strip = this.strips.get(at);
    if (!strip) return [this.hole(at)];
    const free = strip.filter((p) => router.free(p));
    if (!free.length) throw new Error(`${at} is full`);
    return free;
  }

  private color(...ends: string[]): number {
    if (ends.some((e) => /^_?\+/.test(e))) return SLOT.BRICK;
    if (ends.some((e) => /^_?-/.test(e))) return SLOT.SKY;
    return COLORS[this.turn++ % COLORS.length]!;
  }
}
