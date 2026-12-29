/**
 * Trying out what somebody built for a challenge. That happens on a copy of their bench, where
 * the judge turns the knobs, holds the buttons and reads what it needs. How a circuit does its job
 * is nobody's business: whatever works is right.
 */
import {
  cloneCircuit,
  hasName,
  PART_DEFS,
  partLabels,
  type Circuit,
  type Diagnostic,
  type PartInstance,
} from '../../engine';
import { Lab, OutOfPatience } from '../lab';
import { V } from '../words';
import type { Challenge, Finding, Row, Table, Verdict } from './types';

export class Attempt extends Lab {
  readonly findings: Finding[] = [];
  /** What the lights did, for challenges with a table. */
  rows: Row[] | undefined;
  /** What was pushed too hard at any time, by its headline. */
  readonly strained = new Map<string, Diagnostic>();

  override run(seconds: number): this {
    super.run(seconds);
    for (const w of this.warnings) if (w.severity !== 'info') this.strained.set(w.title, w);
    return this;
  }

  /** Let things settle, and then look at them for a moment. */
  settle(seconds = 0.3): this {
    return this.run(seconds).run(0.05);
  }

  /** Write down what was found: `good` when it is as it should be, `bad` when it isn't. */
  expect(ok: boolean, good: string, bad: string): boolean {
    this.findings.push({ ok, text: ok ? good : bad });
    return ok;
  }

  /** Take a part out, or put it back. */
  without(id: string, gone = true): this {
    return this.set(id, { dead: gone ? 'burnt' : '' });
  }
}

/** Where current can come from. Nobody may bring more of these than there were. */
const SOURCES = new Set(['battery', 'supply', 'solar', 'generator']);

/** What doesn't count as a part of the circuit: it only holds or shows things. */
const EXTRAS = new Set(['breadboard', 'ground', 'meter', 'scope', 'flag', 'clamp']);

/** How long the judge has for all of it, in real time (ms). */
const PATIENCE = 12_000;

/** What a part is called in the middle of a sentence. */
const say = (type: string): string => {
  const { name } = PART_DEFS[type]!;
  // ("Light bulb" becomes "light bulb", but "LED" stays as it is.)
  return /^[A-Z][a-z]/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
};

/**
 * Find the parts the task is about on somebody's bench, and give them the ids they had at the
 * beginning. By their name first: a new one with the old name is as good. Then by where they came
 * from, for one that got another name, and last because there is no other of its kind.
 */
function cast(start: Circuit, copy: Circuit): Finding[] {
  const lost: Finding[] = [];
  const taken = new Set<PartInstance>();
  const roles = start.parts.filter((p) => hasName(p) || SOURCES.has(p.type));
  const free = (type: string): PartInstance[] => copy.parts.filter((p) => p.type === type && !taken.has(p));
  const found = new Map<string, PartInstance>();
  for (const pick of [
    (role: PartInstance) => hasName(role) && free(role.type).find((p) => p.label === role.label),
    (role: PartInstance) => free(role.type).find((p) => p.id === role.id),
    (role: PartInstance) => (free(role.type).length === 1 ? free(role.type)[0] : undefined),
  ])
    for (const role of roles) {
      const part = !found.has(role.id) && pick(role);
      if (!part) continue;
      found.set(role.id, part);
      taken.add(part);
    }
  for (const role of roles) {
    if (found.has(role.id)) continue;
    const text = hasName(role)
      ? `${role.label} is missing. Undo until that ${say(role.type)} is back, or give its name to another one.`
      : `The ${say(role.type)} is missing. It has to work with that one.`;
    lost.push({ ok: false, text });
  }
  for (const p of copy.parts)
    if (SOURCES.has(p.type) && !taken.has(p))
      lost.push({ ok: false, text: `There is another ${say(p.type)} on the bench. It has to work without.` });
  // (Nothing refers to a part by its id: legs join what is where they are.)
  copy.parts.forEach((p, k) => (p.id = `other${k}`));
  for (const [id, part] of found) part.id = id;
  // The sources are as they were, and full.
  for (const role of roles)
    if (SOURCES.has(role.type) && found.has(role.id)) found.get(role.id)!.props = { ...role.props };
  return lost;
}

/** How many parts there are, not counting what only holds or shows things. */
export const countParts = (c: Circuit): number => c.parts.filter((p) => !EXTRAS.has(p.type)).length;

/** Whether two circuits are laid out alike: then it is the way that was shown, and not one's own. */
export function sameWay(a: Circuit, b: Circuit): boolean {
  const layout = (c: Circuit): string =>
    JSON.stringify([
      c.parts.map((p) => `${p.type} ${p.x} ${p.y} ${p.rot}`).sort(),
      c.wires.map((w) => `${w.a} ${w.b}`).sort(),
    ]);
  return layout(a) === layout(b);
}

/** Try a circuit out. */
export function judge(challenge: Challenge, circuit: Circuit): Verdict {
  const start = challenge.bench(false);
  const parts = Math.max(0, countParts(circuit) - countParts(start));
  const copy = cloneCircuit(circuit);
  const names = partLabels(copy);
  const dead = copy.parts.filter((p) => p.props.dead || p.props.blown);
  if (dead.length)
    return {
      solved: false,
      parts,
      findings: dead.map((p) => ({
        ok: false,
        text: `${names.get(p.id)} is broken. Put in a new one first.`,
      })),
    };
  const lost = cast(start, copy);
  if (lost.length) return { solved: false, parts, findings: lost };

  const t = new Attempt(copy, PATIENCE);
  let { findings } = t;
  try {
    challenge.check(t);
  } catch (e) {
    if (!(e instanceof OutOfPatience)) throw e;
    findings.push({
      ok: false,
      text: 'Something in it changes so quickly that the judge ran out of patience. Look for something that oscillates.',
    });
  }
  const trouble = ({ title, fix }: Diagnostic): Finding => ({
    ok: false,
    text: `${title}. ${fix ?? ''}`.trim(),
  });
  // When something broke, that explains all the rest.
  if (t.broken.length) findings = t.broken.map((b) => trouble(b.why));
  else findings.push(...[...t.strained.values()].map(trouble));
  return {
    solved: findings.length > 0 && findings.every((f) => f.ok),
    parts,
    findings,
    ...(t.rows ? { rows: t.rows } : {}),
  };
}

export const between = (x: number, low: number, high: number): boolean => x >= low && x <= high;

// ------------------------------------------------------------------ yes and no

/** A light with less than this (A) is dark, and with more than that it shines. */
export const DARK = 1e-4;
export const LIT = 1e-3;

/** Whether an LED shines: yes, no, or null for a glow that is neither. */
export function shines(t: Lab, id: string): boolean | null {
  const amps = t.amps(`${id}.a`);
  return amps >= LIT ? true : amps <= DARK ? false : null;
}

/** Every way to set so many switches: no no, no yes, yes no, yes yes. */
export const ways = (switches: number): boolean[][] =>
  Array.from({ length: 2 ** switches }, (_, k) =>
    Array.from({ length: switches }, (_, i) => !!((k >> (switches - 1 - i)) & 1)),
  );

/**
 * A challenge with a table: some slide switches that say yes or no, and lights that have to give the
 * right answers. A switch says what is at its middle leg, so there is nothing to be gained by
 * swapping its wires.
 */
export function gate(table: Table): Pick<Challenge, 'table' | 'check'> {
  const { inputs, outputs, rule } = table;
  const check = (t: Attempt): void => {
    const rows: Row[] = [];
    for (const way of ways(inputs.length)) {
      inputs.forEach((id, i) => t.set(id, { right: way[i]! }));
      t.settle();
      const full = t.volts('V.+', 'V.-');
      if (full < 5) {
        const who = inputs.map((id, i) => `${id} says ${way[i] ? 'yes' : 'no'}`).join(' and ');
        const text = `When ${who}, only ${V(full)} are left of the battery's 9 V. That is a short circuit.`;
        return void t.expect(false, '', text);
      }
      const said = inputs.map((id) => t.volts(`${id}.c`, 'V.-') / full);
      const unclear = said.findIndex((s) => between(s, 0.3, 0.7));
      if (unclear >= 0) {
        const volts = V(said[unclear]! * full);
        return void t.expect(false, '', `${inputs[unclear]} is at ${volts}, which is neither yes nor no.`);
      }
      rows.push({ inputs: said.map((s) => s > 0.5), got: outputs.map((id) => shines(t, id)) });
    }
    const stuck = inputs.findIndex((_, i) => rows.every((r) => r.inputs[i] === rows[0]!.inputs[i]));
    if (stuck >= 0) {
      const same = rows[0]!.inputs[stuck] ? 'yes' : 'no';
      const text = `${inputs[stuck]} says ${same} whichever way its switch is. One outer leg belongs on −, the other one on +.`;
      return void t.expect(false, '', text);
    }
    const value = (r: Row): number => r.inputs.reduce((sum, on) => sum * 2 + +on, 0);
    t.rows = rows.sort((a, b) => value(a) - value(b));
    const right = rows.filter((r) => rule(...r.inputs).every((want, i) => want === r.got[i])).length;
    t.expect(
      right === rows.length,
      'Every line is right.',
      right ? `${right} of ${rows.length} lines ${right === 1 ? 'is' : 'are'} right.` : 'No line is right.',
    );
  };
  return { table, check };
}
