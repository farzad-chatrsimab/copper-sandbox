/**
 * Reads a schematic back the way a person would: which lines touch, and which pins they lead to.
 * It knows nothing about how the drawing was made.
 */
import type { Netlist, Pt } from '../../../src/engine';
import type { Sheet } from '../../../src/ui/schematic/layout';

interface Piece {
  net: number;
  a: Pt;
  b: Pt;
}

const EPS = 1e-6;
const within = (v: number, a: number, b: number, by = EPS) =>
  v >= Math.min(a, b) - by && v <= Math.max(a, b) + by;

/** Everything that is wrong with a drawing, in words (nothing, if all is well). */
export function faults(nl: Netlist, sheet: Sheet, room = 3): string[] {
  const out: string[] = [];
  const pieces: Piece[] = sheet.lines.flatMap((l) =>
    l.edges.map((e) => ({ net: l.net, a: l.points[e.a]!, b: l.points[e.b]! })),
  );
  const name = (u: number, k: number) => {
    const { unit } = sheet.units[u]!;
    return `${nl.parts[unit.part]!.label}${unit.sub}.${unit.pins[k]!.name}`;
  };
  for (const p of pieces)
    if (p.a[0] !== p.b[0] && p.a[1] !== p.b[1]) out.push(`a slanted line at ${p.a.join()}`);

  // 1. What touches is joined: follow the lines from pin to pin.
  const group = pieces.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
  const touches = (p: Piece, at: Pt) => within(at[0], p.a[0], p.b[0]) && within(at[1], p.a[1], p.b[1]);
  for (let i = 0; i < pieces.length; i++)
    for (let j = i + 1; j < pieces.length; j++) {
      const p = pieces[i]!;
      const q = pieces[j]!;
      // (Lines that merely cross, with no end on the other, are not joined.)
      if ([q.a, q.b].some((e) => touches(p, e)) || [p.a, p.b].some((e) => touches(q, e)))
        group[find(i)] = find(j);
    }
  const pinsOf = new Map<string, string[]>();
  const wanted = new Map<number, string[]>();
  sheet.units.forEach((u, i) =>
    u.pins.forEach((spot, k) => {
      const here = pieces.findIndex((p) => touches(p, [spot.x, spot.y]));
      const key = here < 0 ? `loose ${i} ${k}` : `${find(here)}`;
      pinsOf.set(key, [...(pinsOf.get(key) ?? []), name(i, k)]);
      const net = nl.parts[u.unit.part]!.legs[u.unit.pins[k]!.legs[0]!]!.net;
      wanted.set(net, [...(wanted.get(net) ?? []), name(i, k)]);
    }),
  );
  const show = (sets: Iterable<string[]>) => [...sets].map((s) => s.sort().join(' ')).sort();
  const drawn = show(pinsOf.values());
  const meant = show(wanted.values());
  for (const s of drawn) if (!meant.includes(s)) out.push(`drawn as joined: ${s}`);
  for (const s of meant) if (!drawn.includes(s)) out.push(`should be joined: ${s}`);

  // 2. Lines of different nets only ever cross.
  for (let i = 0; i < pieces.length; i++)
    for (let j = i + 1; j < pieces.length; j++) {
      const p = pieces[i]!;
      const q = pieces[j]!;
      if (p.net === q.net) continue;
      const near = 0.4;
      const apart =
        !within(q.a[0], p.a[0], p.b[0], near) &&
        !within(q.b[0], p.a[0], p.b[0], near) &&
        !within(p.a[0], q.a[0], q.b[0], near)
          ? true
          : !within(q.a[1], p.a[1], p.b[1], near) &&
            !within(q.b[1], p.a[1], p.b[1], near) &&
            !within(p.a[1], q.a[1], q.b[1], near);
      if (apart) continue;
      const flat = (r: Piece) => r.a[1] === r.b[1];
      if (flat(p) === flat(q)) out.push(`two nets side by side at ${p.a.join()} and ${q.a.join()}`);
      else {
        const [h, v] = flat(p) ? [p, q] : [q, p];
        const x = v.a[0];
        const y = h.a[1];
        const clean =
          Math.min(Math.abs(x - h.a[0]), Math.abs(x - h.b[0])) > near &&
          Math.min(Math.abs(y - v.a[1]), Math.abs(y - v.b[1])) > near;
        // (An end that comes this close looks like a joint.)
        if (!clean && !pieces.some((r) => r !== h && r !== v && r.net === h.net && continues(r, h, [x, y]))) {
          if (!pieces.some((r) => r !== h && r !== v && r.net === v.net && continues(r, v, [x, y])))
            out.push(`an end of one net at a line of another at ${x},${y}`);
        }
      }
    }

  // 3. Nothing runs through a symbol, its name, or another symbol.
  const boxes = sheet.units.flatMap((u, i) => {
    const body = {
      what: name(i, 0),
      unit: i,
      x0: u.x - u.unit.hw,
      x1: u.x + u.unit.hw,
      y0: u.y,
      y1: u.y + u.h,
    };
    if (!u.label) return [body];
    const x0 = u.label.align === 'left' ? u.label.x : u.label.x - room;
    return [
      body,
      {
        what: `the name of ${name(i, 0)}`,
        unit: i,
        x0,
        x1: x0 + room,
        y0: u.label.y - 0.9,
        y1: u.label.y + 0.9,
      },
    ];
  });
  for (const b of boxes)
    for (const p of pieces)
      if (
        Math.max(p.a[0], p.b[0]) > b.x0 + EPS &&
        Math.min(p.a[0], p.b[0]) < b.x1 - EPS &&
        Math.max(p.a[1], p.b[1]) > b.y0 + EPS &&
        Math.min(p.a[1], p.b[1]) < b.y1 - EPS
      )
        out.push(`a line through ${b.what} at ${p.a.join()} to ${p.b.join()}`);
  boxes.forEach((b, i) =>
    boxes.slice(i + 1).forEach((c) => {
      if (b.x0 < c.x1 - EPS && c.x0 < b.x1 - EPS && b.y0 < c.y1 - EPS && c.y0 < b.y1 - EPS)
        out.push(`${b.what} on top of ${c.what}`);
    }),
  );

  // 4. Everything is on the sheet.
  const { x, y, w, h } = sheet.bounds;
  for (const b of boxes)
    if (b.x0 < x - EPS || b.y0 < y - EPS || b.x1 > x + w + EPS || b.y1 > y + h + EPS)
      out.push(`${b.what} is off the sheet`);
  for (const p of pieces)
    for (const e of [p.a, p.b])
      if (!within(e[0], x, x + w) || !within(e[1], y, y + h)) out.push(`a line off the sheet at ${e.join()}`);
  return out;
}

/** Whether `r` carries on straight where `p` ends at a point (so there is no end to be seen). */
function continues(r: Piece, p: Piece, at: Pt): boolean {
  const flat = p.a[1] === p.b[1];
  if ((r.a[1] === r.b[1]) !== flat) return false;
  const end = [p.a, p.b].find((e) => Math.abs(e[0] - at[0]) <= 0.4 && Math.abs(e[1] - at[1]) <= 0.4);
  return !!end && [r.a, r.b].some((e) => e[0] === end[0] && e[1] === end[1]);
}
