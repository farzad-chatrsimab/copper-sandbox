/**
 * Where things are on the bench: rotating parts, finding their legs, and the hole layout of
 * the breadboards (which holes share a metal strip). Grid cells are 0.1" (one hole pitch).
 */
import { PART_DEFS, partLegs, type Rect } from './parts/defs';
import type { PartInstance, Pt, Rot } from './types';

/** Rotate an offset by quarter turns clockwise (screen coordinates, y down). */
export function rotate(dx: number, dy: number, rot: Rot): Pt {
  switch (rot) {
    case 0:
      return [dx, dy];
    case 1:
      return [-dy, dx];
    case 2:
      return [-dx, -dy];
    case 3:
      return [dy, -dx];
  }
}

/** A rectangle rotated about the anchor, as an axis-aligned rectangle. */
export function rotateRect(r: Rect, rot: Rot): Rect {
  const [x1, y1] = rotate(r.x, r.y, rot);
  const [x2, y2] = rotate(r.x + r.w, r.y + r.h, rot);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

export interface PlacedLeg {
  name: string;
  label: string;
  x: number;
  y: number;
  optional: boolean;
}

/** Where a part's legs are on the bench. */
export function legsOf(part: PartInstance): PlacedLeg[] {
  const def = PART_DEFS[part.type];
  if (!def) return [];
  return partLegs(def, part.props).map((l) => {
    const [dx, dy] = rotate(l.dx, l.dy, part.rot);
    return { name: l.name, label: l.label, x: part.x + dx, y: part.y + dy, optional: !!l.optional };
  });
}

/** A part's outline on the bench (grid cells). */
export function bodyOf(part: PartInstance): Rect {
  const def = PART_DEFS[part.type];
  const local =
    part.type === 'breadboard' ? boardLayout(part.props.size).body : def ? def.body(part.props) : null;
  const r = rotateRect(local ?? { x: -0.5, y: -0.5, w: 1, h: 1 }, part.rot);
  return { x: part.x + r.x, y: part.y + r.y, w: r.w, h: r.h };
}

// ------------------------------------------------------------------ breadboards

export type BoardSize = 'half' | 'full' | 'mini';

export interface HoleDef {
  dx: number;
  dy: number;
  /** "a12", "+top3"… */
  name: string;
  /** Which strip (inside this board) the hole belongs to. */
  strip: string;
}

export interface StripDef {
  id: string;
  /** "column 12 (a–e)", "top + rail". */
  label: string;
  kind: 'column' | 'rail';
  /** For rails: which one. */
  rail?: 'top+' | 'top-' | 'bot+' | 'bot-';
}

export interface BoardLayout {
  size: BoardSize;
  cols: number;
  rails: boolean;
  holes: HoleDef[];
  strips: StripDef[];
  body: Rect;
  /** Row y offsets by letter, for drawing labels. */
  rows: Record<string, number>;
  /** y offsets of the four rail lines (when the board has rails). */
  railRows: { 'top+': number; 'top-': number; 'bot+': number; 'bot-': number } | null;
}

const ROWS_TOP = ['a', 'b', 'c', 'd', 'e'];
const ROWS_BOTTOM = ['f', 'g', 'h', 'i', 'j'];

const layoutCache = new Map<string, BoardLayout>();

/**
 * The holes of a breadboard, relative to its anchor (the top-left corner hole position).
 * Columns of five holes (a–e and f–j) are joined underneath; the centre channel is three
 * holes wide so a chip's legs (0.3" apart) straddle it; the power rails run along the edges
 * in groups of five.
 */
export function boardLayout(size: unknown, split = false): BoardLayout {
  const s: BoardSize = size === 'full' || size === 'mini' ? size : 'half';
  const key = `${s}:${split && s === 'full'}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const cols = s === 'full' ? 63 : s === 'mini' ? 17 : 30;
  const rails = s !== 'mini';
  const top = rails ? 3 : 0;
  const rows: Record<string, number> = {};
  ROWS_TOP.forEach((r, i) => (rows[r] = top + i));
  ROWS_BOTTOM.forEach((r, i) => (rows[r] = top + 7 + i));
  const holes: HoleDef[] = [];
  const strips: StripDef[] = [];
  for (let c = 1; c <= cols; c++) {
    strips.push({ id: `${c}a`, label: `column ${c} (a–e)`, kind: 'column' });
    strips.push({ id: `${c}f`, label: `column ${c} (f–j)`, kind: 'column' });
    for (const r of ROWS_TOP) holes.push({ dx: c, dy: rows[r]!, name: `${r}${c}`, strip: `${c}a` });
    for (const r of ROWS_BOTTOM) holes.push({ dx: c, dy: rows[r]!, name: `${r}${c}`, strip: `${c}f` });
  }
  let railRows: BoardLayout['railRows'] = null;
  if (rails) {
    railRows = { 'top+': 0, 'top-': 1, 'bot+': top + 13, 'bot-': top + 14 };
    const groups = s === 'full' ? 10 : 5;
    const first = s === 'full' ? 3 : 2;
    const names: Record<string, string> = {
      'top+': 'top + rail',
      'top-': 'top − rail',
      'bot+': 'bottom + rail',
      'bot-': 'bottom − rail',
    };
    for (const rail of ['top+', 'top-', 'bot+', 'bot-'] as const) {
      const halves = split && s === 'full' ? ['L', 'R'] : [''];
      for (const h of halves) {
        const side = h === 'L' ? ' (left half)' : h === 'R' ? ' (right half)' : '';
        strips.push({ id: `${rail}${h}`, label: names[rail]! + side, kind: 'rail', rail });
      }
      let n = 0;
      for (let g = 0; g < groups; g++) {
        for (let k = 0; k < 5; k++) {
          const half = split && s === 'full' ? (g < groups / 2 ? 'L' : 'R') : '';
          holes.push({
            dx: first + g * 6 + k,
            dy: railRows[rail],
            name: `${rail}${++n}`,
            strip: `${rail}${half}`,
          });
        }
      }
    }
  }
  const height = rails ? top + 15 : 12;
  const layout: BoardLayout = {
    size: s,
    cols,
    rails,
    holes,
    strips,
    body: { x: -0.5, y: -0.5, w: cols + 2, h: height },
    rows,
    railRows,
  };
  layoutCache.set(key, layout);
  return layout;
}

/** The layout for a breadboard part instance. */
export function layoutOf(part: PartInstance): BoardLayout {
  return boardLayout(part.props.size, part.props.split === true);
}

export interface PlacedHole {
  x: number;
  y: number;
  name: string;
  /** Globally unique strip id: `bb1:12a`. */
  strip: string;
}

/** Every hole of a placed breadboard, on the bench. */
export function holesOf(part: PartInstance): PlacedHole[] {
  return layoutOf(part).holes.map((h) => {
    const [dx, dy] = rotate(h.dx, h.dy, part.rot);
    return { x: part.x + dx, y: part.y + dy, name: h.name, strip: `${part.id}:${h.strip}` };
  });
}

/** True when a point lies inside a rectangle (edges included). */
export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}
