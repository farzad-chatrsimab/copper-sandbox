/** Circuits to try a drawing on, and something to draw on without a browser. */
import {
  CircuitBuilder,
  PART_DEFS,
  PART_TYPES,
  partLegs,
  resolveProps,
  type Circuit,
} from '../../../src/engine';

export const legsOf = (type: string) => partLegs(PART_DEFS[type]!, resolveProps(PART_DEFS[type]!, {}));

/** Everything with legs. */
export const TYPES = PART_TYPES.filter((t) => legsOf(t).length > 0);

/** Circuits nobody would build: `count` random ones, always the same. */
export function* randomCircuits(count: number, seed = 1): Generator<Circuit> {
  const next = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * n);
  };
  for (let k = 0; k < count; k++) {
    const b = new CircuitBuilder('random');
    const legs: [string, string][] = [];
    const size = 1 + next(10);
    for (let i = 0; i < size; i++) {
      const type = TYPES[next(TYPES.length)]!;
      const id = b.part(type, i * 40, 0);
      for (const l of legsOf(type)) legs.push([id, l.name]);
    }
    const homes: [string, string][] = [];
    for (const leg of legs) {
      if (next(12) === 0) continue;
      const home = next(2 + size);
      if (homes[home]) b.connect(...homes[home]!, ...leg);
      else homes[home] = leg;
    }
    yield b.circuit;
  }
}

/** A canvas that only checks what it is told to draw: `bad` lists everything that isn't a place. */
export function paper() {
  const bad: string[] = [];
  let strokes = 0;
  const props: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(props, {
    get: (_, name) => {
      if (name in props) return props[name];
      return (...args: unknown[]) => {
        strokes++;
        if (args.some((a) => typeof a === 'number' && !Number.isFinite(a)))
          bad.push(`${String(name)}(${args.join()})`);
        return { addColorStop: () => {} };
      };
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, bad, strokes: () => strokes };
}
