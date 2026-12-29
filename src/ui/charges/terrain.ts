/**
 * The picture of the charges is a landscape in which height is voltage. This works out where
 * everything stands in it from left to right, which only depends on what is connected to what;
 * how high everything is changes all the time (see `relief.ts`).
 *
 * Every net is a level stretch, and every part has a column of its own, in which it leads from
 * one stretch to another. So nothing can get in the way of anything else, whatever the voltages
 * do. What is left to choose is the order of the columns: the one with the shortest stretches.
 */
import type { Netlist } from '../../engine';
import { arrange } from '../schematic/arrange';
import { islandsOf, netOf, type Island } from '../schematic/items';
import type { Shape, Unit } from '../schematic/units';

/** The ways to get from one height to another. */
export type Kind =
  /** Straight up: batteries and whatever else pushes. */
  | 'lift'
  /** Down a slope, rubbing all the way. */
  | 'slope'
  /** A slope with a contact that slides along it. */
  | 'track'
  /** Straight across, or not at all: switches, fuses. */
  | 'bridge'
  /** Like railway points: the middle leads to one side or the other. */
  | 'points'
  /** Over the edge, one way only. */
  | 'drop'
  /** Not at all: charges gather on both sides. */
  | 'plates'
  /** Over the edge, past a gate that something else opens. */
  | 'valve'
  /** Four drops that lead every which way to the same place. */
  | 'rectifier'
  /** Nothing passes: it only measures how far apart both sides are. */
  | 'gauge'
  /** A chip, with a pin at the height of each of its voltages. */
  | 'box'
  /** Stands on one stretch and leads nowhere. */
  | 'post';

const KINDS: Record<Shape, Kind> = {
  resistor: 'slope',
  ldr: 'slope',
  ntc: 'slope',
  inductor: 'slope',
  coil: 'slope',
  bulb: 'slope',
  motor: 'slope',
  buzzer: 'slope',
  speaker: 'slope',
  pot: 'track',
  capacitor: 'plates',
  electrolytic: 'plates',
  battery: 'lift',
  supply: 'lift',
  solar: 'lift',
  generator: 'lift',
  switch: 'bridge',
  button: 'bridge',
  tilt: 'bridge',
  reed: 'bridge',
  fuse: 'bridge',
  changeover: 'points',
  diode: 'drop',
  schottky: 'drop',
  zener: 'drop',
  led: 'drop',
  phototransistor: 'drop',
  bridge: 'rectifier',
  npn: 'valve',
  pnp: 'valve',
  nmos: 'valve',
  pmos: 'valve',
  meter: 'gauge',
  amp: 'box',
  box: 'box',
  ground: 'post',
  flag: 'post',
};

/** Room between two columns, and between two circuits that have nothing to do with each other. */
const GAP = 2;
const APART = 4;
/** Lines to the pins of a box go up and down this far apart. */
const LANE = 0.5;
/** How far a stretch goes on past the middle of a part that stands on it. */
const FOOT: Partial<Record<Kind, number>> = { lift: 0.9, drop: 0.7, plates: 1.4, valve: 0.7, post: 0.6 };
/** A stretch with only one pin on it goes on for this long. */
const STUB = 0.75;

export interface StandPin {
  /** Where it is (cells from the left of the picture). */
  x: number;
  /** Net in the netlist. */
  net: number;
  /** Whether anything else is on that net. */
  joined: boolean;
  /** Which way the stretch goes from here when it has to stick out. */
  out: -1 | 0 | 1;
}

/** A part (or one half of it) in the landscape. */
export interface Stand {
  unit: Unit;
  kind: Kind;
  /** Its column, and its middle line. */
  x: number;
  w: number;
  cx: number;
  /** Left and right swapped. */
  mirror: boolean;
  /** Where the body of a box starts and ends. */
  body: [number, number];
  pins: StandPin[];
}

/** One net: a level stretch. */
export interface Level {
  net: number;
  x0: number;
  x1: number;
  pins: { stand: number; pin: number; x: number }[];
  /** The middle of a place where its voltage can be written. */
  tag: number;
  /** How high up it belongs, from 0 to 1, as long as there are no voltages. */
  rest: number;
}

export interface Terrain {
  stands: Stand[];
  levels: Level[];
  /** The level of a net (−1: not in the picture). */
  levelOf: Map<number, number>;
  w: number;
}

/** The pins of a unit, and where they are when its column starts at 0. */
interface Shaped {
  w: number;
  cx: number;
  body: [number, number];
  mirror: boolean;
  at: { x: number; out: -1 | 0 | 1 }[];
}

/** Which side of its column a pin would rather be on: < 0 left, > 0 right. */
type Pull = (pin: number) => number;

/** Whether a part is better off with left and right swapped. */
function mirrored(kind: Kind, pull: Pull): boolean {
  switch (kind) {
    case 'slope':
    case 'bridge':
    case 'gauge':
    case 'track':
    case 'points':
      return pull(0) > pull(1);
    case 'rectifier':
      return pull(2) > pull(3);
    case 'valve':
      return pull(2) > 0.01;
    default:
      return false;
  }
}

function shape(
  unit: Unit,
  kind: Kind,
  mirror: boolean,
  joined: (pin: number) => boolean,
  pull: Pull,
): Shaped {
  const middle = (w: number): Shaped => ({
    w,
    cx: w / 2,
    body: [0, w],
    mirror: false,
    at: unit.pins.map(() => ({ x: w / 2, out: 0 })),
  });
  /** One pin at each end, a third one in the middle. */
  const ends = (w: number): Shaped => {
    const left = { x: 0, out: -1 } as const;
    const right = { x: w, out: 1 } as const;
    return {
      ...middle(w),
      mirror,
      at: unit.pins.map((_, k) => (k > 1 ? { x: w / 2, out: 0 } : (k === 1) === mirror ? left : right)),
    };
  };
  switch (kind) {
    case 'slope':
      return ends(4);
    case 'bridge':
      return ends(3);
    case 'gauge':
      return ends(4);
    case 'track':
    case 'points':
      return ends(6);
    case 'rectifier': {
      const [a, b] = mirror ? [6, 0] : [0, 6];
      const side = (x: number) => ({ x, out: x ? 1 : -1 }) as const;
      return { ...middle(6), mirror, at: [{ x: 3, out: 0 }, { x: 3, out: 0 }, side(a), side(b)] };
    }
    case 'valve': {
      const cx = mirror ? 1.5 : 3;
      return {
        w: 4.5,
        cx,
        body: [cx - 1.5, cx + 1.5],
        mirror,
        at: [{ x: cx, out: 0 }, { x: cx, out: 0 }, mirror ? { x: 4.5, out: 1 } : { x: 0, out: -1 }],
      };
    }
    case 'box': {
      // Its side pins go to whichever side the rest of their net is on.
      const sides = { left: [] as number[], right: [] as number[] };
      unit.pins.forEach((p, k) => {
        if (p.side === 'up' || p.side === 'down') return;
        const to = joined(k) ? pull(k) : 0;
        sides[to < -0.01 ? 'left' : to > 0.01 ? 'right' : p.side].push(k);
      });
      const lanes = (list: number[]): number => list.filter(joined).length * LANE;
      const x0 = lanes(sides.left);
      const x1 = x0 + 2 * unit.hw;
      const at: Shaped['at'] = unit.pins.map(() => ({ x: (x0 + x1) / 2, out: 0 }));
      sides.left.filter(joined).forEach((k, n) => (at[k] = { x: x0 - LANE * (n + 1), out: -1 }));
      sides.right.filter(joined).forEach((k, n) => (at[k] = { x: x1 + LANE * (n + 1), out: 1 }));
      for (const k of sides.left) if (!joined(k)) at[k] = { x: x0, out: -1 };
      for (const k of sides.right) if (!joined(k)) at[k] = { x: x1, out: 1 };
      return { w: x1 + lanes(sides.right), cx: (x0 + x1) / 2, body: [x0, x1], mirror: false, at };
    }
    case 'post':
      return middle(unit.shape === 'flag' ? 4 : 2);
    default:
      return middle(3);
  }
}

/**
 * Up to this many parts every place is tried for every one of them. In larger circuits only places
 * nearby are, or it would take too long.
 */
const THOROUGH = 30;
/** Up to this many parts the schematic's order is where it starts. */
const SCHEMATIC = 40;

/** Puts one circuit in order. */
function order(island: Island): { order: number[]; shapes: Shaped[] } {
  const { items, height } = island;
  const n = items.length;
  const kinds = items.map((it) => KINDS[it.unit.shape]);
  const members: number[][] = height.map(() => []);
  items.forEach((it, i) => {
    for (const t of new Set(it.nets)) if (t >= 0) members[t]!.push(i);
  });

  const spot = new Float64Array(n);
  /** How far to the right the rest of the net at a pin is, on average. */
  const pulls = items.map((it, i) => (pin: number): number => {
    const t = it.nets[pin]!;
    if (t < 0) return 0;
    let sum = 0;
    let count = 0;
    for (const j of members[t]!)
      if (j !== i) {
        sum += spot[j]! - spot[i]!;
        count++;
      }
    return count ? sum / count : 0;
  });
  // Only what a chip looks like depends on more than whether it is mirrored.
  const both = items.map((it, i) =>
    kinds[i] === 'box'
      ? null
      : [false, true].map((m) => shape(it.unit, kinds[i]!, m, (pin) => it.nets[pin]! >= 0, pulls[i]!)),
  );
  const look = (list: readonly number[]): Shaped[] => {
    list.forEach((i, k) => (spot[i] = k));
    return items.map((it, i) => {
      const pull = pulls[i]!;
      const pair = both[i];
      if (pair) return pair[mirrored(kinds[i]!, pull) ? 1 : 0]!;
      return shape(it.unit, 'box', false, (pin) => it.nets[pin]! >= 0, pull);
    });
  };

  // Going past a part at a height that is its own is confusing; above or below it is not.
  const awkward = items.map((it) => {
    const own = it.nets.filter((t) => t >= 0).map((t) => height[t]!);
    const [lo, hi] = [Math.min(...own) + 0.01, Math.max(...own) - 0.01];
    return height.flatMap((h, t) => (h > lo && h < hi && !it.nets.includes(t) ? [t] : []));
  });

  const start = new Float64Array(n);
  const min = new Float64Array(height.length);
  const max = new Float64Array(height.length);
  /** What an order costs: how long the stretches are, and how much they pass on the way. */
  const price = (list: readonly number[]): number => {
    const shapes = look(list);
    min.fill(Infinity);
    max.fill(-Infinity);
    let x = 0;
    let cost = 0;
    for (const i of list) {
      const { at, w } = shapes[i]!;
      const { nets, unit } = items[i]!;
      start[i] = x;
      for (let pin = 0; pin < nets.length; pin++) {
        const t = nets[pin]!;
        if (t < 0) continue;
        const here = x + at[pin]!.x;
        if (here < min[t]!) min[t] = here;
        if (here > max[t]!) max[t] = here;
      }
      if (unit.source) cost += 0.3 * x;
      x += w + GAP;
    }
    for (let t = 0; t < height.length; t++) if (max[t]! >= min[t]!) cost += max[t]! - min[t]!;
    for (let i = 0; i < n; i++) {
      const from = start[i]!;
      const to = from + shapes[i]!.w;
      for (const t of awkward[i]!) if (from <= max[t]! && to >= min[t]!) cost += 3;
      // The halves of one part belong together.
      if (i && items[i - 1]!.unit.part === items[i]!.unit.part) cost += 0.4 * Math.abs(from - start[i - 1]!);
    }
    return cost;
  };

  let best = items.map((_, i) => i);
  if (n > 1 && n <= SCHEMATIC) {
    const { plan, stances } = arrange(items, height);
    best = plan.cols.flatMap((c) => [...c].sort((p, q) => stances[p]!.gap - stances[q]!.gap));
  }
  let cost = price(best);
  const attempt = (next: number[]): void => {
    const c = price(next);
    if (c >= cost - 1e-6) return;
    best = next;
    cost = c;
  };
  if (n > SCHEMATIC) {
    // Everything goes to the middle of what it is connected to, again and again.
    let list = best;
    for (let round = 0; round < 40; round++) {
      list.forEach((i, k) => (spot[i] = k));
      const want = items.map((it, i) => {
        let sum = spot[i]!;
        let weight = 1;
        for (const t of it.nets) {
          if (t < 0 || members[t]!.length < 2) continue;
          // (A supply that everything is on says little about where something belongs.)
          const w = 4 / (members[t]!.length - 1) ** 2;
          for (const j of members[t]!) {
            if (j === i) continue;
            sum += w * spot[j]!;
            weight += w;
          }
        }
        return sum / weight;
      });
      list = [...list].sort((p, q) => want[p]! - want[q]! || p - q);
      attempt(list);
    }
  }
  const reach = n <= THOROUGH ? n : Math.max(5, Math.round(THOROUGH ** 2 / n));
  for (let round = 0; round < 6; round++) {
    const before = cost;
    for (let i = 0; i < n; i++) {
      const at = best.indexOf(i);
      const rest = best.filter((j) => j !== i);
      for (let to = Math.max(0, at - reach); to <= Math.min(rest.length, at + reach); to++)
        if (to !== at) attempt([...rest.slice(0, to), i, ...rest.slice(to)]);
    }
    if (cost >= before - (n > THOROUGH ? 0.01 * before : 1e-6)) break;
  }
  return { order: best, shapes: look(best) };
}

/** Equal keys mean equal terrains. */
export const terrainKey = (nl: Netlist): string =>
  nl.parts
    .map((p) => `${p.id} ${p.type} ${String(p.props.model ?? '')} ${p.legs.map((l) => l.net).join()}`)
    .join('|');

export function terrainOf(nl: Netlist): Terrain {
  const stands: Stand[] = [];
  const rest = new Map<number, number>();
  let x = 0;
  for (const island of islandsOf(nl)) {
    // What lies about on the bench without being connected has nothing to do with this.
    if (!island.names.length && !island.items.some((it) => it.unit.source)) continue;
    island.names.forEach((net, t) => rest.set(net, island.height[t]!));
    const { order: list, shapes } = order(island);
    if (stands.length) x += APART - GAP;
    for (const i of list) {
      const { unit, nets } = island.items[i]!;
      const s = shapes[i]!;
      stands.push({
        unit,
        kind: KINDS[unit.shape],
        x,
        w: s.w,
        cx: x + s.cx,
        mirror: s.mirror,
        body: [x + s.body[0], x + s.body[1]],
        pins: s.at.map((at, pin) => ({
          x: x + at.x,
          net: netOf(nl, unit, pin),
          joined: nets[pin]! >= 0,
          out: at.out,
        })),
      });
      x += s.w + GAP;
    }
  }

  const levels: Level[] = [];
  const levelOf = new Map<number, number>();
  stands.forEach((s, stand) => {
    s.pins.forEach((p, pin) => {
      // (Loose pins of a chip would only be in the way.)
      if (p.net < 0 || (!p.joined && s.kind === 'box')) return;
      let k = levelOf.get(p.net);
      if (k === undefined) {
        k = levels.length;
        levelOf.set(p.net, k);
        const top = s.unit.source ? (pin === 0 ? 1 : 0) : 0.5;
        levels.push({ net: p.net, x0: p.x, x1: p.x, pins: [], tag: 0, rest: rest.get(p.net) ?? top });
      }
      const l = levels[k]!;
      const foot = p.out ? 0 : (FOOT[s.kind] ?? 0);
      const [more, less] = p.joined ? [0, 0] : [p.out >= 0 ? STUB : 0, p.out <= 0 ? STUB : 0];
      l.x0 = Math.min(l.x0, p.x - foot - less);
      l.x1 = Math.max(l.x1, p.x + foot + more);
      l.pins.push({ stand, pin, x: p.x });
    });
  });
  for (const l of levels) l.pins.sort((p, q) => p.x - q.x);
  placeTags(stands, levels);
  return { stands, levels, levelOf, w: Math.max(0, x - GAP) };
}

/** Voltages are written between two columns: where there is room, and not two in one place. */
function placeTags(stands: readonly Stand[], levels: Level[]): void {
  const gaps = stands.slice(1).map((s, k) => {
    const before = stands[k]!;
    return { x: (before.x + before.w + s.x) / 2, taken: 0 };
  });
  const choices = levels.map((l) => gaps.filter((g) => g.x > l.x0 && g.x < l.x1));
  const turn = levels.map((_, k) => k).sort((p, q) => choices[p]!.length - choices[q]!.length || p - q);
  for (const k of turn) {
    const l = levels[k]!;
    const free = choices[k]!;
    if (!free.length) {
      l.tag = (l.x0 + l.x1) / 2;
      continue;
    }
    const gap = free.reduce((a, b) => (b.taken < a.taken ? b : a));
    gap.taken++;
    l.tag = gap.x;
  }
}
