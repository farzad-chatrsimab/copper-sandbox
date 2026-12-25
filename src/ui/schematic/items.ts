/**
 * What there is to draw, before anything gets a place: the symbols of each separate circuit, and
 * which nets their pins are on. The schematic and the picture of the charges both start here.
 */
import type { Netlist } from '../../engine';
import type { Item } from './arrange';
import { heights } from './rank';
import { unitsOf, type Unit } from './units';

/** Symbols that have something to do with each other. */
export interface Island {
  /** Their pins count the nets from 0, in the order of `names`. */
  items: Item[];
  /** The numbers those nets have in the netlist. */
  names: number[];
  /** How high up each of them belongs: 1 for the highest, 0 for the lowest. */
  height: number[];
}

/** The net a pin of a symbol is on, by its number in the netlist (−1: none). */
export const netOf = (nl: Netlist, u: Unit, pin: number): number =>
  nl.parts[u.part]!.legs[u.pins[pin]!.legs[0]!]?.net ?? -1;

export function islandsOf(nl: Netlist): Island[] {
  const units = unitsOf(nl);
  // How many pins each net has in this drawing; a line needs two.
  const pins = new Array<number>(nl.nets.length).fill(0);
  for (const u of units)
    u.pins.forEach((_, k) => {
      const t = netOf(nl, u, k);
      if (t >= 0) pins[t]!++;
    });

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
    u.pins.forEach((_, k) => join(`net ${netOf(nl, u, k)}`));
  });
  const islands = new Map<number, Unit[]>();
  units.forEach((u, i) => {
    const g = find(i);
    islands.set(g, [...(islands.get(g) ?? []), u]);
  });

  return [...islands.values()].map((list) => {
    const local = new Map<number, number>();
    const items = list.map((unit): Item => {
      const nets = unit.pins.map((_, k) => {
        const t = netOf(nl, unit, k);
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
    return { items, names, height: heights(list, names.length, (u, pin) => items[u]!.nets[pin]!) };
  });
}
