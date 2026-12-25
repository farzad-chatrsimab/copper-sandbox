/**
 * Draws up a schematic from a netlist: where every symbol stands and how the lines between
 * them run. Pure geometry, in cells of 8 art pixels; `draw.ts` puts it on the screen.
 *
 * Each net is one level line, high voltages at the top; symbols stand upright between the lines
 * they are connected to. Every upright line has an `x` of its own and every level line keeps
 * clear of the symbols, so lines of different nets can only cross, never touch, and what the
 * drawing connects is what the circuit connects (tests check exactly that).
 */
import type { Netlist, Pt, Rect } from '../../engine';
import { arrange, type Item, type Stance } from './arrange';
import { heights } from './rank';
import { Rows } from './rows';
import { unitsOf, type Side, type Unit } from './units';

export interface PinSpot {
  /** Where it leaves the body. */
  x: number;
  y: number;
  side: Side;
  /** Net in the netlist, or −1 when nothing else is connected. */
  net: number;
}

/** A symbol on the sheet. */
export interface Placed {
  unit: Unit;
  /** Its middle line, the top of its body and how tall that is. */
  x: number;
  y: number;
  h: number;
  /** Upside down; left and right swapped; an op-amp with its − input on top. */
  flip: boolean;
  mirror: boolean;
  swap: boolean;
  pins: PinSpot[];
  /** Where its name goes (null: inside it). */
  label: { x: number; y: number; align: 'left' | 'right' } | null;
}

/** Everything drawn for one net. */
export interface NetLine {
  net: number;
  points: Pt[];
  edges: { a: number; b: number }[];
  pins: { unit: number; pin: number; point: number }[];
  /** Where three or more lines meet. */
  dots: Pt[];
  /** Where its voltage goes: the text starts here, and stands on this line. */
  tag: Pt;
}

export interface Sheet {
  units: Placed[];
  lines: NetLine[];
  /** Where the upright line of one net crosses the level line of another. */
  crossings: { at: Pt; over: number }[];
  bounds: Rect;
}

/** Between columns, between level lines, and between a line and a body (cells). */
const COLUMNS = 1;
const LINES = 2;
const CLEAR = 1;
/** Between two separate circuits on one sheet. */
const APART = 4;
/** Room a voltage needs next to a line. */
const TAG = 3.5;

/** Side pins of one symbol on one net and one side: they share an upright line. */
interface Group {
  item: number;
  net: number;
  side: 'left' | 'right';
  pins: number[];
  /** Goes round the body: from a pin at its top or its bottom whose line is on the other side. */
  round: 'over' | 'under' | null;
  /** How far from the body the upright line is (cells). */
  out: number;
}

/** Equal keys mean equal drawings: what a drawing depends on, as text. */
export function sheetKey(nl: Netlist, room: (unit: Unit) => number): string {
  return unitsOf(nl)
    .map(
      (u) =>
        `${u.id} ${u.shape} ${u.pins.map((p) => nl.parts[u.part]!.legs[p.legs[0]!]!.net).join()} ${room(u)}`,
    )
    .join('|');
}

/** @param room How wide the name of a symbol is (cells). */
export function layoutSheet(nl: Netlist, room: (unit: Unit) => number = () => 3): Sheet {
  const units = unitsOf(nl);
  // How many pins each net has on this sheet; a line needs two.
  const pins = new Array<number>(nl.nets.length).fill(0);
  const netOf = (u: Unit, pin: number): number => nl.parts[u.part]!.legs[u.pins[pin]!.legs[0]!]?.net ?? -1;
  for (const u of units)
    u.pins.forEach((_, k) => {
      const t = netOf(u, k);
      if (t >= 0) pins[t]!++;
    });

  // Separate circuits are drawn next to each other.
  const group = units.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
  const first = new Map<string, number>();
  units.forEach((u, i) => {
    const join = (key: string): void => {
      const other = first.get(key);
      if (other === undefined) first.set(key, i);
      else group[find(i)] = find(other);
    };
    join(`part ${u.part}`);
    u.pins.forEach((_, k) => join(`net ${netOf(u, k)}`));
  });
  const circuits = new Map<number, Unit[]>();
  units.forEach((u, i) => {
    const g = find(i);
    circuits.set(g, [...(circuits.get(g) ?? []), u]);
  });

  const sheets = [...circuits.values()].map((list) => {
    const local = new Map<number, number>();
    const items = list.map((unit): Item => {
      const nets = unit.pins.map((_, k) => {
        const t = netOf(unit, k);
        if (t < 0 || pins[t]! < 2) return -1;
        if (!local.has(t)) local.set(t, local.size);
        return local.get(t)!;
      });
      return {
        unit,
        nets,
        up: unit.pins.findIndex((p) => p.side === 'up'),
        down: unit.pins.findIndex((p) => p.side === 'down'),
        sides: unit.pins.flatMap((p, k) => (p.side === 'left' || p.side === 'right' ? [k] : [])),
      };
    });
    const names = [...local.keys()];
    const height = heights(list, names.length, (u, pin) => items[u]!.nets[pin]!);
    const { plan, stances } = arrange(items, height);
    return measure(items, stances, plan.ord, names, room);
  });
  return pack(sheets);
}

function measure(
  items: Item[],
  stances: Stance[],
  ord: number[],
  names: number[],
  room: (unit: Unit) => number,
): Sheet {
  /** How far a side pin is below the top of the body (not for boxes: theirs move). */
  const pinY = (i: number, pin: number): number => {
    const { unit } = items[i]!;
    const { flip, swap } = stances[i]!;
    return flip || (swap && pin < 2) ? unit.h - unit.pins[pin]!.y : unit.pins[pin]!.y;
  };

  // ---------------------------------------------------------------- upright lines beside the bodies
  const groups: Group[] = [];
  const over = items.map(() => false);
  const under = items.map(() => false);
  items.forEach((it, i) => {
    const s = stances[i]!;
    const mine: Group[] = [];
    for (const pin of it.sides) {
      const net = it.nets[pin]!;
      if (net < 0) continue;
      const same = mine.find((g) => g.net === net && g.side === s.side[pin]);
      if (same) same.pins.push(pin);
      else mine.push({ item: i, net, side: s.side[pin]!, pins: [pin], round: null, out: 0 });
    }
    const [top, bottom] = s.flip ? [it.down, it.up] : [it.up, it.down];
    const wrap = (pin: number, round: 'over' | 'under'): void => {
      const left = mine.filter((g) => g.side === 'left').length;
      const side = left > mine.length - left ? 'right' : 'left';
      mine.push({ item: i, net: it.nets[pin]!, side, pins: [pin], round, out: 0 });
      (round === 'over' ? over : under)[i] = true;
    };
    if (top >= 0 && it.nets[top]! >= 0 && ord[it.nets[top]!]! > s.gap) wrap(top, 'over');
    if (bottom >= 0 && it.nets[bottom]! >= 0 && ord[it.nets[bottom]!]! < s.gap) wrap(bottom, 'under');
    // Side pins of a box are in the order of their lines, so that these can run straight in.
    if (it.unit.box) for (const g of mine) g.pins.sort((p, q) => p - q);
    for (const side of ['left', 'right'] as const) {
      const start = (g: Group): number =>
        g.round === 'over' ? -1 : g.round === 'under' ? 99 : it.unit.box ? ord[g.net]! : pinY(i, g.pins[0]!);
      // What goes up is closest to the body when it starts high, what goes down when it starts low.
      const up = mine.filter((g) => g.side === side && !g.round && ord[g.net]! < s.gap);
      const down = mine.filter((g) => g.side === side && !g.round && ord[g.net]! > s.gap);
      const round = mine.filter((g) => g.side === side && g.round);
      up.sort((p, q) => start(p) - start(q));
      down.sort((p, q) => start(q) - start(p));
      [...up, ...down, ...round].forEach((g, k) => (g.out = k + 1));
    }
    groups.push(...mine);
  });

  // ---------------------------------------------------------------- across
  const reach = (i: number, side: 'left' | 'right'): number =>
    groups.reduce((n, g) => (g.item === i && g.side === side ? Math.max(n, g.out) : n), 0);
  /** Symbols that have their name inside them, or none. */
  const inside = new Set(['box', 'amp', 'bridge', 'flag', 'ground']);
  const labels = items.map((it, i): 'left' | 'right' | null => {
    if (inside.has(it.unit.shape)) return null;
    // Beside the body, where no line comes in.
    return groups.some((g) => g.item === i && g.side === 'right' && !g.round) ? 'left' : 'right';
  });
  const left = items.map(
    (it, i) => it.unit.hw + reach(i, 'left') + (labels[i] === 'left' ? 0.5 + room(it.unit) : 0),
  );
  const right = items.map(
    (it, i) => it.unit.hw + reach(i, 'right') + (labels[i] === 'right' ? 0.5 + room(it.unit) : 0),
  );
  const columns = Math.max(...stances.map((s) => s.col)) + 1;
  const xs: number[] = [];
  for (let c = 0, x = 0; c < columns; c++) {
    const here = items.flatMap((_, i) => (stances[i]!.col === c ? [i] : []));
    x = Math.ceil(x + Math.max(...here.map((i) => left[i]!)));
    xs.push(x);
    x += Math.max(...here.map((i) => right[i]!)) + COLUMNS;
  }
  const X = (i: number): number => xs[stances[i]!.col]!;
  const riser = (g: Group): number => {
    const d = items[g.item]!.unit.hw + g.out;
    return X(g.item) + (g.side === 'left' ? -d : d);
  };

  // ---------------------------------------------------------------- who meets which line
  interface Meeting {
    item: number;
    x: number;
    group: Group | null;
  }
  const meets: Meeting[][] = names.map(() => []);
  items.forEach((it, i) => {
    for (const pin of [it.up, it.down]) {
      if (pin < 0 || it.nets[pin]! < 0) continue;
      if (groups.some((g) => g.item === i && g.round && g.pins[0] === pin)) continue;
      meets[it.nets[pin]!]!.push({ item: i, x: X(i), group: null });
    }
  });
  for (const g of groups) meets[g.net]!.push({ item: g.item, x: riser(g), group: g });

  /** From where to where a line runs; one that may run straight into a pin goes on to its body. */
  const extent = names.map((_, t): [number, number] => {
    const at = meets[t]!.flatMap((m) => {
      if (!m.group || m.group.round) return [m.x];
      const { hw } = items[m.item]!.unit;
      return [m.x, X(m.item) + (m.group.side === 'left' ? -hw : hw)];
    });
    return [Math.min(...at), Math.max(...at)];
  });

  // ---------------------------------------------------------------- down
  /** Lines that could run straight into a side pin: everything else on them is on that side. */
  const straight = groups.filter((g) => {
    if (g.round) return false;
    const edge = X(g.item) + (g.side === 'left' ? -1 : 1) * items[g.item]!.unit.hw;
    return meets[g.net]!.every(
      (m) =>
        m.group === g ||
        (g.side === 'left' ? m.x < edge && m.item !== g.item : m.x > edge && m.item !== g.item),
    );
  });

  interface Vars {
    rows: Rows;
    line: number[];
    top: number[];
    bottom: number[];
    pin: Map<string, number>;
  }
  const build = (direct: ReadonlySet<Group>): Vars => {
    const rows = new Rows();
    const line = names.map(() => rows.add());
    const top = items.map(() => rows.add());
    const bottom = items.map(() => rows.add());
    const pin = new Map<string, number>();
    items.forEach((it, i) => {
      const { unit } = it;
      const s = stances[i]!;
      if (!unit.box) {
        rows.tie(top[i]!, bottom[i]!, unit.h);
        for (const k of it.sides) {
          const v = rows.add();
          rows.tie(top[i]!, v, pinY(i, k));
          pin.set(`${i} ${k}`, v);
        }
        return;
      }
      rows.rule(top[i]!, bottom[i]!, unit.h);
      for (const side of ['left', 'right'] as const) {
        const here = it.sides.filter((k) => s.side[k] === side);
        // In the order of their lines, the ones that lead nowhere last.
        const place = (k: number): number =>
          (it.nets[k]! < 0 ? 1e6 : ord[it.nets[k]!]!) + unit.pins[k]!.y * 1e-3;
        here.sort((p, q) => place(p) - place(q));
        const pitch = here.length > 4 ? 1 : 1.5;
        let last = top[i]!;
        // (Room for the name of the box at the top, under that of its upper pin.)
        let gap = it.up >= 0 ? 3 : 2.5;
        for (const k of here) {
          const v = rows.add();
          pin.set(`${i} ${k}`, v);
          rows.rule(last, v, gap);
          last = v;
          gap = pitch;
        }
        // (And for the name of its lower pin at the bottom.)
        rows.rule(last, bottom[i]!, here.length ? (it.down >= 0 ? 1.75 : 1) : 3.5);
      }
    });
    // Lines above each other.
    for (let p = 0; p < names.length; p++)
      for (let q = 0; q < names.length; q++) {
        if (ord[p]! >= ord[q]!) continue;
        const [a, b] = extent[p]!;
        const [c, d] = extent[q]!;
        if (a <= d + 0.5 && c <= b + 0.5) rows.rule(line[p]!, line[q]!, LINES);
      }
    // Lines and the symbols they pass, or end at.
    items.forEach((_, i) => {
      const s = stances[i]!;
      const a = X(i) - left[i]! - 0.5;
      const b = X(i) + right[i]! + 0.5;
      names.forEach((__, t) => {
        const [c, d] = extent[t]!;
        if (c > b || d < a) return;
        if ([...direct].some((g) => g.item === i && g.net === t)) return;
        if (ord[t]! < s.gap) rows.rule(line[t]!, top[i]!, CLEAR + (over[i] ? 1 : 0));
        else rows.rule(bottom[i]!, line[t]!, CLEAR + (under[i] ? 1 : 0));
      });
    });
    // Symbols on top of each other.
    for (let c = 0; c < columns; c++) {
      const here = items
        .flatMap((_, i) => (stances[i]!.col === c ? [i] : []))
        .sort((p, q) => stances[p]!.lo - stances[q]!.lo || stances[p]!.hi - stances[q]!.hi);
      for (let k = 1; k < here.length; k++) {
        const [i, j] = [here[k - 1]!, here[k]!];
        rows.rule(bottom[i]!, top[j]!, 2 * CLEAR + (under[i] ? 1 : 0) + (over[j] ? 1 : 0));
      }
    }
    for (const g of direct) rows.tie(line[g.net]!, pin.get(`${g.item} ${g.pins[0]!}`)!, 0);
    return { rows, line, top, bottom, pin };
  };

  const tall = (y: readonly number[]): number => Math.max(...y) - Math.min(...y);
  /** Whether two upright lines of different nets are in the same spot. */
  const clash = ({ line, pin }: Vars, y: readonly number[]): boolean => {
    const spans = groups.flatMap((g) => {
      if (g.round) return [];
      const ys = [y[line[g.net]!]!, ...g.pins.map((k) => y[pin.get(`${g.item} ${k}`)!]!)];
      return [{ net: g.net, x: riser(g), y0: Math.min(...ys), y1: Math.max(...ys) }];
    });
    return spans.some((p, k) =>
      spans.some((q, n) => n > k && p.net !== q.net && p.x === q.x && p.y0 < q.y1 + 0.5 && q.y0 < p.y1 + 0.5),
    );
  };
  const direct = new Set<Group>();
  let vars = build(direct);
  let y = vars.rows.solve()!;
  // Bases and gates first, then the boxes: a line that runs straight in reads best.
  straight.sort((p, q) => Number(items[p.item]!.unit.box) - Number(items[q.item]!.unit.box));
  /** Make lines run straight in: all of these at once, or as many of them as possible. */
  const straighten = (list: readonly Group[]): void => {
    if (!list.length) return;
    for (const g of list) direct.add(g);
    const next = build(direct);
    const at = next.rows.solve();
    if (at && tall(at) <= tall(y) + 3 && !clash(next, at)) {
      vars = next;
      y = at;
      return;
    }
    for (const g of list) direct.delete(g);
    if (list.length < 2) return;
    straighten(list.slice(0, list.length >> 1));
    straighten(list.slice(list.length >> 1));
  };
  straighten(straight);

  // ---------------------------------------------------------------- the drawing
  const spot = (i: number, k: number): PinSpot => {
    const it = items[i]!;
    const s = stances[i]!;
    const net = it.nets[k]! < 0 ? -1 : names[it.nets[k]!]!;
    if (k === it.up || k === it.down) {
      const top = (k === it.up) !== s.flip;
      return { x: X(i), y: y[(top ? vars.top : vars.bottom)[i]!]!, side: top ? 'up' : 'down', net };
    }
    const side = s.side[k]!;
    const x = X(i) + (side === 'left' ? -it.unit.hw : it.unit.hw);
    return { x, y: y[vars.pin.get(`${i} ${k}`)!]!, side, net };
  };
  const units = items.map((it, i): Placed => {
    const top = y[vars.top[i]!]!;
    const h = y[vars.bottom[i]!]! - top;
    const side = labels[i]!;
    const d = it.unit.hw + (side === 'left' ? reach(i, 'left') : reach(i, 'right')) + 0.5;
    return {
      unit: it.unit,
      x: X(i),
      y: top,
      h,
      flip: stances[i]!.flip,
      mirror: stances[i]!.mirror,
      swap: stances[i]!.swap,
      pins: it.unit.pins.map((_, k) => spot(i, k)),
      label: side && {
        x: X(i) + (side === 'left' ? -d : d),
        y: top + h / 2,
        align: side === 'left' ? 'right' : 'left',
      },
    };
  });

  const lines = names.map((net, t): NetLine => {
    const level = y[vars.line[t]!]!;
    const pieces: [Pt, Pt][] = [];
    const along: number[] = [];
    const ends: { unit: number; pin: number; at: Pt }[] = [];
    items.forEach((it, i) => {
      for (const pin of [it.up, it.down]) {
        if (pin < 0 || it.nets[pin] !== t) continue;
        const p = units[i]!.pins[pin]!;
        ends.push({ unit: i, pin, at: [p.x, p.y] });
        if (groups.some((g) => g.item === i && g.round && g.pins[0] === pin)) continue;
        pieces.push([
          [p.x, p.y],
          [p.x, level],
        ]);
        along.push(p.x);
      }
    });
    for (const g of groups) {
      if (g.net !== t) continue;
      const x = riser(g);
      if (g.round) {
        const p = units[g.item]!.pins[g.pins[0]!]!;
        const lead = p.y + (g.round === 'over' ? -1 : 1);
        pieces.push(
          [
            [p.x, p.y],
            [p.x, lead],
          ],
          [
            [p.x, lead],
            [x, lead],
          ],
          [
            [x, lead],
            [x, level],
          ],
        );
        along.push(x);
        continue;
      }
      const spots = g.pins.map((pin) => {
        const p = units[g.item]!.pins[pin]!;
        ends.push({ unit: g.item, pin, at: [p.x, p.y] });
        return p;
      });
      if (direct.has(g)) {
        along.push(spots[0]!.x);
        if (g.pins.length < 2) continue;
      }
      for (const p of spots)
        if (p.y !== level || !direct.has(g))
          pieces.push([
            [p.x, p.y],
            [x, p.y],
          ]);
      const ys = [level, ...spots.map((p) => p.y)];
      pieces.push([
        [x, Math.min(...ys)],
        [x, Math.max(...ys)],
      ]);
      along.push(x);
    }
    pieces.push([
      [Math.min(...along), level],
      [Math.max(...along), level],
    ]);
    return { net, ...joinUp(pieces, ends), tag: [0, 0] };
  });

  placeTags(
    units,
    lines,
    names.map((_, t) => y[vars.line[t]!]!),
    room,
  );
  return { units, lines, crossings: [], bounds: boundsOf(units, lines, items, left, right) };
}

/** Find a spot for every voltage where it covers nothing: over its line, else beside or under it. */
function placeTags(units: Placed[], lines: NetLine[], levels: number[], room: (unit: Unit) => number): void {
  const taken: Rect[] = units.flatMap((u) => {
    const body = { x: u.x - u.unit.hw, y: u.y, w: 2 * u.unit.hw, h: u.h };
    if (!u.label) return [body];
    const w = room(u.unit);
    return [body, { x: u.label.align === 'left' ? u.label.x : u.label.x - w, y: u.label.y - 0.8, w, h: 1.6 }];
  });
  for (const l of lines)
    for (const { a, b } of l.edges) {
      const [p, q] = [l.points[a]!, l.points[b]!];
      const thin = 0.12;
      taken.push({
        x: Math.min(p[0], q[0]) - thin,
        y: Math.min(p[1], q[1]) - thin,
        w: Math.abs(p[0] - q[0]) + 2 * thin,
        h: Math.abs(p[1] - q[1]) + 2 * thin,
      });
    }
  const covers = (x: number, y: number): number =>
    taken.reduce((sum, r) => {
      const w = Math.min(x + TAG, r.x + r.w) - Math.max(x, r.x);
      const h = Math.min(y + 0.7, r.y + r.h) - Math.max(y, r.y);
      return w > 0 && h > 0 ? sum + w * h + 0.05 : sum;
    }, 0);
  lines.forEach((l, t) => {
    const level = levels[t]!;
    const xs = l.points.filter((p) => p[1] === level).map((p) => p[0]);
    const from = Math.min(...xs);
    const to = Math.max(...xs);
    const spots: Pt[] = [];
    // Over the line, from left to right; then past its ends; then under it.
    for (let x = from + 0.5; x <= to + 0.5; x += 0.5) spots.push([x, level]);
    spots.push([from - TAG - 0.25, level]);
    for (let x = from + 0.5; x <= to + 0.5; x += 0.5) spots.push([x, level + 1.25]);
    let best = spots[0]!;
    let least = Infinity;
    for (const spot of spots) {
      const c = covers(spot[0], spot[1] - 1);
      if (c >= least - 1e-9) continue;
      least = c;
      best = spot;
      if (!c) break;
    }
    l.tag = best;
    taken.push({ x: best[0], y: best[1] - 1, w: TAG, h: 0.7 });
  });
}

/** Lines cut up at every point where they meet, with what is joined to what. */
function joinUp(
  pieces: [Pt, Pt][],
  ends: { unit: number; pin: number; at: Pt }[],
): Pick<NetLine, 'points' | 'edges' | 'pins' | 'dots'> {
  const real = pieces.filter(([p, q]) => p[0] !== q[0] || p[1] !== q[1]);
  const marks: Pt[] = [...real.flat(), ...ends.map((e) => e.at)];
  // Where a level piece crosses an upright one of the same net they are joined as well.
  for (const [p, q] of real)
    for (const [r, s] of real)
      if (p[1] === q[1] && r[0] === s[0]) {
        const inside = (v: number, a: number, b: number): boolean =>
          v >= Math.min(a, b) && v <= Math.max(a, b);
        if (inside(r[0], p[0], q[0]) && inside(p[1], r[1], s[1])) marks.push([r[0], p[1]]);
      }
  const points: Pt[] = [];
  const index = new Map<string, number>();
  const at = (p: Pt): number => {
    const key = p.join();
    let k = index.get(key);
    if (k === undefined) {
      k = points.push(p) - 1;
      index.set(key, k);
    }
    return k;
  };
  const edges = new Map<string, { a: number; b: number }>();
  for (const [p, q] of real) {
    const axis = p[0] === q[0] ? 1 : 0;
    const lo = Math.min(p[axis], q[axis]);
    const hi = Math.max(p[axis], q[axis]);
    const on = marks
      .filter((m) => m[1 - axis] === p[1 - axis] && m[axis]! >= lo && m[axis]! <= hi)
      .sort((m, n) => m[axis]! - n[axis]!);
    for (let k = 1; k < on.length; k++) {
      const a = at(on[k - 1]!);
      const b = at(on[k]!);
      if (a !== b) edges.set(`${Math.min(a, b)} ${Math.max(a, b)}`, { a, b });
    }
  }
  const degree = new Map<number, number>();
  for (const { a, b } of edges.values()) for (const k of [a, b]) degree.set(k, (degree.get(k) ?? 0) + 1);
  return {
    pins: ends.map((e) => ({ unit: e.unit, pin: e.pin, point: at(e.at) })),
    points,
    edges: [...edges.values()],
    dots: points.filter((_, k) => (degree.get(k) ?? 0) > 2),
  };
}

function boundsOf(units: Placed[], lines: NetLine[], items: Item[], left: number[], right: number[]): Rect {
  const xs = [
    ...units.flatMap((u, i) => [u.x - left[i]!, u.x + right[i]!]),
    ...lines.flatMap((l) => [...l.points.map((p) => p[0]), l.tag[0], l.tag[0] + TAG]),
  ];
  const ys = [
    ...units.flatMap((u, i) => {
      // (A loose end has a little ring.)
      const loose = items[i]!.nets.some((t) => t < 0) ? 0.5 : 0;
      return [u.y - loose, u.y + u.h + loose];
    }),
    ...lines.flatMap((l) => l.points.map((p) => p[1])),
    ...lines.map((l) => l.tag[1] - 1),
  ];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Separate circuits next to each other, in rows that make a sheet of a pleasant shape. */
function pack(sheets: Sheet[]): Sheet {
  const out: Sheet = { units: [], lines: [], crossings: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
  if (!sheets.length) return out;
  const area = sheets.reduce((s, { bounds: b }) => s + (b.w + APART) * (b.h + APART), 0);
  const wide = Math.max(Math.sqrt(area * 2.2), ...sheets.map((s) => s.bounds.w));
  let x = 0;
  let y = 0;
  /** How far the sheet reaches to the right, and down. */
  let W = 0;
  let H = 0;
  for (const s of sheets) {
    const b = s.bounds;
    if (x > 0 && x + b.w > wide) {
      x = 0;
      y = Math.ceil(H) + APART;
    }
    const dx = Math.ceil(x - b.x);
    const dy = Math.ceil(y - b.y);
    const base = out.units.length;
    const move = ([px, py]: Pt): Pt => [px + dx, py + dy];
    out.units.push(
      ...s.units.map((u) => ({
        ...u,
        x: u.x + dx,
        y: u.y + dy,
        pins: u.pins.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
        label: u.label && { ...u.label, x: u.label.x + dx, y: u.label.y + dy },
      })),
    );
    out.lines.push(
      ...s.lines.map((l) => ({
        ...l,
        points: l.points.map(move),
        dots: l.dots.map(move),
        tag: move(l.tag),
        pins: l.pins.map((p) => ({ ...p, unit: p.unit + base })),
      })),
    );
    W = Math.max(W, b.x + dx + b.w);
    H = Math.max(H, b.y + dy + b.h);
    x = Math.ceil(b.x + dx + b.w) + APART;
  }
  out.crossings = crossingsOf(out.lines);
  out.bounds = { x: 0, y: 0, w: W, h: H };
  return out;
}

function crossingsOf(lines: readonly NetLine[]): Sheet['crossings'] {
  const pieces = lines.flatMap((l) =>
    l.edges.map((e) => {
      const [p, q] = [l.points[e.a]!, l.points[e.b]!];
      return { net: l.net, flat: p[1] === q[1], p, q };
    }),
  );
  const inside = (v: number, a: number, b: number): boolean => v > Math.min(a, b) && v < Math.max(a, b);
  return pieces.flatMap((v) =>
    v.flat
      ? []
      : pieces.flatMap((h) =>
          h.flat && h.net !== v.net && inside(v.p[0], h.p[0], h.q[0]) && inside(h.p[1], v.p[1], v.q[1])
            ? [{ at: [v.p[0], h.p[1]] as Pt, over: v.net }]
            : [],
        ),
  );
}
