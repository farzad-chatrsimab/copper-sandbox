import { describe, expect, it } from 'vitest';
import { CircuitBuilder, cloneCircuit, normalizeCircuit, PART_DEFS } from '../../../src/engine';
import { flip, turn, turnTo } from '../../../src/ui/bench/hands';
import { knobAt } from '../../../src/ui/bench/instruments';
import { doc } from '../../../src/ui/state/doc.svelte';

/** Put a single part on the bench. */
function alone(type: string, rot: 0 | 1 | 2 | 3 = 0) {
  const b = new CircuitBuilder('Alone');
  b.part(type, 6, 6, {}, { id: 'x' });
  b.circuit.parts[0]!.rot = rot;
  doc.load(b.circuit);
  return () => doc.circuit.parts[0]!;
}

/** What it says makes sense, and what it did is a setting that a saved circuit could have, too. */
function check(says: string | null, what: string): void {
  if (says !== null) expect(says, what).toMatch(/^[^ ].*[.]$/);
  expect(says ?? '', what).not.toMatch(/undefined|null|NaN|vpp|\[object/);
  const { circuit, problems } = normalizeCircuit(cloneCircuit(doc.circuit));
  expect(problems, what).toEqual([]);
  expect(circuit.parts[0]!.props, what).toEqual(doc.circuit.parts[0]!.props);
}

describe('working a part by hand', () => {
  it.each(Object.keys(PART_DEFS))('%s: whatever is clicked or turned, its settings stay sound', (type) => {
    for (const rot of [0, 1, 2, 3] as const) {
      const part = alone(type, rot);
      const box = doc.scene.bounds()!;
      const seen = new Set<string | null>();
      for (let y = box.y; y <= box.y + box.h; y += 1 / 4)
        for (let x = box.x; x <= box.x + box.w; x += 1 / 4) {
          const knob = knobAt(part(), { x, y });
          if (seen.has(knob)) continue;
          seen.add(knob);
          const what = `${type} turned ${rot}, on ${knob}`;
          check(flip(part(), 'X1', knob) || null, what);
          // Up and down again, and all the way to both ends.
          for (const up of [true, false, true])
            for (let k = 0; k < 90; k++) {
              const says = turn(part(), 'X1', up, knob);
              if (k === 0 || k > 87) check(says, what);
              if (says === null) break;
            }
        }
    }
  });

  it('a click on the voltage knob of a function generator leaves the wave alone', () => {
    const part = alone('generator');
    expect(flip(part(), 'FG1', 'vpp')).toBe('Scroll over this knob to set how high the wave of FG1 is.');
    expect(part().props.wave).toBe('sine');
    expect(flip(part(), 'FG1', 'square')).toBe('FG1 makes a square wave.');
    expect(part().props.wave).toBe('square');
    expect(turn(part(), 'FG1', true, 'vpp')).toBe('FG1: 6.5 V from bottom to top.');
    expect(part().props.vpp).toBe(6.5);
  });

  it('a knob stops at its ends', () => {
    const part = alone('pot');
    expect(turnTo(part(), 'RV1', 1.7)).toBe('RV1 knob: 100 %.');
    expect(turnTo(part(), 'RV1', -3)).toBe('RV1 knob: 0 %.');
    expect(part().props.turn).toBe(0);
  });
});
