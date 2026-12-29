/** Following the metal and the current through a circuit, to say who is to blame. */
import type { CompiledPart, Netlist } from '../netlist';

/** Every (part, leg) on a net. All ground symbols are the same point. */
function legsOn(nl: Netlist, net: number): { part: CompiledPart; leg: number }[] {
  const grounded = (n: number) => nl.nets[n]!.legs.some((l) => nl.parts[l.part]!.type === 'ground');
  const nets = grounded(net) ? nl.nets.filter((n) => grounded(n.index)) : [nl.nets[net]!];
  return nets
    .flatMap((n) => n.legs)
    .map((l) => ({ part: nl.parts[l.part]!, leg: l.leg }))
    .filter((l) => l.part.type !== 'ground');
}

/**
 * The parts in series with a leg, nearest first: whatever flows through the leg must flow
 * through every one of them too. The trail ends where the current can split.
 */
export function inSeries(nl: Netlist, start: CompiledPart, leg: number): CompiledPart[] {
  const out: CompiledPart[] = [];
  let part = start;
  let net = start.legs[leg]!.net;
  for (;;) {
    const others = new Set(
      legsOn(nl, net)
        .map((l) => l.part)
        .filter((p) => p !== part),
    );
    if (others.size !== 1) return out;
    const next = [...others][0]!;
    if (next === start || out.includes(next)) return out;
    out.push(next);
    // Carry on out of the other side, if there is only one other side in use.
    const exits = new Set(
      next.legs.map((l) => l.net).filter((n) => n !== net && legsOn(nl, n).some((l) => l.part !== next)),
    );
    if (exits.size !== 1) return out;
    part = next;
    net = [...exits][0]!;
  }
}

/**
 * Follow the current out of a part and round the circuit, taking the busiest way at every
 * junction, until it is back where it started. `amps` is the current into every leg.
 */
export function followCurrent(nl: Netlist, amps: Float64Array, start: CompiledPart): CompiledPart[] {
  const path: CompiledPart[] = [];
  const into = (l: { part: CompiledPart; leg: number }): number => amps[l.part.legBase + l.leg]!;
  // Where it goes in: once there, it is round, however much others may take from that point.
  const legs = start.legs.map((_, leg) => ({ part: start, leg }));
  const home = legs.reduce((a, b) => (into(b) > into(a) ? b : a));
  let part = start;
  for (;;) {
    let exit = -1;
    let most = -1e-9;
    part.legs.forEach((_, i) => {
      const a = amps[part.legBase + i]!;
      if (a < most) {
        most = a;
        exit = i;
      }
    });
    if (exit < 0) return path;
    let next: CompiledPart | null = null;
    most = 1e-9;
    for (const l of legsOn(nl, part.legs[exit]!.net)) {
      if (l.part === start && l.leg === home.leg) return path;
      if (l.part !== part && into(l) > most) {
        most = into(l);
        next = l.part;
      }
    }
    if (!next || next === start || path.includes(next)) return path;
    path.push(next);
    part = next;
  }
}

/** Whether two parts take their current from the same point, and send it on to the same point. */
export function sideBySide(amps: Float64Array, a: CompiledPart, b: CompiledPart): boolean {
  const ends = (p: CompiledPart): string => {
    const legs = p.legs.map((l, i) => ({ net: l.net, amps: amps[p.legBase + i]! }));
    legs.sort((q, r) => q.amps - r.amps);
    return `${legs[0]!.net} ${legs.at(-1)!.net}`;
  };
  return ends(a) === ends(b);
}

/** The part on a leg's net that brings the most current to it (or takes the most away). */
export function busiest(
  nl: Netlist,
  amps: Float64Array,
  part: CompiledPart,
  leg: number,
  types: string[],
): CompiledPart | null {
  let best: CompiledPart | null = null;
  let most = 0;
  for (const l of legsOn(nl, part.legs[leg]!.net)) {
    const a = Math.abs(amps[l.part.legBase + l.leg]!);
    if (l.part === part || !types.includes(l.part.type) || a < most) continue;
    most = a;
    best = l.part;
  }
  return best;
}
