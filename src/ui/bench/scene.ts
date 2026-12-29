/**
 * The bench as the editor sees it: where every part's body and legs are, every breadboard
 * hole and strip, every wire's points, and what is under the pointer. Rebuilt from the
 * circuit after each change (it is cheap: a few thousand holes at most).
 */
import {
  bodyOf,
  hasName,
  holesOf,
  legName,
  legsOf,
  PART_DEFS,
  partLabels,
  pointKey,
  type Circuit,
  type NoteInstance,
  type PartDef,
  type PartInstance,
  type PlacedHole,
  type PlacedLeg,
  type Pt,
  type Rect,
  type WireInstance,
} from '../../engine';

export interface PartShape {
  part: PartInstance;
  def: PartDef | undefined;
  /** Outline on the bench (grid cells). */
  body: Rect;
  legs: PlacedLeg[];
  label: string;
  /** Somebody gave it a name: OUT, not LED1. */
  named: boolean;
  board: boolean;
}

export interface Hole extends PlacedHole {
  /** The breadboard's part id. */
  board: string;
}

export interface WireShape {
  wire: WireInstance;
  /** End a, the bends, end b. */
  pts: Pt[];
}

export type Pick =
  | { kind: 'end'; wire: string; end: 'a' | 'b'; at: Pt }
  | { kind: 'bend'; wire: string; index: number; at: Pt }
  | { kind: 'leg'; part: string; leg: number; at: Pt }
  | { kind: 'wire'; wire: string; segment: number; at: Pt }
  | { kind: 'part'; part: string }
  | { kind: 'hole'; hole: Hole; at: Pt }
  | { kind: 'board'; part: string }
  | { kind: 'note'; note: string; resize: boolean }
  | { kind: 'none' };

/** A part looks this far around for holes that its legs fit into (cells). */
const REACH = 2.5;

export class Scene {
  readonly parts: PartShape[] = [];
  readonly boards: PartShape[] = [];
  /** Everything that isn't a breadboard, in drawing order. */
  readonly items: PartShape[] = [];
  readonly byId = new Map<string, PartShape>();
  /** Breadboard holes by point key (the later board wins where boards overlap). */
  readonly holes = new Map<string, Hole>();
  /** Holes of each strip (global strip id `bb1:12a`). */
  readonly strips = new Map<string, Hole[]>();
  /** Legs at each point. */
  readonly legsAt = new Map<string, { part: string; leg: number }[]>();
  /** Wire ends at each point. */
  readonly endsAt = new Map<string, { wire: string; end: 'a' | 'b' }[]>();
  readonly wires: WireShape[] = [];
  readonly wireById = new Map<string, WireShape>();
  readonly notes: NoteInstance[];
  readonly labels: Map<string, string>;

  constructor(readonly circuit: Circuit) {
    this.labels = partLabels(circuit);
    this.notes = circuit.notes;
    for (const part of circuit.parts) {
      const board = part.type === 'breadboard';
      const shape: PartShape = {
        part,
        def: PART_DEFS[part.type],
        body: bodyOf(part),
        legs: board ? [] : legsOf(part),
        label: this.labels.get(part.id) ?? part.id,
        named: hasName(part),
        board,
      };
      this.parts.push(shape);
      this.byId.set(part.id, shape);
      if (board) {
        this.boards.push(shape);
        for (const h of holesOf(part)) {
          const hole: Hole = { ...h, board: part.id };
          this.holes.set(pointKey(h.x, h.y), hole);
          const list = this.strips.get(h.strip);
          if (list) list.push(hole);
          else this.strips.set(h.strip, [hole]);
        }
      } else {
        this.items.push(shape);
        shape.legs.forEach((l, i) => push(this.legsAt, pointKey(l.x, l.y), { part: part.id, leg: i }));
      }
    }
    for (const wire of circuit.wires) {
      const shape: WireShape = { wire, pts: [wire.a, ...(wire.path ?? []), wire.b] };
      this.wires.push(shape);
      this.wireById.set(wire.id, shape);
      push(this.endsAt, pointKey(wire.a[0], wire.a[1]), { wire: wire.id, end: 'a' });
      push(this.endsAt, pointKey(wire.b[0], wire.b[1]), { wire: wire.id, end: 'b' });
    }
  }

  hole(x: number, y: number): Hole | undefined {
    return this.holes.get(pointKey(x, y));
  }

  /** Something electrical sits at this point (a leg, a wire end or a hole). */
  occupied(x: number, y: number): boolean {
    const k = pointKey(x, y);
    return this.holes.has(k) || this.legsAt.has(k) || this.endsAt.has(k);
  }

  /** A leg is "free" when it is not pushed into a breadboard hole. */
  legIsFree(l: PlacedLeg): boolean {
    return !this.holes.has(pointKey(l.x, l.y));
  }

  /**
   * Where a part goes that is held at (x, y), which needn't be whole numbers. A leg over a
   * breadboard has to go into a hole there, so this is the nearest place where all of them can. If
   * there is none nearby, the part stays where it is held.
   */
  landing(part: PartInstance, x: number, y: number): Pt {
    const held: Pt = [Math.round(x), Math.round(y)];
    if (part.type === 'breadboard' || !this.boards.length) return held;
    const legs = legsOf({ ...part, x: 0, y: 0 });
    /** The strips its legs would be in there, or null where it can't go. */
    const strips = ([px, py]: Pt): string[] | null => {
      const list: string[] = [];
      for (const leg of legs) {
        const hole = this.hole(px + leg.x, py + leg.y);
        if (hole) list.push(hole.strip);
        else if (this.boards.some((b) => inside(b.body, px + leg.x, py + leg.y))) return null;
      }
      return list;
    };
    if (strips(held)) return held;
    let best = held;
    let least = Infinity;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const at: Pt = [held[0] + dx, held[1] + dy];
        const far = Math.hypot(at[0] - x, at[1] - y);
        const list = far > REACH ? null : strips(at);
        if (!list) continue;
        // Rather into the board than next to it. And a chip had better stand astride the groove
        // than have its legs joined in pairs.
        const cost = far + (list.length ? 0 : 0.6) + (new Set(list).size < list.length ? 1.5 : 0);
        if (cost < least) [best, least] = [at, cost];
      }
    return best;
  }

  /** Everything on the bench (grid cells), or null when it is empty. */
  bounds(): Rect | null {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const add = (x: number, y: number, w = 0, h = 0) => {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + w);
      y1 = Math.max(y1, y + h);
    };
    for (const p of this.parts) add(p.body.x, p.body.y, p.body.w, p.body.h);
    for (const w of this.wires) for (const [x, y] of w.pts) add(x, y);
    for (const n of this.notes) add(n.x, n.y, n.w, n.h);
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /**
   * What is under a bench point, topmost first: wire ends and bends, loose legs, wires,
   * parts, breadboard holes, breadboards, notes. `tol` is the pick radius in cells.
   */
  pick(x: number, y: number, tol: number): Pick {
    const gx = Math.round(x);
    const gy = Math.round(y);
    const near = Math.hypot(x - gx, y - gy) <= tol;
    const at: Pt = [gx, gy];
    if (near) {
      const ends = this.endsAt.get(pointKey(gx, gy));
      if (ends?.length) {
        const e = ends[ends.length - 1]!;
        return { kind: 'end', wire: e.wire, end: e.end, at };
      }
    }
    for (let i = this.wires.length - 1; i >= 0; i--) {
      const w = this.wires[i]!;
      for (let k = 1; k < w.pts.length - 1; k++) {
        const p = w.pts[k]!;
        if (Math.hypot(x - p[0], y - p[1]) <= tol)
          return { kind: 'bend', wire: w.wire.id, index: k - 1, at: p };
      }
    }
    if (near) {
      const legs = this.legsAt.get(pointKey(gx, gy));
      if (legs?.length && !this.holes.has(pointKey(gx, gy))) {
        const l = legs[legs.length - 1]!;
        return { kind: 'leg', part: l.part, leg: l.leg, at };
      }
    }
    const wireTol = Math.max(0.2, tol * 0.6);
    for (let i = this.wires.length - 1; i >= 0; i--) {
      const w = this.wires[i]!;
      for (let k = 0; k < w.pts.length - 1; k++) {
        const a = w.pts[k]!;
        const b = w.pts[k + 1]!;
        if (segmentDistance(x, y, a, b) <= wireTol) return { kind: 'wire', wire: w.wire.id, segment: k, at };
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const s = this.items[i]!;
      if (inside(s.body, x, y)) return { kind: 'part', part: s.part.id };
    }
    if (near) {
      const hole = this.holes.get(pointKey(gx, gy));
      if (hole) return { kind: 'hole', hole, at };
    }
    for (let i = this.boards.length - 1; i >= 0; i--) {
      const s = this.boards[i]!;
      if (inside(s.body, x, y)) return { kind: 'board', part: s.part.id };
    }
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i]!;
      if (x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h) {
        const resize = x >= n.x + n.w - 0.8 && y >= n.y + n.h - 0.8;
        return { kind: 'note', note: n.id, resize };
      }
    }
    return { kind: 'none' };
  }

  /** Parts, wires and notes inside a rectangle (rubber-band selection). */
  inRect(r: Rect): { parts: string[]; wires: string[]; notes: string[] } {
    const within = (b: Rect) => b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
    return {
      parts: this.parts.filter((p) => within(p.body)).map((p) => p.part.id),
      wires: this.wires
        .filter((w) => w.pts.every(([x, y]) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h))
        .map((w) => w.wire.id),
      notes: this.notes.filter((n) => within(n)).map((n) => n.id),
    };
  }
}

function push<T>(map: Map<string, T[]>, k: string, v: T): void {
  const list = map.get(k);
  if (list) list.push(v);
  else map.set(k, [v]);
}

function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** The smallest rectangle around some others. */
export function around(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
}

export function segmentDistance(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0;
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

/** Human name of a point: "hole c12 on BB1", "the + rail", "R1's leg 2". */
export function describePoint(scene: Scene, x: number, y: number): string {
  const k = pointKey(x, y);
  const hole = scene.holes.get(k);
  if (hole) {
    const board = scene.byId.get(hole.board);
    const strip = hole.strip.slice(hole.board.length + 1);
    const rail = strip.startsWith('top') || strip.startsWith('bot');
    if (rail) {
      const side = strip.startsWith('top') ? 'top' : 'bottom';
      const sign = strip.includes('+') ? '+' : '−';
      return `the ${side} ${sign} rail of ${board?.label ?? 'the breadboard'}`;
    }
    return `hole ${hole.name} of ${board?.label ?? 'the breadboard'}`;
  }
  const legs = scene.legsAt.get(k);
  if (legs?.length) {
    const l = legs[0]!;
    const s = scene.byId.get(l.part);
    const leg = s?.legs[l.leg];
    if (s && leg) return `${s.label} (${legName(leg.label)})`;
  }
  return 'the bench';
}
