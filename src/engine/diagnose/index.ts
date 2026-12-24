/** Diagnostics: why something broke (or is about to), and what would help. */
import type { DeviceEvent } from '../devices';
import type { Simulator } from '../sim/simulator';
import type { Diagnostic } from '../types';
import { Case } from './case';
import { explain } from './explain';

export { applyChange, mended, turnedRound } from './apply';
export { Monitor } from './monitor';

/** Explain why a part broke, from the simulator's own report of it. */
export function explainDamage(sim: Simulator, e: Extract<DeviceEvent, { kind: 'damage' }>): Diagnostic {
  const c = new Case(sim, e.moment ?? sim.moment(), e.part, e.facts, true);
  // Something always comes back for a part that broke.
  return { ...explain(c, e.code)!, time: e.time };
}
