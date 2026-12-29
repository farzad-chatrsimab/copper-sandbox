/** Numbers and names the way the explanations write them. */
import type { CompiledPart } from '../netlist';
import { eValues, formatSI } from '../units';

export const A = (x: number): string => formatSI(x, 'A', 2);
/** Volts and watts stay volts and watts down to a tenth: easier to compare with a rating. */
const plain = (x: number, unit: string): string =>
  x >= 0.0995 && x < 1 ? `${Number(x.toPrecision(2))} ${unit}` : formatSI(x, unit, 2);
export const V = (x: number): string => plain(x, 'V');
export const W = (x: number): string => plain(x, 'W');
export const ohm = (x: number): string => formatSI(x, 'Ω');
export const celsius = (x: number): string => `${Math.round(x)} °C`;

/** Resistor power ratings in the drawer (W), and how people write them. */
const RATINGS: [number, string][] = [
  [0.125, '⅛ W'],
  [0.25, '¼ W'],
  [0.5, '½ W'],
  [1, '1 W'],
  [2, '2 W'],
];

export const rating = (watts: number): string => RATINGS.find(([w]) => w === watts)?.[1] ?? W(watts);

/** The smallest resistor rating (¼ W or more) that takes this much heat with a little to spare. */
export const ratingFor = (watts: number): number | null =>
  RATINGS.find(([w]) => w >= 0.25 && w >= watts * 1.2)?.[0] ?? null;

/** The next standard value up (a hair over the one below doesn't count). */
export const nextUp = (ohms: number): number => eValues(ohms * 0.98, ohms * 2)[0]!;

/** "a resistor", "an LED": how the word after it sounds decides. */
export const an = (thing: string): string =>
  /^([AEIOUaeiou]|8|11\b|18\b|[FHLMNRSX][A-Z])/.test(thing) ? `an ${thing}` : `a ${thing}`;

/** "SW1", "SW1 and R1", "SW1, R1 and LED1". */
export function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "R1 (47 Ω)", or just the label for parts without a resistance. */
export const named = (p: CompiledPart): string =>
  p.type === 'resistor' ? `${p.label} (${ohm(p.props.ohms as number)})` : p.label;
