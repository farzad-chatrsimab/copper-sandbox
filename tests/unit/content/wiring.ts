/** Is a ready-made circuit put together with care? For scenarios and challenges alike. */
import { expect } from 'vitest';
import {
  bodyOf,
  compileNetlist,
  holesOf,
  legNet,
  legsOf,
  PART_DEFS,
  type Circuit,
} from '../../../src/engine';

/** Every wire ends in a hole or at a leg, and nothing stands on top of something else. */
export function expectNeat(c: Circuit, id: string): void {
  const points = new Set(c.parts.flatMap((p) => [...legsOf(p), ...holesOf(p)].map((q) => `${q.x},${q.y}`)));
  for (const w of c.wires) for (const end of [w.a, w.b]) expect(points.has(end.join()), id).toBe(true);
  const bodies = c.parts
    .filter((p) => PART_DEFS[p.type]!.category !== 'board' && !['clamp', 'flag'].includes(p.type))
    .map((p) => ({ id: p.id, r: bodyOf(p) }));
  for (const a of bodies)
    for (const b of bodies) {
      if (a.id >= b.id) continue;
      const w = Math.min(a.r.x + a.r.w, b.r.x + b.r.w) - Math.max(a.r.x, b.r.x);
      const h = Math.min(a.r.y + a.r.h, b.r.y + b.r.h) - Math.max(a.r.y, b.r.y);
      expect(Math.min(w, h), `${id}: ${a.id} and ${b.id}`).toBeLessThan(1.3);
    }
}

/** No leg is loose, unless it may be. */
export function expectComplete(c: Circuit, id: string): void {
  const nl = compileNetlist(c);
  expect(nl.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  for (const p of c.parts) {
    for (const l of legsOf(p)) {
      if (l.optional) continue;
      const net = nl.nets[legNet(nl, p.id, l.name)]!;
      const others = nl.parts.flatMap((q) => q.legs.filter((k) => nl.nets[k.net] === net));
      expect(others.length, `${id}: ${p.id}.${l.name}`).toBeGreaterThan(1);
    }
  }
}
