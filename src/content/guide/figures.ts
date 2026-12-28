/** What the moving pictures of the Field Guide are made of. */
import { CircuitBuilder, formatSI, type Circuit, type Props, type Pt, type Rot } from '../../engine';
import { SLOT } from '../../styles/palette';
import { Lab } from '../lab';
import type { Demo, Knob, Settings } from './types';

/**
 * A circuit that nobody sees as a whole, for a look inside one of its parts: only what is joined
 * to what matters. `loose({ V: ['battery', { kind: 'aa' }], … }, 'V.+ R.a', 'R.b V.-')`
 *
 * What stands around the part may be tougher than anything you can buy: a resistor for 1000 W.
 */
export function loose(
  parts: Record<string, [type: string, props?: Props]>,
  ...nets: string[]
): () => Circuit {
  return () => {
    const b = new CircuitBuilder('');
    // (Far apart, so that nothing touches by chance.)
    Object.entries(parts).forEach(([id, [type, props]], k) => {
      b.part(type, 0, 40 * k, props, { id });
      Object.assign(b.circuit.parts.at(-1)!.props, props);
    });
    for (const net of nets) {
      const at = net.split(' ').map((leg) => b.leg(...(leg.split('.') as [string, string])));
      for (let k = 1; k < at.length; k++) b.wire(at[k - 1]!, at[k]!);
    }
    return b.circuit;
  };
}

/**
 * A circuit laid out on the bare bench, with no breadboard to get in the way of the idea. Wires go
 * from leg to leg by way of the points in between: `['V.+', [2, 0], 'R.a']`. Others can join them
 * at their ends, but not at the points in between.
 */
export function mat(
  parts: Record<string, [type: string, x: number, y: number, props?: Props, rot?: Rot]>,
  ...wires: (string | Pt)[][]
): () => Circuit {
  return () => {
    const b = new CircuitBuilder('');
    for (const [id, [type, x, y, props, rot]] of Object.entries(parts))
      b.part(type, x, y, props, { id, rot });
    const at = (p: string | Pt): Pt =>
      typeof p === 'string' ? b.leg(...(p.split('.') as [string, string])) : p;
    for (const way of wires) {
      const pts = way.map(at);
      const color = way.some((p) => /\.\+$/.test(String(p)))
        ? SLOT.BRICK
        : way.some((p) => /\.-$/.test(String(p)))
          ? SLOT.SKY
          : SLOT.AMBER;
      b.wire(pts[0]!, pts[pts.length - 1]!, color, pts.slice(1, -1));
    }
    return b.circuit;
  };
}

/**
 * A way to − for what hangs behind an open contact, so that it really goes down to 0 V. (Even an
 * open switch leaks a little, and that is enough to lift an LED by a volt. True, but it isn't what
 * these pages are about.)
 */
export const DRAIN: [type: string, props: Props] = ['resistor', { ohms: 100_000 }];

type Range = [from: number, to: number, at: number];

const setting = (part: string, prop: string) => (x: unknown) => ({ [part]: { [prop]: x } }) as Settings;

/** A dial for one setting of a part. */
export const dial = (
  label: string,
  [part, prop]: [string, string],
  [from, to, at]: Range,
  unit: string,
  more: { log?: boolean; step?: number; set?: (x: number) => Settings } = {},
): Knob => ({ kind: 'dial', label, from, to, at, unit, set: setting(part, prop), ...more });

export const volts = (part: string, range: Range, label = 'Voltage'): Knob =>
  dial(label, [part, 'volts'], range, 'V');

export const ohms = (part: string, range: Range, label = 'Resistance'): Knob =>
  dial(label, [part, 'ohms'], range, 'Ω', { log: true });

export const lever = (label: string, part: string, prop: string, on = false): Knob => ({
  kind: 'switch',
  label,
  on,
  set: setting(part, prop),
});

export const choice = (
  label: string,
  part: string,
  prop: string,
  at: string,
  choices: [value: string, name: string][],
): Knob => ({
  kind: 'choice',
  label,
  at,
  choices,
  // (Some settings are numbers: 0.25 W.)
  set: (v) => setting(part, prop)(Number.isNaN(Number(v)) ? v : Number(v)),
});

export const hold = (label: string, part: string): Knob => ({ kind: 'button', label, part });

/** Turn a knob of a demo: a number, on or off, or one of its choices. */
export function turn(lab: Lab, knob: Knob, to: number | boolean | string): void {
  if (knob.kind === 'button') return void lab.press(knob.part, to === true);
  const settings =
    knob.kind === 'dial'
      ? knob.set(to as number)
      : knob.kind === 'switch'
        ? knob.set(!!to)
        : knob.set(String(to));
  for (const [id, props] of Object.entries(settings)) lab.set(id, props);
}

/** Where a knob stands at first. */
export const start = (knob: Knob): number | boolean | string =>
  knob.kind === 'button' ? false : knob.kind === 'switch' ? knob.on : knob.at;

/** A demo's circuit with every knob where it stands at first. */
export function setUp(demo: Demo): Lab {
  const lab = new Lab(demo.circuit());
  for (const k of demo.knobs) turn(lab, k, start(k));
  return lab;
}

// ------------------------------------------------------------------ numbers in words

/** What leaks through things that are off counts as nothing. */
const shown = (x: number, least: number, unit: string): string =>
  formatSI(Math.abs(x) < least ? 0 : Math.abs(x), unit).replace('-', '−');

export const A = (amps: number): string => shown(amps, 1e-6, 'A');
export const V = (volts: number): string => (volts < -1e-3 ? '−' : '') + shown(volts, 1e-3, 'V');
export const W = (watts: number): string => shown(watts, 1e-6, 'W');
export const R = (ohms: number): string => shown(ohms, 1e-3, 'Ω');
