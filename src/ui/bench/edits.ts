/**
 * Working out what an edit changes, as plain functions (unit-tested without a browser):
 * what travels along when something moves, rotating, new parts and wires, pasting.
 *
 * A bench has no "attached to" links: things connect by where they are. So moving a part
 * drags along the wire ends clipped onto its legs, but not wires plugged into the same
 * breadboard strip; and moving a breadboard carries everything plugged into it.
 */
import {
  applyChange,
  bodyOf,
  holesOf,
  legsOf,
  mended,
  nextId,
  nextLabel,
  PART_DEFS,
  pointKey,
  resolveProps,
  type Circuit,
  type NoteInstance,
  type PartChange,
  type PartInstance,
  type Props,
  type Pt,
  type Rect,
  type Rot,
  type WireInstance,
} from '../../engine';
import { cloneItems, cloneNote, clonePart, cloneWire, type ItemIds, type Items } from '../state/commands';

export interface MoveSet {
  parts: Set<string>;
  notes: Set<string>;
  /** Wire ends that travel along: wire id → which ends. */
  ends: Map<string, { a: boolean; b: boolean }>;
}

const key = (p: Pt) => pointKey(p[0], p[1]);

/** Everything that moves when the given items move. */
export function moveSet(c: Circuit, sel: Partial<ItemIds>): MoveSet {
  const parts = new Set(sel.parts ?? []);
  const notes = new Set(sel.notes ?? []);
  const wires = new Set(sel.wires ?? []);
  // Breadboards carry the parts plugged into them.
  const carried = new Set<string>();
  for (const b of c.parts) {
    if (b.type !== 'breadboard' || !parts.has(b.id)) continue;
    for (const h of holesOf(b)) carried.add(pointKey(h.x, h.y));
  }
  if (carried.size) {
    for (const p of c.parts) {
      if (p.type === 'breadboard' || parts.has(p.id)) continue;
      if (legsOf(p).some((l) => carried.has(pointKey(l.x, l.y)))) parts.add(p.id);
    }
  }
  // Holes of boards that stay where they are: wire ends plugged in there stay too.
  const fixed = new Set<string>();
  for (const b of c.parts) {
    if (b.type !== 'breadboard' || parts.has(b.id)) continue;
    for (const h of holesOf(b)) fixed.add(pointKey(h.x, h.y));
  }
  // Legs of moving parts that are not plugged into a board that stays: ends clipped on there follow.
  const grip = new Set<string>();
  for (const p of c.parts) {
    if (!parts.has(p.id) || p.type === 'breadboard') continue;
    for (const l of legsOf(p)) {
      const k = pointKey(l.x, l.y);
      if (!fixed.has(k)) grip.add(k);
    }
  }
  const ends = new Map<string, { a: boolean; b: boolean }>();
  for (const w of c.wires) {
    const all = wires.has(w.id);
    const ka = key(w.a);
    const kb = key(w.b);
    const a = all || carried.has(ka) || grip.has(ka);
    const b = all || carried.has(kb) || grip.has(kb);
    if (a || b) ends.set(w.id, { a, b });
  }
  return { parts, notes, ends };
}

export const isEmptySet = (s: MoveSet) => !s.parts.size && !s.notes.size && !s.ends.size;

/** A whole-cell move or a quarter turn. */
export interface Transform {
  map(p: Pt): Pt;
  /** Quarter turns clockwise added to every part. */
  turns: 0 | 1 | 2 | 3;
}

export const translate = (dx: number, dy: number): Transform => ({
  map: ([x, y]) => [x + dx, y + dy],
  turns: 0,
});

/** A quarter turn clockwise (dir 1) or anticlockwise (−1) about a grid point. */
export function turnAbout(cx: number, cy: number, dir: 1 | -1): Transform {
  return dir > 0
    ? { map: ([x, y]) => [cx - (y - cy), cy + (x - cx)], turns: 1 }
    : { map: ([x, y]) => [cx + (y - cy), cy - (x - cx)], turns: 3 };
}

/** The items a move set touches, as they are now and as they would be after `t`. */
export function transformed(c: Circuit, set: MoveSet, t: Transform): { before: Items; after: Items } {
  const before = pickItems(c, { parts: [...set.parts], notes: [...set.notes], wires: [...set.ends.keys()] });
  return { before, after: transformItems(before, set, t) };
}

/** Copies of `items` (the ones a move set touches) after the transform `t`. */
export function transformItems(items: Items, set: MoveSet, t: Transform): Items {
  const parts = items.parts.map((p) => {
    const [x, y] = t.map([p.x, p.y]);
    return { ...clonePart(p), x, y, rot: ((p.rot + t.turns) % 4) as Rot };
  });
  // Notes stay upright: move their centre.
  const notes = items.notes.map((n) => {
    const [cx, cy] = t.map([n.x + n.w / 2, n.y + n.h / 2]);
    return { ...cloneNote(n), x: Math.round(cx - n.w / 2), y: Math.round(cy - n.h / 2) };
  });
  const wires = items.wires.map((w) => {
    const e = set.ends.get(w.id) ?? { a: true, b: true };
    const next = cloneWire(w);
    if (e.a) next.a = t.map(w.a);
    if (e.b) next.b = t.map(w.b);
    // A wire that moves as a whole keeps its shape; one that is stretched keeps its bends.
    if (e.a && e.b && w.path) next.path = w.path.map((p) => t.map(p));
    return next;
  });
  return { parts, wires, notes };
}

/** The outline of some items (grid cells), or null when there is nothing. */
export function itemsBounds(items: Items): Rect | null {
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
  for (const p of items.parts) {
    const r = bodyOf(p);
    add(r.x, r.y, r.w, r.h);
  }
  for (const w of items.wires) {
    add(w.a[0], w.a[1]);
    add(w.b[0], w.b[1]);
    for (const [x, y] of w.path ?? []) add(x, y);
  }
  for (const n of items.notes) add(n.x, n.y, n.w, n.h);
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The items with these ids, copied. */
export function pickItems(c: Circuit, ids: Partial<ItemIds>): Items {
  const parts = new Set(ids.parts ?? []);
  const wires = new Set(ids.wires ?? []);
  const notes = new Set(ids.notes ?? []);
  return cloneItems({
    parts: c.parts.filter((p) => parts.has(p.id)),
    wires: c.wires.filter((w) => wires.has(w.id)),
    notes: c.notes.filter((n) => notes.has(n.id)),
  });
}

/** Where a quarter turn of these items should pivot: a lone part turns about its first leg. */
export function pivotOf(c: Circuit, set: MoveSet, ids: Partial<ItemIds>): Pt | null {
  if (ids.parts?.length === 1 && !ids.wires?.length && !ids.notes?.length && set.parts.size === 1) {
    const p = c.parts.find((q) => q.id === ids.parts![0]);
    if (p) return [p.x, p.y];
  }
  const items = pickItems(c, {
    parts: [...set.parts],
    notes: [...set.notes],
    wires: [...set.ends.keys()],
  });
  const r = itemsBounds(items);
  return r ? [Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2)] : null;
}

/**
 * What a suggested fix does to the parts it changes (broken ones are replaced on the way),
 * or null when there is nothing left to do.
 */
export function changedParts(c: Circuit, changes: PartChange[]): { before: Items; after: Items } | null {
  const todo = new Map(changes.map((ch) => [ch.part, ch]));
  const parts = c.parts.filter((p) => todo.has(p.id));
  const next = parts.map((p) => applyChange(p, todo.get(p.id)!));
  if (JSON.stringify(parts) === JSON.stringify(next)) return null;
  return { before: { parts, wires: [], notes: [] }, after: { parts: next, wires: [], notes: [] } };
}

// ------------------------------------------------------------------ new things

/** A new part with fresh id and label, its first leg at (x, y). */
export function newPart(
  c: Circuit,
  type: string,
  x: number,
  y: number,
  props: Props = {},
  rot: Rot = 0,
): PartInstance {
  const def = PART_DEFS[type];
  const ids = [...c.parts.map((p) => p.id), ...c.wires.map((w) => w.id), ...c.notes.map((n) => n.id)];
  return {
    id: nextId(ids, 'p'),
    type,
    x: Math.round(x),
    y: Math.round(y),
    rot,
    label: nextLabel(c, type),
    props: def ? resolveProps(def, props) : { ...props },
  };
}

export function newWire(c: Circuit, a: Pt, b: Pt, color: number, path: Pt[] = []): WireInstance {
  const w: WireInstance = {
    id: nextId(
      c.wires.map((q) => q.id),
      'w',
    ),
    a: [a[0], a[1]],
    b: [b[0], b[1]],
    color,
  };
  const bends = simplifyPath(a, path, b);
  if (bends.length) w.path = bends;
  return w;
}

export function newNote(c: Circuit, x: number, y: number, text = ''): NoteInstance {
  return {
    id: nextId(
      c.notes.map((n) => n.id),
      'n',
    ),
    x: Math.round(x),
    y: Math.round(y),
    w: 12,
    h: 5,
    text,
    color: 9,
  };
}

/** Bend points without repeats or points on a straight line between their neighbours. */
export function simplifyPath(a: Pt, path: Pt[], b: Pt): Pt[] {
  const pts: Pt[] = [a];
  for (const p of path) {
    const last = pts[pts.length - 1]!;
    if (p[0] !== last[0] || p[1] !== last[1]) pts.push([p[0], p[1]]);
  }
  const lastPt = pts[pts.length - 1]!;
  if (lastPt[0] === b[0] && lastPt[1] === b[1] && pts.length > 1) pts.pop();
  pts.push(b);
  const out: Pt[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1]!;
    const q = pts[i]!;
    const r = pts[i + 1]!;
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    const dot = (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]);
    if (cross === 0 && dot > 0) continue; // straight on: not a bend
    out.push([q[0], q[1]]);
  }
  return out;
}

/**
 * Copies of some items, ready to add to the circuit: new ids, new labels, shifted by
 * (dx, dy). Wires keep their shape. A copy of a broken part is a new part, so it works.
 */
export function pasteItems(c: Circuit, items: Items, dx: number, dy: number): Items {
  const taken = new Set([
    ...c.parts.map((p) => p.id),
    ...c.wires.map((w) => w.id),
    ...c.notes.map((n) => n.id),
  ]);
  const fresh = (prefix: string) => {
    const id = nextId(taken, prefix);
    taken.add(id);
    return id;
  };
  // Labels must not clash with each other either: number them against a growing circuit.
  const scratch: Circuit = { ...c, parts: [...c.parts] };
  const parts = items.parts.map((p) => {
    const copy: PartInstance = { ...clonePart(mended(p)), id: fresh('p'), x: p.x + dx, y: p.y + dy };
    copy.label = nextLabel(scratch, p.type);
    scratch.parts.push(copy);
    return copy;
  });
  const wires = items.wires.map((w) => {
    const copy = cloneWire(w);
    copy.id = fresh('w');
    copy.a = [w.a[0] + dx, w.a[1] + dy];
    copy.b = [w.b[0] + dx, w.b[1] + dy];
    if (w.path) copy.path = w.path.map(([x, y]) => [x + dx, y + dy]);
    return copy;
  });
  const notes = items.notes.map((n) => ({ ...cloneNote(n), id: fresh('n'), x: n.x + dx, y: n.y + dy }));
  return { parts, wires, notes };
}
