/** What the explanations are made with. */
import type { CompiledPart } from '../netlist';
import { heatSpec } from '../parts/heat';
import type { FixAction, Props, Severity } from '../types';
import { LED_RATED_CURRENT } from '../parts/models';
import type { Case, ResistorFix } from './case';
import { inSeries } from './trace';
import { A, V, celsius, ohm } from './words';

export interface Explanation {
  title: string;
  detail: string;
  fix?: string;
  actions?: FixAction[];
  severity?: Severity;
  /** Everyone involved, if it isn't just the one part. */
  parts?: string[];
}

export type Explain = (c: Case, code: string) => Explanation | null;

export const f = (c: Case, key: string): number => c.facts[key] ?? 0;

/** Where the heat is heading, for a part that is still alive. */
export function outlook(c: Case): string {
  const spec = heatSpec(c.part.type, c.part.props);
  const final = f(c, 'settles');
  if (c.broken || !spec || !final) return '';
  if (final > spec.fail) return ' Like this it gets hotter and hotter until it burns out.';
  return ` It will settle at about ${celsius(final)}, ${
    final > spec.smoke ? 'hot enough to smoke' : `and it's made for ${celsius(spec.max)} at most`
  }.`;
}

export const hot = (c: Case, broke = 'burned out'): string => `${c.name} ${c.say(broke, 'is overheating')}`;

/** What a function generator gives two legs of a part at the top and at the bottom of its wave. */
export const swing = (c: Case, source: string, plus: string, minus: string, props: Props = {}): number[] =>
  [1, -1].map((hold) => {
    const t = c.scene.try([{ part: source, props: { ...props, hold } }]);
    return t.settle() ? t.volts(c.id, plus, minus) : 0;
  });

/**
 * The function generator that pushes now one way and now the other through two legs of a part, if
 * there is one. Turning the part round is no help then.
 */
export const swinging = (c: Case, plus: string, minus: string): CompiledPart | undefined =>
  c.scene.netlist.parts.find((p) => {
    if (p.type !== 'generator') return false;
    const volts = swing(c, p.id, plus, minus);
    return Math.min(...volts) < -0.3 && Math.max(...volts) > 0.3;
  });

/** The resistor in series with one leg, if there is one. */
export const resistorAt = (c: Case, leg: string): CompiledPart | null =>
  inSeries(c.scene.netlist, c.part, c.leg(leg)).find((p) => p.type === 'resistor') ?? null;

/** What an LED leaves for its resistor, and the sum that gives the resistor. */
export function share(r: ResistorFix): { left: number; sum: string } {
  // Worked out from the rounded number people see, so they can check it on a calculator.
  const left = Number((r.exact * LED_RATED_CURRENT).toPrecision(2));
  const exact = left / LED_RATED_CURRENT;
  const size =
    Math.abs(r.ohms / exact - 1) < 1e-6
      ? ''
      : `, and ${ohm(r.ohms)} is the ${r.ohms > exact * 1.02 ? 'next size up' : 'closest size'}`;
  return { left, sum: `${V(left)} ÷ ${A(LED_RATED_CURRENT)} = ${ohm(exact)}${size}` };
}
