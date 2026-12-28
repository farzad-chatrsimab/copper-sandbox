/** Where the slider of a dial can stop, and how its values are written. */
import type { Knob } from '../../content/guide';
import { E24, eValues, formatSI } from '../../engine';

export type Dial = Extract<Knob, { kind: 'dial' }>;

/** Stops for every factor of ten. */
const PER_DECADE = 20;

/** Every value a dial can be turned to, lowest first. */
export function stops({ from, to, at, unit, log, step }: Dial): number[] {
  // Resistors come in standard values, on the bench as in the shop.
  if (log && unit === 'Ω') return eValues(from, to, E24);
  if (log) {
    const n = Math.round(Math.log10(to / from) * PER_DECADE);
    const all = Array.from({ length: n + 1 }, (_, k) =>
      Number((from * (to / from) ** (k / n)).toPrecision(2)),
    );
    // (And where it stands at first.)
    return [...new Set([...all, at])].sort((a, b) => a - b);
  }
  const span = to - from;
  const by = step ?? (span <= 2 ? 0.01 : span <= 40 ? 0.1 : 1);
  return Array.from({ length: Math.round(span / by) + 1 }, (_, k) => Number((from + k * by).toFixed(3)));
}

/** The stop that is closest to a value. */
export const nearest = (all: readonly number[], x: number): number =>
  all.reduce((best, y, k) => (Math.abs(y - x) < Math.abs(all[best]! - x) ? k : best), 0);

export function dialText(x: number, unit: string): string {
  switch (unit) {
    case '%':
      return `${Math.round(x * 100)} %`;
    case 'lx':
      return `${x.toLocaleString('en-GB')} lx`;
    case '°C':
    case '':
      return `${x} ${unit}`.trim().replace('-', '−');
    default:
      return formatSI(x, unit);
  }
}
