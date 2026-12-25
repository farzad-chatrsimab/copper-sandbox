/**
 * The netlist compiler: turns a circuit (parts and wires at positions) into nets (sets of
 * things joined by metal) and spots the classic mistakes before any current flows.
 *
 * What touches what:
 *  - a leg or wire end in a breadboard hole joins that hole's metal strip;
 *  - anything at exactly the same grid point touches (leg to leg, wire end to leg);
 *  - a wire joins its two ends (never anything it merely crosses);
 *  - legs joined inside a part (a push button's pairs) are one net.
 */
import { partLabels } from './circuit';
import { holesOf, legsOf, layoutOf, type PlacedHole } from './geometry';
import { damageOf, damageText } from './parts/damage';
import { BYPASSED, PART_DEFS, resolveProps, type Joined, type PartDef } from './parts/defs';
import { pointKey, type Circuit, type Diagnostic, type PartInstance, type Props, type Pt } from './types';

export interface NetEdge {
  /** Point indices within the net. */
  a: number;
  b: number;
  kind: 'wire' | 'strip' | 'bridge';
  /** Wire id, strip id or part id. */
  ref: string;
}

export interface NetLeg {
  part: number;
  leg: number;
  /** Point index within the net. */
  point: number;
}

export interface Net {
  index: number;
  /** Every point where something connects: legs, wire ends, used holes. */
  points: Pt[];
  /** The metal between points: wires, strip segments, links inside parts. */
  edges: NetEdge[];
  legs: NetLeg[];
  wires: string[];
  strips: string[];
  label: string;
  /** Solver unknown for this net's voltage; -1 for 0 V (the reference); -2 when nothing is connected. */
  node: number;
}

export interface CompiledLeg {
  name: string;
  label: string;
  x: number;
  y: number;
  optional: boolean;
  net: number;
  /** "a12" when the leg sits in a breadboard hole. */
  hole?: string;
}

export interface CompiledPart {
  index: number;
  id: string;
  type: string;
  label: string;
  def: PartDef;
  props: Props;
  legs: CompiledLeg[];
  /** Offset of leg 0 in flat per-leg arrays (frames). */
  legBase: number;
}

export interface Netlist {
  /** Electrical parts (everything but breadboards), in circuit order. */
  parts: CompiledPart[];
  partIndex: Map<string, number>;
  boards: PartInstance[];
  nets: Net[];
  legCount: number;
  /** Number of voltage unknowns (nets that are not the reference). */
  nodeCount: number;
  /** Net of every wire. */
  wireNet: Map<string, number>;
  /** Net of every connected point ("x,y"). */
  pointNet: Map<string, number>;
  /** Net of every strip that has something plugged in. */
  stripNet: Map<string, number>;
  /** Every breadboard hole by point ("x,y"). */
  holes: Map<string, PlacedHole>;
  diagnostics: Diagnostic[];
  /**
   * The circuit's electrical shape: equal signatures mean the same parts joined the same
   * way, so only property changes can differ (moving things around changes nothing).
   */
  signature: string;
}

// ------------------------------------------------------------------ union-find

class Sets {
  private parent: number[] = [];
  add(): number {
    this.parent.push(this.parent.length);
    return this.parent.length - 1;
  }
  find(i: number): number {
    const p = this.parent;
    while (p[i] !== i) {
      p[i] = p[p[i]!]!;
      i = p[i]!;
    }
    return i;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[Math.max(ra, rb)] = Math.min(ra, rb);
  }
}

// ------------------------------------------------------------------ compiler

export function compileNetlist(circuit: Circuit): Netlist {
  const labels = partLabels(circuit);
  const boards = circuit.parts.filter((p) => p.type === 'breadboard');

  // Every hole of every board (the first board wins where two overlap).
  const holes = new Map<string, PlacedHole>();
  const holeOrder = new Map<string, number>();
  for (const board of boards) {
    holesOf(board).forEach((h, i) => {
      const k = pointKey(h.x, h.y);
      if (holes.has(k)) return;
      holes.set(k, h);
      holeOrder.set(k, i);
    });
  }

  const sets = new Sets();
  const pointEl = new Map<string, number>();
  const stripEl = new Map<string, number>();
  const pointXY = new Map<string, Pt>();
  const el = (x: number, y: number): number => {
    const k = pointKey(x, y);
    let e = pointEl.get(k);
    if (e === undefined) {
      e = sets.add();
      pointEl.set(k, e);
      pointXY.set(k, [x, y]);
      const hole = holes.get(k);
      if (hole) {
        let s = stripEl.get(hole.strip);
        if (s === undefined) {
          s = sets.add();
          stripEl.set(hole.strip, s);
        }
        sets.union(e, s);
      }
    }
    return e;
  };

  // Parts and their legs.
  const parts: CompiledPart[] = [];
  let legBase = 0;
  for (const inst of circuit.parts) {
    if (inst.type === 'breadboard') continue;
    const def = PART_DEFS[inst.type];
    if (!def) continue;
    const props = resolveProps(def, inst.props);
    const legs = legsOf({ ...inst, props }).map((l) => ({
      name: l.name,
      label: l.label,
      x: l.x,
      y: l.y,
      optional: l.optional,
      net: -1,
      ...(holes.has(pointKey(l.x, l.y)) ? { hole: holes.get(pointKey(l.x, l.y))!.name } : {}),
    }));
    for (const l of legs) el(l.x, l.y);
    for (const group of def.bridges ?? []) {
      for (let i = 1; i < group.length; i++) {
        const a = legs[group[0]!];
        const b = legs[group[i]!];
        if (a && b) sets.union(el(a.x, a.y), el(b.x, b.y));
      }
    }
    parts.push({
      index: parts.length,
      id: inst.id,
      type: inst.type,
      label: labels.get(inst.id)!,
      def,
      props,
      legs,
      legBase,
    });
    legBase += legs.length;
  }
  for (const w of circuit.wires) sets.union(el(w.a[0], w.a[1]), el(w.b[0], w.b[1]));

  // Sets → nets, numbered in order of first appearance (parts first, then wires).
  const netOfRoot = new Map<number, number>();
  const nets: Net[] = [];
  const netFor = (k: string): number => {
    const root = sets.find(pointEl.get(k)!);
    let n = netOfRoot.get(root);
    if (n === undefined) {
      n = nets.length;
      netOfRoot.set(root, n);
      nets.push({ index: n, points: [], edges: [], legs: [], wires: [], strips: [], label: '', node: -2 });
    }
    return n;
  };
  const pointNet = new Map<string, number>();
  const pointIndex = new Map<string, number>();
  const addPoint = (x: number, y: number): [number, number] => {
    const k = pointKey(x, y);
    const n = netFor(k);
    let i = pointIndex.get(k);
    if (i === undefined) {
      i = nets[n]!.points.length;
      nets[n]!.points.push([x, y]);
      pointIndex.set(k, i);
      pointNet.set(k, n);
    }
    return [n, i];
  };
  for (const part of parts) {
    part.legs.forEach((l, li) => {
      const [n, i] = addPoint(l.x, l.y);
      l.net = n;
      nets[n]!.legs.push({ part: part.index, leg: li, point: i });
    });
    for (const group of part.def.bridges ?? []) {
      for (let g = 1; g < group.length; g++) {
        const a = part.legs[group[g - 1]!];
        const b = part.legs[group[g]!];
        if (!a || !b) continue;
        const ia = pointIndex.get(pointKey(a.x, a.y))!;
        const ib = pointIndex.get(pointKey(b.x, b.y))!;
        if (ia !== ib) nets[a.net]!.edges.push({ a: ia, b: ib, kind: 'bridge', ref: part.id });
      }
    }
  }
  const wireNet = new Map<string, number>();
  for (const w of circuit.wires) {
    const [n, ia] = addPoint(w.a[0], w.a[1]);
    const [, ib] = addPoint(w.b[0], w.b[1]);
    wireNet.set(w.id, n);
    nets[n]!.wires.push(w.id);
    nets[n]!.edges.push({ a: ia, b: ib, kind: 'wire', ref: w.id });
  }

  // Strip segments between the used holes of each strip, in order along the strip.
  const stripNet = new Map<string, number>();
  const used = new Map<string, string[]>();
  for (const k of pointNet.keys()) {
    const hole = holes.get(k);
    if (!hole) continue;
    const list = used.get(hole.strip) ?? [];
    list.push(k);
    used.set(hole.strip, list);
  }
  for (const [strip, keys] of used) {
    keys.sort((a, b) => holeOrder.get(a)! - holeOrder.get(b)!);
    const n = pointNet.get(keys[0]!)!;
    stripNet.set(strip, n);
    nets[n]!.strips.push(strip);
    for (let i = 1; i < keys.length; i++) {
      nets[n]!.edges.push({
        a: pointIndex.get(keys[i - 1]!)!,
        b: pointIndex.get(keys[i]!)!,
        kind: 'strip',
        ref: strip,
      });
    }
  }

  // Names people can read.
  const stripLabels = new Map<string, string>();
  for (const board of boards) {
    const prefix = boards.length > 1 ? `${labels.get(board.id)} ` : '';
    for (const s of layoutOf(board).strips) stripLabels.set(`${board.id}:${s.id}`, prefix + s.label);
  }
  for (const net of nets) {
    const strip = net.strips[0];
    const leg = net.legs[0];
    net.label = strip
      ? stripLabels.get(strip)!
      : leg
        ? `${parts[leg.part]!.label} ${parts[leg.part]!.legs[leg.leg]!.label.toLowerCase()}`
        : 'a loose wire';
  }

  const nodeCount = assignNodes(parts, nets);
  const netlist: Netlist = {
    parts,
    partIndex: new Map(parts.map((p) => [p.id, p.index])),
    boards,
    nets,
    legCount: legBase,
    nodeCount,
    wireNet,
    pointNet,
    stripNet,
    holes,
    diagnostics: [],
    signature: signatureOf(parts),
  };
  netlist.diagnostics = staticChecks(netlist, stripLabels);
  return netlist;
}

/**
 * Give every net with a leg in it a solver unknown, except one 0 V reference in each
 * separate circuit: a ground symbol if there is one, else a battery's − terminal.
 */
function assignNodes(parts: CompiledPart[], nets: Net[]): number {
  const sets = new Sets();
  for (let i = 0; i < nets.length; i++) sets.add();
  for (const part of parts) {
    const groups = part.def.isolated ?? [part.legs.map((_, i) => i)];
    for (const g of groups) {
      for (let i = 1; i < g.length; i++) {
        const a = part.legs[g[0]!];
        const b = part.legs[g[i]!];
        if (a && b) sets.union(a.net, b.net);
      }
    }
  }
  const refs = new Map<number, number>();
  // A ground symbol makes its net 0 V (and every ground symbol is the same 0 V).
  const grounded = new Set<number>();
  for (const part of parts) {
    if (part.type === 'ground') for (const l of part.legs) grounded.add(sets.find(l.net));
  }
  for (const part of parts) {
    if (part.type === 'ground') continue;
    const leg = part.def.refLeg ? part.legs.find((l) => l.name === part.def.refLeg) : undefined;
    if (!leg) continue;
    const root = sets.find(leg.net);
    if (!grounded.has(root) && !refs.has(root)) refs.set(root, leg.net);
  }
  let next = 0;
  for (const net of nets) {
    if (!net.legs.length) continue;
    const root = sets.find(net.index);
    const isGround = net.legs.some((l) => parts[l.part]!.type === 'ground');
    if (isGround) {
      net.node = -1;
      continue;
    }
    if (grounded.has(root)) {
      net.node = next++;
      continue;
    }
    // No ground symbol and no battery: the first net of the group is the reference.
    if (!refs.has(root)) refs.set(root, net.index);
    net.node = refs.get(root) === net.index ? -1 : next++;
  }
  return next;
}

function signatureOf(parts: CompiledPart[]): string {
  const canon = new Map<number, number>();
  return parts
    .map((p) => {
      const legs = p.legs.map((l) => {
        if (!canon.has(l.net)) canon.set(l.net, canon.size);
        return canon.get(l.net);
      });
      return `${p.id}:${p.type}:${legs.join(',')}`;
    })
    .join('|');
}

// ------------------------------------------------------------------ static checks

/**
 * Two legs that are joined outside a part and leave it nothing to do. Joined legs are no mistake
 * by themselves: a relay's coil and its contact may well share a rail, and a potentiometer with
 * its wiper on one end is a variable resistor.
 */
function wronglyJoined(part: CompiledPart, wired: (leg: CompiledLeg) => boolean): Joined | null {
  const net = (i: number) => part.legs[i]!.net;
  const inside = (i: number, j: number) =>
    part.def.bridges?.some((g) => g.includes(i) && g.includes(j)) ?? false;
  for (const all of part.def.isolated ?? [part.legs.map((_, i) => i)]) {
    // Everything there is on one side of it, or everything that is in use, is one piece of metal.
    for (const legs of [all, all.filter((i) => wired(part.legs[i]!))]) {
      const [i] = legs;
      const j = legs.find((k) => k !== i && !inside(i!, k));
      if (j === undefined || legs.some((k) => net(k) !== net(i!))) continue;
      return { legs: [part.legs[i!]!.name, part.legs[j]!.name], ...BYPASSED };
    }
  }
  const leg = (name: string) => part.legs.find((l) => l.name === name)?.net;
  return part.def.keepApart?.find(({ legs: [a, b] }) => leg(a) === leg(b)) ?? null;
}

function staticChecks(nl: Netlist, stripLabels: Map<string, string>): Diagnostic[] {
  const out: Diagnostic[] = [];
  /** Parts that don't connect to any other part yet. */
  const unplugged = new Set<CompiledPart>();
  const where = (net: number) => {
    const strip = nl.nets[net]!.strips[0];
    return strip ? stripLabels.get(strip)! : null;
  };

  for (const part of nl.parts) {
    if (part.type === 'ground') continue;
    const damage = damageOf(part.type, part.props);
    if (damage) {
      out.push({
        code: 'broken-part',
        severity: 'warning',
        title: part.type === 'fuse' ? `${part.label} has blown` : `${part.label} is broken`,
        detail: damageText(part.type, damage),
        fix: 'Replace it. If it breaks again, the circuit is asking too much of it.',
        parts: [part.id],
      });
    }

    // Legs that lead to no other part.
    const dead = (net: number) => nl.nets[net]!.legs.every((l) => l.part === part.index);
    const loose = part.legs.filter((l) => dead(l.net));
    const def = part.def.legs(part.props);
    const isLoose = (name: string) => loose.some((l) => l.name === name);
    const looseRequired = loose.filter((l) => {
      const { optional, goesWith } = def[part.legs.indexOf(l)]!;
      return goesWith ? !isLoose(goesWith) : !optional;
    });
    const joined = wronglyJoined(part, (l) => !looseRequired.length && !loose.includes(l));
    if (loose.length === part.legs.length) unplugged.add(part);
    if (unplugged.has(part) && !joined) {
      const touching = part.legs.some((l) => nl.nets[l.net]!.points.length > 1 || l.hole);
      out.push({
        code: 'unplugged',
        severity: 'info',
        title: `${part.label} isn't connected yet`,
        detail: touching
          ? `${part.label} doesn't connect to any other part yet.`
          : `${part.label} is sitting on the bench without touching anything.`,
        fix: 'Put other parts in the same columns as its legs, or run wires to them.',
        parts: [part.id],
      });
    } else if (looseRequired.length && !unplugged.has(part)) {
      const names = looseRequired.map((l) => l.label.toLowerCase());
      out.push({
        code: 'floating-leg',
        severity: 'warning',
        title: `${part.label} has a leg that leads nowhere`,
        detail: `${part.label}'s ${names.join(' and ')} ${names.length > 1 ? "don't" : "doesn't"} connect to any other part, so no current can flow through ${names.length > 1 ? 'them' : 'it'}.`,
        fix: 'Put it in a column that another part (or a wire) also uses.',
        parts: [part.id],
      });
    }

    if (!joined) continue;
    const [a, b] = joined.legs.map((name) => part.legs.find((l) => l.name === name)!) as [
      CompiledLeg,
      CompiledLeg,
    ];
    const place = where(a.net);
    const via = place ? `the metal strip under ${place}` : 'a wire';
    if (part.type === 'supply' || part.type === 'solar') {
      const supply = part.type === 'supply';
      out.push({
        code: 'source-short',
        severity: 'warning',
        title: `${part.label} is short-circuited`,
        detail: `${part.label}'s + and − are joined directly by ${via}. ${
          supply
            ? 'It limits its current, so nothing burns, but its voltage drops to nothing.'
            : "A solar panel doesn't mind that, but it leaves no voltage for anything else."
        }`,
        fix: 'Move one of the wires so + and − only meet through the parts of your circuit.',
        parts: [part.id],
      });
    } else if (part.type === 'battery') {
      out.push({
        code: 'battery-short',
        severity: 'error',
        title: `${part.label} is short-circuited`,
        detail: `${part.label}'s + and − are joined directly by ${via}. All of its current rushes through the metal: it gets hot and drains in minutes.`,
        fix: 'Move one of the wires so + and − only meet through the parts of your circuit.',
        parts: [part.id],
      });
    } else {
      out.push({
        code: 'shorted-part',
        severity: 'warning',
        title: `${part.label} ${joined.title}`,
        detail: `${part.label}'s ${a.label.toLowerCase()} and ${b.label.toLowerCase()} are both connected to ${via}, so ${joined.so}.`,
        fix: !place
          ? 'Take away the wire that joins them.'
          : part.legs.length === 2
            ? 'Turn it so its legs sit in two different columns (across them, not along one).'
            : 'Move one leg to a different column.',
        parts: [part.id],
      });
    }
  }

  // MOSFET gates that nothing drives.
  for (const part of nl.parts) {
    if ((part.type !== 'nmos' && part.type !== 'pmos') || unplugged.has(part)) continue;
    const gate = part.legs.find((l) => l.name === 'G');
    if (!gate) continue;
    const others = nl.nets[gate.net]!.legs.filter(
      (l) => !(l.part === part.index && part.legs[l.leg] === gate),
    );
    const drives = others.some((l) => {
      const p = nl.parts[l.part]!;
      const name = p.legs[l.leg]!.name;
      return !((p.type === 'nmos' || p.type === 'pmos') && name === 'G') && p.type !== 'capacitor';
    });
    if (!drives) {
      out.push({
        code: 'floating-gate',
        severity: 'warning',
        title: `${part.label}'s gate is floating`,
        detail: `Nothing connects to ${part.label}'s gate, so it keeps whatever charge it last had: the MOSFET may stay on, stay off, or turn on when you wave a hand near it.`,
        fix: 'Give the gate a path: a 10 kΩ resistor from the gate to the source holds it off until something drives it.',
        parts: [part.id],
      });
    }
  }

  const hasSource = nl.parts.some((p) => p.def.refLeg);
  if (nl.parts.some((p) => p.legs.length > 1) && !hasSource) {
    out.push({
      code: 'no-power',
      severity: 'info',
      title: 'Nothing is powering the circuit',
      detail: 'Without a battery or a supply, no current will flow.',
      fix: 'Add a battery from the Power drawer and wire it to the rails.',
    });
  }
  return out;
}

/** The net a leg is on (by part id and leg name). */
export function legNet(nl: Netlist, partId: string, leg: string): number {
  const part = nl.parts[nl.partIndex.get(partId) ?? -1];
  const l = part?.legs.find((q) => q.name === leg);
  return l ? l.net : -1;
}
