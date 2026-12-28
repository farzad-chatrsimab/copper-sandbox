/**
 * Finds a tidy way for a wire on a ready-made bench: around the parts, not over holes that are in
 * use, never along another wire, with few bends. It also picks the holes, when a wire may start or
 * end anywhere in a strip. The same bench always gives the same wires.
 */
import { bodyOf, holesOf, legsOf, type Circuit, type Pt, type Rect } from '../engine';

/** What a way costs: a step is 1, and everything else is as bad as so many steps. */
const COST = {
  bend: 1.6,
  /** Crossing another wire, or crossing it right where it bends. */
  cross: 2.5,
  corner: 7,
  /** Over a part, for every step. */
  part: 3,
  /** Over a hole that nothing is in: nearly free. */
  hole: 0.12,
  /** Along a rail: it would look like a line of the board. */
  rail: 2,
  /** Starting or ending in a hole that a part covers. */
  hidden: 9,
  /** Over a hole that something is in, or along another wire: only if there is no other way. */
  taken: 60,
} as const;

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** Where a wire may run, given everything that is on the bench so far. */
export class Router {
  private readonly holes = new Set<number>();
  private readonly rails = new Set<number>();
  private readonly used = new Set<number>();
  /** Steps that wires take, by their left or upper end: 1 across, 2 down, and 4 for a bend there. */
  private readonly ways = new Map<number, number>();
  private readonly covered = new Set<number>();
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;

  constructor(circuit: Circuit) {
    const boxes = circuit.parts.map((p) => bodyOf(p));
    const pts = [
      ...boxes.flatMap((r) => [
        [r.x, r.y],
        [r.x + r.w, r.y + r.h],
      ]),
      ...circuit.wires.flatMap((w) => [w.a, ...(w.path ?? []), w.b]),
    ] as Pt[];
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    this.x0 = Math.floor(Math.min(...xs)) - 4;
    this.y0 = Math.floor(Math.min(...ys)) - 4;
    this.w = Math.ceil(Math.max(...xs)) + 5 - this.x0;
    this.h = Math.ceil(Math.max(...ys)) + 5 - this.y0;
    circuit.parts.forEach((p, k) => {
      if (p.type === 'breadboard')
        for (const h of holesOf(p)) {
          this.holes.add(this.at(h.x, h.y));
          if (/^(top|bot)/.test(h.name)) this.rails.add(this.at(h.x, h.y));
        }
      else this.cover(boxes[k]!);
      for (const l of legsOf(p)) this.used.add(this.at(l.x, l.y));
    });
    for (const w of circuit.wires) this.add([w.a, ...(w.path ?? []), w.b]);
  }

  /** Nothing is in this hole yet. */
  free(p: Pt): boolean {
    return !this.used.has(this.at(...p));
  }

  /** From here on this wire is in the way of others. */
  add(pts: readonly Pt[]): void {
    this.used.add(this.at(...pts[0]!));
    this.used.add(this.at(...pts[pts.length - 1]!));
    for (let k = 1; k < pts.length; k++) {
      const [a, b] = [pts[k - 1]!, pts[k]!];
      const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      const [dx, dy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
      if (dx && dy) continue; // A slanting piece covers no lines of the grid.
      for (let j = 0; j < n; j++) {
        const [x, y] = [a[0] + dx * j, a[1] + dy * j];
        this.mark(Math.min(x, x + dx), Math.min(y, y + dy), dx ? 1 : 2);
      }
      if (k < pts.length - 1) this.mark(b[0], b[1], 4);
    }
  }

  /**
   * The best way from any of some points to any of others, with its bends (null: there is none).
   * Dijkstra's algorithm over places and the direction one gets there in.
   */
  find(from: readonly Pt[], to: readonly Pt[]): Pt[] | null {
    const { w, h } = this;
    const best = new Float64Array(w * h * 4).fill(Infinity);
    const back = new Int32Array(w * h * 4).fill(-1);
    const goal = new Map(to.filter((p) => this.free(p) || to.length === 1).map((p) => [this.at(...p), p]));
    const heap = new Heap();
    const start = new Set<number>();
    for (const p of from) {
      if (!this.free(p) && from.length > 1) continue;
      const at = this.at(...p);
      start.add(at);
      for (let d = 0; d < 4; d++) {
        best[at * 4 + d] = this.end(at, from.length > 1);
        heap.push(at * 4 + d, best[at * 4 + d]!);
      }
    }
    for (;;) {
      const s = heap.pop();
      if (s < 0) return null;
      const [at, d] = [s >> 2, s & 3];
      const cost = best[s]!;
      if (heap.last > cost + 1e-9) continue;
      if (goal.has(at) && !start.has(at)) return this.trace(s, back);
      const [x, y] = [at % w, Math.floor(at / w)];
      for (let e = 0; e < 4; e++) {
        const turn = e === d ? 0 : (e + 2) % 4 === d ? Infinity : start.has(at) ? 0 : COST.bend;
        const [dx, dy] = DIRS[e]!;
        const [nx, ny] = [x + dx, y + dy];
        if (turn === Infinity || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const next = ny * w + nx;
        const last = goal.has(next);
        const total =
          cost + turn + this.step(at, next, dx !== 0, last) + (last ? this.end(next, to.length > 1) : 0);
        if (total < best[next * 4 + e]! - 1e-9) {
          best[next * 4 + e] = total;
          back[next * 4 + e] = s;
          heap.push(next * 4 + e, total);
        }
      }
    }
  }

  private step(a: number, b: number, across: boolean, last: boolean): number {
    let cost = 1;
    if ((this.ways.get(Math.min(a, b)) ?? 0) & (across ? 1 : 2)) cost += COST.taken;
    if (this.covered.has(b)) cost += COST.part;
    if (last) return cost;
    if (this.used.has(b)) cost += COST.taken;
    else if (this.holes.has(b)) cost += COST.hole;
    if (across && this.rails.has(b)) cost += COST.rail;
    const here = this.ways.get(b) ?? 0;
    const before = this.ways.get(across ? b - this.w : b - 1) ?? 0;
    if (here & 4) cost += COST.corner;
    else if (across ? here & 2 || before & 2 : here & 1 || before & 1) cost += COST.cross;
    return cost;
  }

  /** What it costs to start or end here, when there is a choice. */
  private end(at: number, choice: boolean): number {
    return choice && this.covered.has(at) ? COST.hidden : 0;
  }

  private trace(s: number, back: Int32Array): Pt[] {
    const pts: Pt[] = [];
    for (let k = s; k >= 0; k = back[k]!) {
      const at = k >> 2;
      const p: Pt = [(at % this.w) + this.x0, Math.floor(at / this.w) + this.y0];
      const [a, b] = [pts[pts.length - 1], pts[pts.length - 2]];
      // Only the bends are kept.
      if (a && b && ((a[0] === b[0] && a[0] === p[0]) || (a[1] === b[1] && a[1] === p[1]))) pts.pop();
      pts.push(p);
    }
    return pts.reverse();
  }

  private at(x: number, y: number): number {
    return (y - this.y0) * this.w + (x - this.x0);
  }

  private mark(x: number, y: number, bit: number): void {
    const at = this.at(x, y);
    this.ways.set(at, (this.ways.get(at) ?? 0) | bit);
  }

  private cover(r: Rect): void {
    for (let y = Math.ceil(r.y); y <= r.y + r.h; y++)
      for (let x = Math.ceil(r.x); x <= r.x + r.w; x++) this.covered.add(this.at(x, y));
  }
}

/** A binary heap of states, the cheapest on top. */
class Heap {
  private keys: number[] = [];
  private costs: number[] = [];
  /** What the state that came out last was put in for. */
  last = 0;

  push(key: number, cost: number): void {
    const { keys, costs } = this;
    let k = keys.length;
    keys.push(key);
    costs.push(cost);
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (costs[up]! <= cost) break;
      keys[k] = keys[up]!;
      costs[k] = costs[up]!;
      k = up;
    }
    keys[k] = key;
    costs[k] = cost;
  }

  /** The cheapest state, or −1 when there are none left. */
  pop(): number {
    const { keys, costs } = this;
    if (!keys.length) return -1;
    const top = keys[0]!;
    this.last = costs[0]!;
    const [key, cost] = [keys.pop()!, costs.pop()!];
    const n = keys.length;
    if (!n) return top;
    let k = 0;
    for (;;) {
      let down = 2 * k + 1;
      if (down >= n) break;
      if (down + 1 < n && costs[down + 1]! < costs[down]!) down++;
      if (costs[down]! >= cost) break;
      keys[k] = keys[down]!;
      costs[k] = costs[down]!;
      k = down;
    }
    keys[k] = key;
    costs[k] = cost;
    return top;
  }
}
