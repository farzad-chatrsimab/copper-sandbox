/** The metal under the holes of a breadboard. */
import { layoutOf, pointKey, rotate, type Netlist, type PartInstance } from '../../engine';
import type { BoardLayout, HoleDef } from '../../engine/geometry';
import { SLOT } from '../../styles/palette';
import { ampsText, netVolts, type LiveFrame } from '../bench/live';
import { voltsText } from '../bench/readings';
import { clamp, still, way, type CloseUp, type Inside, type Pen } from './stage';

const { VOID, INK, SLATE, STEEL, FOG, BONE, BRICK, SKY } = SLOT;

/** One strip of metal, and what is plugged into it. */
export interface Strip {
  /** "column 12 (a–e)", "top + rail". */
  label: string;
  rail: string;
  holes: readonly HoleDef[];
  /** Its voltage (NaN when that means nothing). */
  volts: number;
  /** The holes with something in them, and the amps that come in there. */
  used: readonly { hole: HoleDef; amps: number }[];
  /** Amps along the metal from each of those to the next. */
  along: readonly number[];
}

/** All the strips of a breadboard, with what runs through them right now. */
export function stripsOf(board: PartInstance, nl: Netlist | undefined, live: LiveFrame | null): Strip[] {
  const layout = layoutOf(board);
  const holes = new Map<string, HoleDef[]>();
  for (const h of layout.holes) {
    const list = holes.get(h.strip);
    if (list) list.push(h);
    else holes.set(h.strip, [h]);
  }
  return layout.strips.map((strip): Strip => {
    const all = holes.get(strip.id) ?? [];
    const ref = `${board.id}:${strip.id}`;
    const net = nl?.stripNet.get(ref);
    const bare: Strip = {
      label: strip.label,
      rail: strip.rail ?? '',
      holes: all,
      volts: NaN,
      used: [],
      along: [],
    };
    if (!nl || net === undefined) return bare;
    const plugged = all.filter((h) => {
      const [dx, dy] = rotate(h.dx, h.dy, board.rot);
      return nl.pointNet.has(pointKey(board.x + dx, board.y + dy));
    });
    const amps = live?.netlist === nl ? live.edges[net] : null;
    const along: number[] = [];
    nl.nets[net]!.edges.forEach((e, k) => {
      if (e.kind === 'strip' && e.ref === ref) along.push(amps?.[k] ?? 0);
    });
    return {
      ...bare,
      volts: live ? netVolts(live, net) : NaN,
      used: plugged.map((hole, k) => ({ hole, amps: (along[k] ?? 0) - (along[k - 1] ?? 0) })),
      along,
    };
  });
}

/** The strip to look at from the side: the one with the most in it, a short one if possible. */
function chosen(strips: readonly Strip[]): Strip | null {
  let best: Strip | null = null;
  const score = (s: Strip): number => s.used.length + (s.rail ? 0 : 100);
  for (const s of strips) if (s.used.length && (!best || score(s) > score(best))) best = s;
  return best ?? strips[0] ?? null;
}

/** Five of its holes: the ones with something in them, and others to fill up. */
function five(s: Strip): readonly HoleDef[] {
  if (s.holes.length <= 5) return s.holes;
  const used = new Set(s.used.slice(0, 5).map((u) => u.hole));
  const from = s.holes.indexOf([...used][0] ?? s.holes[0]!);
  for (let k = Math.max(0, Math.min(from, s.holes.length - 5)); used.size < 5; k++) used.add(s.holes[k]!);
  return s.holes.filter((h) => used.has(h));
}

const named = (s: Strip): string => s.label[0]!.toUpperCase() + s.label.slice(1);

export const breadboard: CloseUp = {
  title: 'Springs of metal under every hole',
  about: (s) =>
    `Under every short column of five holes lies one strip of springy metal. Push a leg in, and the strip grips it. So whatever is in the same column is joined, as if by a wire. Across the gap in the middle nothing is.${
      s.part.props.size === 'mini' ? '' : ' The two long rails at each edge are strips as well.'
    }`,
  now(s) {
    const strip = chosen(s.strips);
    const inUse = s.strips.filter((x) => x.used.length).length;
    if (!strip || !inUse) return 'Nothing is plugged in yet.';
    const n = strip.used.length;
    const things = n === 1 ? 'one hole in use' : `${n} holes in use`;
    if (!s.on || !Number.isFinite(strip.volts)) return `${named(strip)} has ${things}. The power is off.`;
    const through = strip.used.reduce((sum, u) => sum + Math.max(0, u.amps), 0);
    return `${named(strip)} is at ${voltsText(strip.volts)}, all of it. ${
      still(through) ? 'No current goes through it.' : `${ampsText(through)} go through it.`
    }`;
  },
  signs: ['electron'],
  draw(p, s) {
    const strip = chosen(s.strips);
    if (strip) side(p, s, strip);
    map(p, s, strip);
  },
};

/** A strip from the side, with the legs that are in it. */
function side(p: Pen, s: Inside, strip: Strip): void {
  const known = s.on && Number.isFinite(strip.volts);
  const hue = known ? s.tint(strip.volts) : STEEL;
  const holes = five(strip);
  const at = (h: HoleDef): number => 32 + 24 * holes.indexOf(h);
  const used = strip.used.filter((u) => holes.includes(u.hole));
  // The plastic, with a funnel over every hole.
  p.rect(14, 11, 132, 33, BONE, 0.85);
  p.rect(14, 42, 132, 2, STEEL);
  p.rect(20, 35, 120, 7, VOID);
  for (const h of holes) {
    const x = at(h);
    p.rect(x - 5, 11, 11, 1, VOID);
    p.rect(x - 4, 12, 9, 2, VOID);
    p.rect(x - 6, 14, 13, 22, VOID);
  }
  // The metal: a strip along the bottom, and two springy fingers for every hole.
  p.wire(way(22, 38, 138, 38), hue);
  for (const h of holes) {
    const x = at(h);
    const full = used.some((u) => u.hole === h);
    for (let y = 16; y < 36; y++) {
      // They touch at rest; a leg pushes them apart.
      const t = (y - 23) / 13;
      const wide = (full ? 2 : 0) + Math.round(3 * clamp(t * t * 1.2));
      p.rect(x - wide - 2, y, 2, 1, FOG);
      p.rect(x + wide + 1, y, 2, 1, FOG);
    }
  }
  for (const u of used) p.wire(way(at(u.hole), 0, at(u.hole), 34), hue, 3);
  used.forEach((u, k) => {
    p.stream(`in${k}`, way(at(u.hole), 0, at(u.hole), 38), known ? u.amps : 0, { wobble: 0.5 });
    const next = used[k + 1];
    if (next) p.stream(`on${k}`, way(at(u.hole), 38, at(next.hole), 38), known ? (strip.along[k] ?? 0) : 0);
  });
  for (const h of holes)
    p.say(strip.rail ? h.name.replace(/^\D*/, '') : h.name[0]!, at(h) + 1, 46, FOG, 'center');
  if (known) p.say(voltsText(strip.volts), 2, 2, hue === STEEL ? FOG : hue);
}

/** Where the rows of holes are on the map: the rails, a to e, f to j, and the rails again. */
function rowsOf(layout: BoardLayout): (dy: number) => [y: number, h: number] {
  const { rows, railRows } = layout;
  if (!railRows) return (dy) => (dy === rows.a ? [4, 10] : [17, 10]);
  return (dy) => {
    if (dy === railRows['top+']) return [0, 1];
    if (dy === railRows['top-']) return [2, 1];
    if (dy === railRows['bot+']) return [28, 1];
    if (dy === railRows['bot-']) return [30, 1];
    return dy === rows.a ? [6, 8] : [17, 8];
  };
}

/** All of the metal, seen through the plastic from above. */
function map(p: Pen, s: Inside, strip: Strip | null): void {
  const layout = layoutOf(s.part);
  const step = 154 / (layout.cols + 1);
  const wide = Math.max(1, Math.floor(step) - 1);
  const place = rowsOf(layout);
  p.rect(1, 53, 158, 35, SLATE);
  p.rect(2, 54, 156, 33, INK);
  for (const one of s.strips) {
    const [first, last] = [one.holes[0]!, one.holes.at(-1)!];
    const lit = one.used.length > 0;
    const known = lit && s.on && Number.isFinite(one.volts);
    const plain = one.rail ? (one.rail.endsWith('+') ? BRICK : SKY) : STEEL;
    const slot = known ? s.tint(one.volts) : lit ? FOG : plain;
    const x = Math.round(3 + (first.dx - 0.5) * step);
    const [row, h] = place(first.dy);
    const y = 55 + row;
    const w = one.rail ? Math.round((last.dx - first.dx + 0.8) * step) : wide;
    p.rect(x, y, w, h, slot, lit ? 1 : 0.35);
    if (one !== strip || !lit) continue;
    // The one that is shown from the side.
    const blink = 0.55 + 0.45 * Math.sin(p.m.clock * 5);
    for (const by of [y - 1, y + h]) p.rect(x - 1, by, w + 2, 1, BONE, blink);
    for (const bx of [x - 1, x + w]) p.rect(bx, y, 1, h, BONE, blink);
  }
}
