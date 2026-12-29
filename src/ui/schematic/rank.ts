/**
 * Which net goes above which in a schematic: high voltages at the top, 0 V at the bottom, and
 * the rest in the order in which current passes them. Worked out from what is connected to what
 * and not from the voltages of the moment, so the drawing doesn't jump about when a switch closes.
 */
import { LU } from '../../engine/sim/matrix';
import type { Unit } from './units';

/** What every source is taken to push (any number will do). */
const PUSH = 10;
const STRONG = 1e3;
/** So that nets nothing leads to have a place as well. */
const LEAK = 1e-6;

/**
 * A height for every net, from 1 for the highest to 0 for the lowest.
 * `net(unit, pin)` numbers the nets from 0 (−1: nothing connected).
 */
export function heights(units: readonly Unit[], count: number, net: (unit: number, pin: number) => number) {
  const a = new Float64Array(count * count);
  const b = new Float64Array(count);
  for (let k = 0; k < count; k++) a[k * count + k] = LEAK;
  units.forEach((u, i) => {
    for (const path of u.paths) {
      const p = net(i, path.a);
      const q = net(i, path.b);
      const g = u.source ? STRONG : path.g;
      if (p === q) continue;
      if (p >= 0) a[p * count + p]! += g;
      if (q >= 0) a[q * count + q]! += g;
      if (p >= 0 && q >= 0) {
        a[p * count + q]! -= g;
        a[q * count + p]! -= g;
      }
      if (!u.source) continue;
      if (p >= 0) b[p]! += g * PUSH;
      if (q >= 0) b[q]! -= g * PUSH;
    }
  });
  const lu = new LU(count);
  lu.factor(a);
  const x = new Float64Array(count);
  lu.solve(b, x);
  const hi = Math.max(...x);
  const lo = Math.min(...x);
  return Array.from(x, (v) => (hi - lo > 1e-9 ? (v - lo) / (hi - lo) : 0.5));
}
