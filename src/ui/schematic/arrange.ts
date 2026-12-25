/**
 * Deciding what goes where in a schematic, before any measuring: which column each symbol
 * stands in, and in which order the nets lie below each other. Every net is one level line and
 * symbols stand between the lines, so a column can hold several of them (a resistor on top of its
 * LED) as long as they don't need the same lines.
 *
 * Symbols are put down one by one where they cost least (long lines, crossings and columns
 * cost something), and then moved about for as long as that makes the drawing better. No luck
 * is involved: the same circuit always gives the same drawing.
 */
import type { Unit } from './units';

/** A symbol to place, with the nets at its pins (−1: nothing else is connected there). */
export interface Item {
  unit: Unit;
  nets: number[];
  /** Its pins at the top and the bottom of its middle line, or −1. */
  up: number;
  down: number;
  /** Its other pins. */
  sides: number[];
}

/** How a symbol stands between the lines: that only depends on the order of these. */
export interface Upright {
  /** Upside down. */
  flip: boolean;
  /** An op-amp with its − input on top, because what is connected there is higher up. */
  swap: boolean;
  /** The body is between the lines at the positions below and above this number (k + ½). */
  gap: number;
  /** The highest and the lowest line it needs. */
  lo: number;
  hi: number;
}

/** How a symbol stands once everything has its place. */
export interface Stance extends Upright {
  col: number;
  /** Left and right swapped. */
  mirror: boolean;
  /** Which side each pin ends up on (by pin; only meaningful for side pins). */
  side: ('left' | 'right')[];
}

export interface Plan {
  /** The items in each column. */
  cols: number[][];
  /** The position of every net's line, 0 at the top. */
  ord: number[];
}

/** What things cost, in lengths of line. */
const COST = {
  length: 1,
  crossing: 2.5,
  passing: 0.25,
  column: 1.2,
  /** For every column a source stands away from the left edge. */
  source: 0.6,
  /** For every column between the symbols of one part. */
  apart: 0.4,
  /** A pin of a box on its unusual side; an amplifier that works from right to left. */
  odd: 0.6,
  backwards: 2,
} as const;

/** How far a line from a side pin is from the middle line (columns): enough to tell them apart. */
const ASIDE = 0.35;

const known = (o: number): boolean => !Number.isNaN(o);

/** How every symbol stands for an order of the lines. */
export function stand(items: readonly Item[], ord: readonly number[]): Upright[] {
  const T = ord.length;
  return items.map((it) => {
    const { unit, nets } = it;
    const at = (pin: number): number => (pin < 0 || !(nets[pin]! >= 0) ? NaN : ord[nets[pin]!]!);
    let a = at(it.up);
    let b = at(it.down);
    // The end that is higher up goes on top. With only one end connected, the other points
    // away from the middle of the drawing.
    const flip =
      unit.flips && (a > b || (!known(a) && b < (T - 1) / 2) || (!known(b) && a > (T - 1) / 2 && T > 1));
    if (flip) [a, b] = [b, a];
    const swap = unit.shape === 'amp' && at(0) > at(1);

    // Between which lines the body goes: where its side pins have least far to go.
    const around = it.sides.map(at).filter(known);
    const all = [...around, a, b].filter(known);
    let from = known(a) ? a + 0.5 : all.length ? Math.min(...all) - 0.5 : 0.5;
    let to = known(b) ? b - 0.5 : all.length ? Math.max(...all) + 0.5 : 0.5;
    if (from > to) {
      // Both ends on one line, or a box with its supply upside down.
      const mid = around.length ? around.sort((p, q) => p - q)[around.length >> 1]! : Math.min(a, b);
      from = to = mid + 0.5;
    }
    let gap = from;
    let least = Infinity;
    const middle = (from + to) / 2;
    for (let g = from; g <= to; g++) {
      const far = around.reduce((s, o) => s + Math.abs(o - g), 0) + Math.abs(g - middle) * 0.01;
      if (far < least - 1e-9) {
        least = far;
        gap = g;
      }
    }
    return { flip, swap, gap, lo: Math.min(gap, ...all), hi: Math.max(gap, ...all) };
  });
}

/** Whether two symbols can stand in one column. */
const fits = (p: Upright, q: Upright): boolean => p.hi <= q.lo || q.hi <= p.lo;

/** Works out what a plan costs, over and over again (so it keeps its lists between calls). */
class Judge {
  private readonly col: Int32Array;
  private readonly sum: Float64Array;
  private readonly count: Int32Array;
  private readonly min: Float64Array;
  private readonly max: Float64Array;
  private readonly at: Int32Array;
  /** Upright lines: where, from which position to which. */
  private readonly lines: Float64Array;

  constructor(
    private readonly items: readonly Item[],
    nets: number,
  ) {
    this.col = new Int32Array(items.length);
    this.sum = new Float64Array(nets);
    this.count = new Int32Array(nets);
    this.min = new Float64Array(nets);
    this.max = new Float64Array(nets);
    this.at = new Int32Array(nets);
    this.lines = new Float64Array(3 * items.reduce((n, it) => n + it.nets.length, 0));
  }

  /** How far to the right (columns) everything else on the net of a pin is. */
  private towards(i: number, t: number): number {
    let own = 0;
    for (const s of this.items[i]!.nets) if (s === t) own++;
    const others = this.count[t]! - own;
    return others > 0 ? (this.sum[t]! - own * this.col[i]!) / others - this.col[i]! : 0;
  }

  /** The price of a plan. With `out`, also how every symbol stands in it. */
  price(plan: Plan, ups: readonly Upright[], out?: Stance[]): number {
    const { items, col, sum, count, min, max, at, lines } = this;
    const { cols, ord } = plan;
    const T = ord.length;
    col.fill(-1);
    sum.fill(0);
    count.fill(0);
    min.fill(Infinity);
    max.fill(-Infinity);
    cols.forEach((c, k) => {
      for (const i of c) {
        col[i] = k;
        // Where the pins on each net are on average, to know which way it is from a symbol.
        for (const t of items[i]!.nets) {
          if (t < 0) continue;
          sum[t]! += k;
          count[t]!++;
        }
      }
    });

    let cost = COST.column * cols.length;
    let n = 0;
    const line = (x: number, t: number, gap: number): void => {
      const o = ord[t]!;
      if (x < min[t]!) min[t] = x;
      if (x > max[t]!) max[t] = x;
      lines[n++] = x;
      lines[n++] = Math.min(gap, o);
      lines[n++] = Math.max(gap, o);
    };
    for (let i = 0; i < items.length; i++) {
      const c = col[i]!;
      if (c < 0) continue;
      const { unit, nets, up, down, sides } = items[i]!;
      const { flip, gap } = ups[i]!;
      const side: ('left' | 'right')[] = [];
      let mirror = false;
      if (unit.box) {
        for (const pin of sides) {
          const usual = unit.pins[pin]!.side as 'left' | 'right';
          const d = nets[pin]! < 0 ? 0 : this.towards(i, nets[pin]!);
          side[pin] = d < -0.01 ? 'left' : d > 0.01 ? 'right' : usual;
          if (side[pin] !== usual) cost += COST.odd;
        }
      } else if (sides.length) {
        let vote = 0;
        for (const pin of sides)
          if (nets[pin]! >= 0)
            vote += this.towards(i, nets[pin]!) * (unit.pins[pin]!.side === 'left' ? 1 : -1);
        if (unit.shape === 'amp') vote -= 1;
        mirror = vote > 0.01;
        if (mirror && unit.shape === 'amp') cost += COST.backwards;
        for (const pin of sides) side[pin] = (unit.pins[pin]!.side === 'left') !== mirror ? 'left' : 'right';
      }
      const [top, bottom] = flip ? [down, up] : [up, down];
      const wrap = c - ASIDE - 0.05;
      if (top >= 0 && nets[top]! >= 0) line(ord[nets[top]!]! < gap ? c : wrap, nets[top]!, gap);
      if (bottom >= 0 && nets[bottom]! >= 0) line(ord[nets[bottom]!]! > gap ? c : wrap, nets[bottom]!, gap);
      for (const pin of sides)
        if (nets[pin]! >= 0) line(side[pin] === 'left' ? c - ASIDE : c + ASIDE, nets[pin]!, gap);
      if (unit.source) cost += COST.source * c;
      // The symbols of one part belong together.
      if (i > 0 && col[i - 1]! >= 0 && items[i - 1]!.unit.part === unit.part)
        cost += COST.apart * Math.abs(col[i - 1]! - c);
      if (out) out[i] = { ...ups[i]!, col: c, mirror, side };
    }

    for (let t = 0; t < T; t++) {
      at[ord[t]!] = t;
      if (max[t]! > min[t]!) cost += COST.length * (max[t]! - min[t]!);
    }
    // Upright lines that cross level ones.
    for (let k = 0; k < n; k += 3) {
      const x = lines[k]!;
      const end = lines[k + 2]!;
      for (let o = Math.floor(lines[k + 1]!) + 1; o < end; o++) {
        const t = at[o]!;
        cost += COST.passing;
        if (min[t]! < x && x < max[t]!) cost += COST.crossing;
      }
    }
    return cost;
  }
}

/** Nets this close in height may change places. */
const LEVEL = 0.2;

export function arrange(
  items: readonly Item[],
  height: readonly number[],
): { plan: Plan; stances: Stance[] } {
  // From high to low (and in the order of the netlist when they are level).
  let ord = new Array<number>(height.length);
  height
    .map((h, t) => ({ h, t }))
    .sort((p, q) => q.h - p.h || p.t - q.t)
    .forEach(({ t }, k) => (ord[t] = k));
  const judge = new Judge(items, height.length);
  let ups = stand(items, ord);

  /** Put an item where it costs least, among the columns there are or in one of its own. */
  const insert = (cols: number[][], i: number): { cols: number[][]; cost: number } => {
    let best = { cols, cost: Infinity };
    const attempt = (next: number[][]): void => {
      const cost = judge.price({ cols: next, ord }, ups);
      if (cost < best.cost - 1e-9) best = { cols: next, cost };
    };
    cols.forEach((col, c) => {
      if (col.every((j) => fits(ups[i]!, ups[j]!))) attempt(cols.map((q, k) => (k === c ? [...q, i] : q)));
    });
    for (let c = 0; c <= cols.length; c++) attempt([...cols.slice(0, c), [i], ...cols.slice(c)]);
    return best;
  };

  // Sources first, then whatever has most to do with what is already there.
  const top = (it: Item): number => Math.min(999, ...it.nets.map((t) => (t < 0 ? 999 : ord[t]!)));
  const waiting = new Set(items.keys());
  const seen = new Set<number>();
  const order: number[] = [];
  while (waiting.size) {
    let next = -1;
    let score = -Infinity;
    for (const i of waiting) {
      const it = items[i]!;
      const met = it.nets.filter((t) => seen.has(t)).length / Math.max(1, it.nets.length);
      const s = (it.unit.source ? 10 : 0) + met - top(it) * 0.01;
      if (s > score) {
        score = s;
        next = i;
      }
    }
    waiting.delete(next);
    order.push(next);
    for (const t of items[next]!.nets) if (t >= 0) seen.add(t);
  }

  let cols: number[][] = [];
  let cost = 0;
  for (const i of order) ({ cols, cost } = insert(cols, i));

  const supply = new Set(
    items.flatMap((it) => (it.unit.source || it.unit.shape === 'ground' ? it.nets : [])),
  );
  const rounds = items.length > 80 ? 0 : items.length > 40 ? 1 : items.length > 20 ? 3 : 6;
  for (let round = 0; round < rounds; round++) {
    const before = cost;
    // Take one away and put it back in the best place.
    for (const i of order) {
      const again = insert(
        cols.map((c) => c.filter((k) => k !== i)).filter((c) => c.length),
        i,
      );
      if (again.cost < cost - 1e-9) ({ cols, cost } = again);
    }
    // Move a whole column.
    for (let c = 0; c < cols.length; c++) {
      const rest = cols.filter((_, k) => k !== c);
      for (let to = 0; to <= rest.length; to++) {
        const next = [...rest.slice(0, to), cols[c]!, ...rest.slice(to)];
        const price = judge.price({ cols: next, ord }, ups);
        if (price >= cost - 1e-9) continue;
        cols = next;
        cost = price;
        break;
      }
    }
    // Swap two lines that lie next to each other (but supply lines keep their place).
    for (let k = 0; k + 1 < ord.length; k++) {
      const p = ord.indexOf(k);
      const q = ord.indexOf(k + 1);
      if (supply.has(p) || supply.has(q) || Math.abs(height[p]! - height[q]!) > LEVEL) continue;
      const next = [...ord];
      next[p] = k + 1;
      next[q] = k;
      const stood = stand(items, next);
      if (!cols.every((c) => c.every((i, m) => c.slice(m + 1).every((j) => fits(stood[i]!, stood[j]!)))))
        continue;
      const price = judge.price({ cols, ord: next }, stood);
      if (price >= cost - 1e-9) continue;
      ord = next;
      ups = stood;
      cost = price;
    }
    if (cost >= before - 1e-9) break;
  }
  const plan = { cols, ord };
  const stances: Stance[] = [];
  judge.price(plan, ups, stances);
  return { plan, stances };
}
