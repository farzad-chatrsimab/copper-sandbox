/**
 * A small fluent helper for building circuits in code: starter circuits, scenarios,
 * challenges and tests all use it.
 *
 *   const b = new CircuitBuilder('First light');
 *   const bat = b.part('battery', 0, 0, { kind: '9v' });
 *   const led = b.part('led', 10, 0);
 *   const r = b.part('resistor', 4, 6, { ohms: 470 });
 *   b.connect(bat, '+', r, 'a').connect(r, 'b', led, 'a').connect(led, 'k', bat, '-');
 */
import { emptyCircuit, nextLabel } from './circuit';
import { legsOf } from './geometry';
import { PART_DEFS, resolveProps } from './parts/defs';
import type { Circuit, PartInstance, Props, Pt, Rot } from './types';

export class CircuitBuilder {
  readonly circuit: Circuit;
  private n = 0;
  private w = 0;
  private notes = 0;

  constructor(name = 'Untitled circuit') {
    this.circuit = emptyCircuit(name);
  }

  /** Add a part with its first leg at (x, y); returns its id. */
  part(
    type: string,
    x: number,
    y: number,
    props: Props = {},
    opts: { rot?: Rot; label?: string; id?: string } = {},
  ) {
    const def = PART_DEFS[type];
    if (!def) throw new Error(`Unknown part type ${type}`);
    const id = opts.id ?? `p${++this.n}`;
    const part: PartInstance = {
      id,
      type,
      x,
      y,
      rot: opts.rot ?? 0,
      props: resolveProps(def, props),
      label: opts.label ?? nextLabel(this.circuit, type),
    };
    this.circuit.parts.push(part);
    return id;
  }

  /** Where a part's leg is. */
  leg(partId: string, leg: string): Pt {
    const part = this.circuit.parts.find((p) => p.id === partId);
    if (!part) throw new Error(`No part ${partId}`);
    const l = legsOf(part).find((q) => q.name === leg);
    if (!l) throw new Error(`${part.type} has no leg ${leg}`);
    return [l.x, l.y];
  }

  /** A wire between two grid points; returns its id. */
  wire(a: Pt, b: Pt, color = 10, path?: Pt[]): string {
    const id = `w${++this.w}`;
    this.circuit.wires.push({ id, a: [...a], b: [...b], color, ...(path ? { path } : {}) });
    return id;
  }

  /** Run a wire from one part's leg to another's. */
  connect(a: string, aLeg: string, b: string, bLeg: string, color = 10): this {
    this.wire(this.leg(a, aLeg), this.leg(b, bLeg), color);
    return this;
  }

  /** Run a wire from a part's leg to a grid point (a breadboard hole). */
  to(a: string, aLeg: string, p: Pt, color = 10): this {
    this.wire(this.leg(a, aLeg), p, color);
    return this;
  }

  note(x: number, y: number, text: string, w = 14, h = 4, color = 9): string {
    const id = `n${++this.notes}`;
    this.circuit.notes.push({ id, x, y, w, h, text, color });
    return id;
  }

  /** The part instance (for tweaking props after the fact). */
  get(partId: string): PartInstance {
    const part = this.circuit.parts.find((p) => p.id === partId);
    if (!part) throw new Error(`No part ${partId}`);
    return part;
  }
}
