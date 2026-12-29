import { describe, expect, it } from 'vitest';
import { firstCircuit } from '../../../src/circuits/starters';
import { CHALLENGES } from '../../../src/content/challenges';
import { parseLine } from '../../../src/content/rich';
import { findScenario, SCENARIOS } from '../../../src/content/scenarios';
import { times } from '../../../src/content/story/phrases';
import type { Circuit } from '../../../src/engine';
import { Stage } from './stage';

const ready = (id: string, speed = 1): Stage => new Stage(findScenario(id)!.circuit(), speed);
const one = (s: Stage, type: string): string => s.lab.circuit.parts.find((p) => p.type === type)!.id;

describe('the narrator', () => {
  it('tells what happens, and then where the current goes', () => {
    expect(new Stage(firstCircuit()).go(20).said).toEqual([
      '**LED1** lights up with 15.1 mA.',
      'A current of 15.1 mA goes round: out of **B1** at +, through **R1** and **LED1**, and back in at −.',
      'The 8.97 V of **B1** are shared out: **R1** takes 7.11 V and **LED1** 1.87 V.',
      '**R1** turns 108 mW into heat. It can take 250 mW.',
    ]);
  });

  it('says why nothing happens', () => {
    expect(ready('lingers').go(3).said).toEqual([
      'No current flows: nobody presses **SW1**. Hold it down and see.',
    ]);
    expect(ready('stairs').go(3).last).toBe(
      '**B1** is ready to push with 6 V, but there is no way round for the current.',
    );
  });

  it('tells cause and effect in one go', () => {
    const s = ready('relay').go(2).press('button').go(1);
    expect(s.last).toBe(
      '**SW1** is pressed, and **K1** pulls in with a click. **LED1** goes out, and **LED2** lights up with 14.6 mA.',
    );
    s.press('button', false).go(1);
    expect(s.last).toBe(
      '**SW1** is let go, and **K1** lets go with a click. **LED1** lights up with 15.1 mA, and **LED2** goes out.',
    );
  });

  it('mentions what the battery feels when there is nothing to see', () => {
    const s = ready('ringing').go(2).press('button').go(1);
    expect(s.last).toBe('**SW1** is pressed, and **B1** gives 86.7 mA.');
    s.press('button', false).go(1);
    expect(s.last).toMatch(
      /^\*\*SW1\*\* is let go, and \*\*L1\*\* and \*\*C1\*\* ring like a bell, with up to 8\.\d+ V\.$/,
    );
  });

  it('sees where a knob ends up, not every step on the way', () => {
    const s = ready('dimmer').go(2);
    const pot = one(s, 'pot');
    const before = s.said.length;
    for (let k = 0; k < 10; k++) s.set(pot, { turn: 0.5 + k * 0.04 }).go(0.04);
    s.go(1.2);
    expect(s.said.length - before).toBeLessThanOrEqual(2);
    expect(s.last).toMatch(
      /^\*\*RV1\*\* is turned to 86 %, and \*\*LED1\*\* gets brighter, with 3\.8\d mA\.$/,
    );
  });

  it('never tells old news', () => {
    const s = ready('relay').go(2);
    const before = s.said.length;
    // Up and down in no time: nothing is different, and nobody could have said it any faster.
    s.press('button').go(0.1).press('button', false).go(1);
    expect(s.said.length).toBe(before);
    // Whatever happens in between, in the end it is right.
    for (const last of [true, false]) {
      for (let k = 0; k < 7; k++) s.press('button', (k % 2 === 0) === last).go(0.25);
      s.go(2);
      const about = s.said.filter((line) => line.includes('LED2')).at(-1)!;
      expect(about).toContain(last ? '**LED2** lights up' : '**LED2** goes out');
    }
  });

  it('leaves time to read, but not when somebody does something', () => {
    const s = ready('digits').go(30);
    const gaps = s.lines.slice(1).map((l, k) => l.at - s.lines[k]!.at);
    expect(Math.min(...gaps)).toBeGreaterThan(3);
    s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true });
    const at = s.now / 1000;
    s.go(1);
    expect(s.lines.at(-1)!.at - at).toBeLessThan(0.5);
  });

  it('falls silent once everything is said', () => {
    const s = new Stage(firstCircuit()).go(30);
    const { length } = s.said;
    expect(s.go(20).said.length).toBe(length);
  });

  it.each([
    [1, 'blinks, 1.4 times a second'],
    [3.5, 'blinks, 4.8 times a second'],
    [8, 'blinks, 11 times a second'],
    [15, 'flickers, 21 times a second'],
  ])('counts a light that blinks %s times as fast', (faster, words) => {
    const s = ready('blinks');
    const cap = one(s, 'electrolytic');
    s.set(cap, { farads: Number(s.lab.part(cap).props.farads) / faster }).go(6);
    expect(s.said.join(' ')).toContain(words);
    // Counted by somebody with better eyes.
    const lit = s.lab.record(3, 1e-3, (l) => l.light(one(s, 'led')) > 0.4);
    const starts = lit.flatMap((on, k) => (on && k && !lit[k - 1] ? [k] : []));
    const hz = (1000 * (starts.length - 1)) / (starts.at(-1)! - starts[0]!);
    expect(parseFloat(/[\d.]+/.exec(words)![0]) / hz).toBeCloseTo(1, 1);
  });

  it('knows when a light is too fast for the eye', () => {
    const s = ready('blinks');
    const cap = one(s, 'electrolytic');
    s.set(cap, { farads: Number(s.lab.part(cap).props.farads) / 80 }).go(25);
    expect(s.said.join(' ')).not.toMatch(/blinks|flickers/);
    expect(s.said.join(' ')).toMatch(/goes on and off 1\d\d times a second\. That is too fast for your eyes/);
  });

  it('sees in slow motion what is too fast otherwise', () => {
    const s = ready('blinks', 0.01);
    const cap = one(s, 'electrolytic');
    s.set(cap, { farads: Number(s.lab.part(cap).props.farads) / 80 }).go(8);
    expect(s.said.join(' ')).toMatch(/\*\*LED1\*\* blinks, 1\d\d times a second/);
  });

  it('sees two lights take turns', () => {
    expect(ready('taking-turns').go(8).last).toMatch(
      /^\*\*LED1\*\* and \*\*LED2\*\* take turns, 1\.\d times a second\.$/,
    );
  });

  it('watches a motor and a capacitor for as long as it takes', () => {
    const s = ready('light-touch').go(4).press('button').go(5);
    expect(s.said.slice(-2)).toEqual([
      '**SW1** is pressed, and **Q1** switches on. **M1** gathers speed.',
      expect.stringMatching(/^\*\*M1\*\* turns 8,\d00 times a minute\.$/),
    ]);
    s.press('button', false).go(9);
    expect(s.said.slice(-2)).toEqual([
      '**SW1** is let go, and **Q1** switches off. **M1** runs down.',
      '**M1** stands still.',
    ]);
    const c = ready('takes-its-time').go(2);
    c.set(one(c, 'slide'), { right: true }).go(8);
    expect(c.said.slice(1, 3)).toEqual([
      '**SW1** slides over to the right, and **C1** fills up.',
      expect.stringMatching(/^\*\*C1\*\* is full, at 8\.\d+ V\.$/),
    ]);
  });

  it('says what broke, and what did it', () => {
    const s = ready('fuse-first').go(2);
    s.set(one(s, 'switch'), { on: true }).go(9);
    expect(s.said.slice(1)).toEqual([
      '**SW1** closes. **F1** blew.',
      '**LP1** goes out.',
      'No current flows any more: **F1** has blown, and all 6 V stand across it.',
    ]);
  });

  it('notices when a coil kicks', () => {
    const s = ready('coil-kick').go(1).press('button').go(1).press('button', false).go(1);
    expect(s.last).toMatch(/\*\*K1\*\* kicks back with 5\d(\.\d)? V\.$/);
  });

  it('goes back in time with everybody else', () => {
    const s = ready('relay').go(2);
    const early = s.still();
    // Time stands still there, but that is no reason to say nothing.
    s.press('button').go(2).back(early).wait(1);
    expect(s.last).toBe(
      'We are back in time, and **K1** lets go with a click. **LED1** lights up with 15.1 mA, and **LED2** goes out.',
    );
  });

  it('welcomes a new part', () => {
    const s = ready('no-resistor').go(1);
    const sw = one(s, 'switch');
    s.set(sw, { on: true }).go(2);
    expect(s.said.join(' ')).toContain('**LED2** burned out.');
    const { part } = s.lab.broken[0]!;
    s.set(sw, { on: false }).go(2).set(part, { dead: '' }).go(1);
    expect(s.last).toBe('**LED2** is as good as new.');
    const r = ready('first-light');
    const led = one(r, 'led');
    r.set(led, { dead: 'burnt' }).go(4).set(led, { dead: '' }).go(1);
    expect(r.last).toBe('The new **LED1** lights up with 15.1 mA.');
  });

  it('begins again when the power was off and on', () => {
    const s = ready('relay').go(0.05);
    const start = s.still();
    s.go(3);
    const before = s.said.length;
    for (let k = 0; k < 20; k++) s.back(start, 0.033 * k);
    expect(s.said.slice(before)).toEqual(['**LED1** lights up with 15.1 mA.']);
  });

  it('says what a tap on a button did', () => {
    const s = ready('latch').go(4);
    s.press(one(s, 'button')).go(0.1).press(one(s, 'button'), false).go(1);
    expect(s.last).toMatch(
      /^\*\*SW1\*\* is pressed for a moment, and \*\*Q1\*\* switches on\. \*\*LED1\*\* lights up/,
    );
  });

  it("doesn't tell old news to somebody who begins to listen", () => {
    const s = new Stage(firstCircuit());
    s.tell = false;
    expect(s.go(5).said).toEqual([]);
    s.tell = true;
    expect(s.go(3).said).toEqual([
      'A current of 15.1 mA goes round: out of **B1** at +, through **R1** and **LED1**, and back in at −.',
    ]);
    // What blinks is worth a word at any time.
    const b = ready('blinks');
    b.tell = false;
    b.go(5);
    b.tell = true;
    expect(b.go(1.5).said).toEqual(['**LED1** blinks, 1.4 times a second.']);
  });

  it('explains what a knob does', () => {
    expect(ready('dimmer').go(12).said).toContainEqual(
      expect.stringMatching(
        /^\*\*RV1\*\* divides the 9 V across it: there are 2\.4\d V of them at its wiper\.$/,
      ),
    );
  });

  it('can say any name', () => {
    const circuit = firstCircuit();
    circuit.parts.find((p) => p.type === 'led')!.label = 'a *very* [red](x) `one` $&';
    const s = new Stage(circuit).go(1);
    expect(parseLine(s.last)).toEqual([
      { kind: 'strong', text: 'a very red(x) one $&' },
      { kind: 'text', text: ' lights up with 15.1\u00a0mA.' },
    ]);
  });

  it('counts in plain words', () => {
    expect([0.1, 0.48, 1, 1.4, 2, 9.87, 12.3, 440, 25_000].map(times)).toEqual([
      'every 10 seconds',
      'every 2.1 seconds',
      'once a second',
      '1.4 times a second',
      'twice a second',
      '9.9 times a second',
      '12 times a second',
      '440 times a second',
      '25,000 times a second',
    ]);
  });
});

/** All there is to watch, with something done to it now and then. */
const ALL: [string, () => Circuit][] = [
  ...SCENARIOS.map((s): [string, () => Circuit] => [s.id, s.circuit]),
  ...CHALLENGES.map((c): [string, () => Circuit] => [`challenge ${c.id}`, () => c.bench(true)]),
];
const HANDS: Record<string, [string, number | boolean][]> = {
  switch: [['on', true]],
  slide: [['right', true]],
  tilt: [['tilted', true]],
  reed: [['magnet', false]],
  pot: [['turn', 0.1]],
  ldr: [['lux', 0]],
  solar: [['lux', 0]],
  phototransistor: [['lux', 0]],
  ntc: [['celsius', 60]],
  tmp36: [['celsius', 60]],
};

describe('whatever is on the bench', () => {
  it.each(ALL)('%s: whole sentences about parts that are there', (_, circuit) => {
    const s = new Stage(circuit());
    // (High notes take a while to work out.)
    const busy = s.lab.circuit.parts.some((p) => p.type === 'speaker');
    s.go(busy ? 1 : 5);
    for (const p of s.lab.circuit.parts.slice()) {
      if (busy && s.now > 4000) break;
      for (const [key, value] of HANDS[p.type] ?? [])
        s.set(p.id, { [key]: p.props[key] === value ? !value : value }).go(1.2);
      if (p.type === 'button') s.press(p.id).go(1.2).press(p.id, false).go(1.2);
    }
    const labels = new Set(s.netlist.parts.map((p) => p.label));
    for (const line of s.said) {
      expect(line).toMatch(/^(\*\*|[A-Z])/);
      expect(line).toMatch(/[^.]\.$/);
      expect(line).not.toMatch(/undefined|null|NaN|Infinity|∞| {2}|[^\d]\.\d|, and ,|OL/);
      expect(line.length, line).toBeLessThan(260);
      for (const bit of parseLine(line)) {
        if (bit.kind === 'strong') expect(labels, line).toContain(bit.text);
        else expect(bit.kind, line).toBe('text');
      }
    }
  });
});
