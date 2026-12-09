import { CircuitBuilder } from '../../../src/engine/builder';
import { compileNetlist } from '../../../src/engine/netlist';
import { Simulator, type SimOptions } from '../../../src/engine/sim/simulator';
import type { Props } from '../../../src/engine/types';

/**
 * A battery and a chain of parts in series, wired leg to leg off the breadboard:
 * + → part 1 → part 2 → … → −. Each entry is [type, props, entry leg, exit leg].
 */
export function series(battery: Props, chain: [string, Props, string, string][]) {
  const b = new CircuitBuilder();
  const bat = b.part('battery', 0, 0, battery);
  const ids = chain.map(([type, props], i) => b.part(type, 10 + i * 10, 10, props));
  let from: [string, string] = [bat, '+'];
  chain.forEach(([, , inLeg, outLeg], i) => {
    b.connect(from[0], from[1], ids[i]!, inLeg);
    from = [ids[i]!, outLeg];
  });
  b.connect(from[0], from[1], bat, '-');
  return { b, bat, ids };
}

export function simulate(b: CircuitBuilder, opts?: SimOptions) {
  return new Simulator(compileNetlist(b.circuit), opts);
}

/** An ideal battery (no internal resistance) of a kind. */
export const ideal = (kind = '9v'): Props => ({ kind, rint: 0 });
