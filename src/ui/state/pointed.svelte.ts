/**
 * What the pointer is on, shared by the views so that all of them can point it out: the symbol of
 * the part under it, the metal on the bench that is a single line in the schematic, or the name of
 * a part in what the narrator says.
 */
import type { Netlist } from '../../engine';

/** One leg says which net is meant, even after the nets were counted again. */
export interface NetName {
  part: string;
  leg: number;
}

type Place = 'bench' | 'diagram' | 'words';

class Pointed {
  part = $state<string | null>(null);
  net = $state.raw<NetName | null>(null);
  /** Where it is over: a view shows its own things in its own way. */
  from = $state<Place | null>(null);

  set(from: Place, part: string | null, net: NetName | null): void {
    this.from = part || net ? from : null;
    if (this.part !== part) this.part = part;
    if (this.net?.part !== net?.part || this.net?.leg !== net?.leg) this.net = net;
  }

  /** The pointer left a view (which only counts if it was over it). */
  clear(from: Place): void {
    if (this.from === from) this.set(from, null, null);
  }
}

export const pointed = new Pointed();

/** The number of the net a leg is in. */
export function findNet(nl: Netlist, name: NetName | null): number | null {
  if (!name) return null;
  return nl.parts[nl.partIndex.get(name.part) ?? -1]?.legs[name.leg]?.net ?? null;
}

/** A leg to call a net by. */
export function nameNet(nl: Netlist, net: number | undefined): NetName | null {
  const leg = net === undefined ? undefined : nl.nets[net]?.legs[0];
  return leg ? { part: nl.parts[leg.part]!.id, leg: leg.leg } : null;
}
