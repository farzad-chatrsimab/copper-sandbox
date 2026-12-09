import { describe, expect, it } from 'vitest';
import { distributeCurrents } from '../../../src/engine/sim/currents';

describe('distributeCurrents', () => {
  it('carries the whole current along a chain', () => {
    // 0 —— 1 —— 2 —— 3, 10 mA in at 0, out at 3.
    const g = {
      n: 4,
      edges: [
        { a: 0, b: 1 },
        { a: 1, b: 2 },
        { a: 3, b: 2 },
      ],
    };
    const i = distributeCurrents(g, [0.01, 0, 0, -0.01]);
    expect(i[0]).toBeCloseTo(0.01, 12);
    expect(i[1]).toBeCloseTo(0.01, 12);
    expect(i[2]).toBeCloseTo(-0.01, 12);
  });

  it('splits a current between two wires side by side', () => {
    const g = {
      n: 2,
      edges: [
        { a: 0, b: 1 },
        { a: 0, b: 1 },
      ],
    };
    const i = distributeCurrents(g, [1, -1]);
    expect(i[0]).toBeCloseTo(0.5, 12);
    expect(i[1]).toBeCloseTo(0.5, 12);
  });

  it('keeps current conserved at every point', () => {
    // A strip with a branch: 0—1—2, 1—3; in at 0, out at 2 and 3.
    const g = {
      n: 4,
      edges: [
        { a: 0, b: 1 },
        { a: 1, b: 2 },
        { a: 1, b: 3 },
      ],
    };
    const i = distributeCurrents(g, [3, 0, -1, -2]);
    expect(i[0]).toBeCloseTo(3, 12);
    expect(i[1]).toBeCloseTo(1, 12);
    expect(i[2]).toBeCloseTo(2, 12);
  });

  it('handles a single point and separate islands', () => {
    expect(distributeCurrents({ n: 1, edges: [] }, [0])).toHaveLength(0);
    const g = {
      n: 4,
      edges: [
        { a: 0, b: 1 },
        { a: 2, b: 3 },
      ],
    };
    const i = distributeCurrents(g, [1, -1, -2, 2]);
    expect(i[0]).toBeCloseTo(1, 12);
    expect(i[1]).toBeCloseTo(-2, 12);
  });
});
