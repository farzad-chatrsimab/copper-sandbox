import { describe, expect, it } from 'vitest';
import { firstCircuit } from '../../../src/circuits/starters';
import { findEntry } from '../../../src/content/guide';
import { linksOf, plain } from '../../../src/content/rich';
import { findScenario } from '../../../src/content/scenarios';
import { DISCOVERIES, findDiscovery } from '../../../src/content/story';
import { CircuitBuilder } from '../../../src/engine/builder';
import type { Props } from '../../../src/engine';
import { Stage } from './stage';

const ready = (id: string): Stage => new Stage(findScenario(id)!.circuit());

/** Parts by their names, wired up leg to leg: `join('v.+', 'r.a')`. */
function build(parts: Record<string, [type: string, props?: Props]>, ...joins: [string, string][]): Stage {
  const b = new CircuitBuilder();
  Object.entries(parts).forEach(([id, [type, props]], k) => b.part(type, 14 * k, 0, props ?? {}, { id }));
  for (const [from, to] of joins) {
    const [[a, x], [z, y]] = [from.split('.'), to.split('.')] as [[string, string], [string, string]];
    b.connect(a, x, z, y);
  }
  return new Stage(b.circuit);
}

const found = (s: Stage): string[] => [...s.found.keys()].sort();

/** The discoveries that the workbench itself notices. */
const BY_THE_PAGE = ['charges', 'inside'];

describe('discoveries', () => {
  it('have something to say', () => {
    expect(new Set(DISCOVERIES.map((d) => d.id)).size).toBe(DISCOVERIES.length);
    expect(new Set(DISCOVERIES.map((d) => d.title)).size).toBe(DISCOVERIES.length);
    for (const d of DISCOVERIES) {
      expect(d.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(findDiscovery(d.id)).toBe(d);
      for (const text of [d.hint, d.text]) {
        expect(plain(text), d.id).toMatch(/^[A-Z4].*[.!?]$/);
        expect(text, d.id).not.toMatch(/[’“”]|undefined| - /);
        expect(linksOf(text), d.id).toEqual([]);
      }
      expect(d.hint.length, d.id).toBeLessThan(110);
      expect(d.text.length, d.id).toBeLessThan(230);
      for (const page of d.guide) expect(findEntry(page), `${d.id}: ${page}`).toBeDefined();
    }
    expect(DISCOVERIES.filter((d) => !d.watch).map((d) => d.id)).toEqual(BY_THE_PAGE);
  });

  it('come one at a time: the first circuit is only the first light', () => {
    expect(found(new Stage(firstCircuit()).go(8))).toEqual(['first-light']);
  });

  it('are not made by looking at a circuit without power', () => {
    const s = new Stage(firstCircuit());
    s.story.look(null, 0);
    expect(found(s)).toEqual([]);
  });
});

/** What to do to make them, and at which moment. */
const HOW: Record<string, { before?: (s: Stage) => void; stage: () => Stage; then: (s: Stage) => void }> = {
  'first-light': { stage: () => ready('dimmer'), then: (s) => s.go(0.3) },
  'one-way': {
    stage: () =>
      build(
        { v: ['battery', { kind: '9v' }], r: ['resistor', { ohms: 470 }], d: ['led'] },
        ['v.+', 'r.a'],
        ['r.b', 'd.k'],
        ['d.a', 'v.-'],
      ),
    then: (s) => s.go(1.5),
  },
  rainbow: {
    stage: () => {
      const colors = ['red', 'yellow', 'green', 'blue', 'white'];
      return build(
        {
          v: ['battery', { kind: '9v' }],
          ...Object.fromEntries(
            colors.flatMap((color) => [
              [`r-${color}`, ['resistor', { ohms: 1000 }]],
              [color, ['led', { color }]],
            ]),
          ),
        },
        ...colors.flatMap((c): [string, string][] => [
          ['v.+', `r-${c}.a`],
          [`r-${c}.b`, `${c}.a`],
          [`${c}.k`, 'v.-'],
        ]),
      );
    },
    then: (s) => s.go(0.3),
  },
  white: {
    stage: () => ready('mixing'),
    before: (s) => s.go(1),
    then: (s) => {
      for (const p of s.lab.circuit.parts) if (p.type === 'pot') s.set(p.id, { turn: 0.1 });
      s.go(1);
    },
  },
  digit: { stage: () => ready('digits'), then: (s) => s.go(1) },
  'too-fast': {
    stage: () => {
      const s = ready('blinks');
      const cap = s.lab.circuit.parts.find((p) => p.type === 'electrolytic')!;
      return s.set(cap.id, { farads: Number(cap.props.farads) / 80 });
    },
    then: (s) => s.go(2),
  },
  sun: { stage: () => ready('sun-motor'), then: (s) => s.go(2) },
  round: { stage: () => ready('both-ways'), then: (s) => s.go(0.5) },
  'both-ways': {
    stage: () => ready('both-ways'),
    before: (s) => s.go(1),
    then: (s) => s.set('left', { right: true }).set('right', { right: false }).go(1.5),
  },
  generator: {
    stage: () =>
      build(
        {
          v: ['battery', { kind: 'aa2' }],
          sw: ['switch', { on: true }],
          m: ['motor'],
          r: ['resistor', { ohms: 47 }],
          d: ['led', { color: 'red' }],
        },
        ['v.+', 'sw.a'],
        ['sw.b', 'm.a'],
        ['m.b', 'v.-'],
        ['m.a', 'r.a'],
        ['r.b', 'd.a'],
        ['d.k', 'v.-'],
      ),
    before: (s) => s.go(2),
    then: (s) => s.set('sw', { on: false }).go(0.5),
  },
  click: {
    stage: () => ready('relay'),
    before: (s) => s.go(1),
    then: (s) => s.press('button').go(0.3),
  },
  rattle: {
    stage: () =>
      build(
        { v: ['battery', { kind: '9v' }], k: ['relay', { volts: '9v' }] },
        ['v.+', 'k.com'],
        ['k.nc', 'k.c1'],
        ['k.c2', 'v.-'],
      ),
    then: (s) => s.go(1),
  },
  'concert-pitch': {
    stage: () =>
      build(
        { g: ['generator', { wave: 'sine', hz: 440, vpp: 5, offset: 0 }], s: ['speaker'] },
        ['g.+', 's.a'],
        ['s.b', 'g.-'],
      ),
    then: (s) => s.go(1),
  },
  dogs: {
    stage: () =>
      build(
        { g: ['generator', { wave: 'sine', hz: 25_000, vpp: 5, offset: 0 }], s: ['speaker'] },
        ['g.+', 's.a'],
        ['s.b', 'g.-'],
      ),
    then: (s) => s.go(0.4),
  },
  smoke: {
    stage: () => ready('no-resistor'),
    before: (s) => s.go(1),
    then: (s) => s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(1),
  },
  pop: {
    stage: () => ready('wrong-way-round'),
    before: (s) => s.go(1),
    then: (s) => s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(5),
  },
  'short-cut': {
    stage: () => build({ v: ['battery', { kind: '9v' }], sw: ['switch'] }, ['v.+', 'sw.a'], ['sw.b', 'v.-']),
    before: (s) => s.go(1),
    then: (s) => s.set('sw', { on: true }).go(1),
  },
  hero: {
    stage: () => ready('fuse-first'),
    before: (s) => s.go(1),
    then: (s) => s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(2),
  },
  'meter-fuse': {
    stage: () =>
      build(
        { v: ['battery', { kind: '9v' }], m: ['meter', { dial: 'ma' }] },
        ['v.+', 'm.v'],
        ['m.com', 'v.-'],
      ),
    then: (s) => s.go(2),
  },
  kick: {
    stage: () => ready('coil-kick'),
    before: (s) => s.go(0.5).press('button').go(1),
    then: (s) => s.press('button', false).go(0.5),
  },
  'holding-back': {
    stage: () =>
      build(
        { v: ['supply', { volts: 5, limit: 0.02 }], r: ['resistor', { ohms: 100 }] },
        ['v.+', 'r.a'],
        ['r.b', 'v.-'],
      ),
    then: (s) => s.go(1),
  },
  'too-hot': {
    stage: () =>
      build(
        {
          v: ['supply', { volts: 24, limit: 3 }],
          u: ['regulator'],
          r: ['resistor', { ohms: 22, watts: 2 }],
        },
        ['v.+', 'u.in'],
        ['u.gnd', 'v.-'],
        ['u.out', 'r.a'],
        ['r.b', 'v.-'],
      ),
    then: (s) => s.go(12),
  },
  undone: {
    stage: () => ready('no-resistor'),
    then: (s) => {
      s.go(1);
      const early = s.still();
      s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(1);
      expect(s.found.has('undone')).toBe(false);
      s.back(early);
    },
  },
  alive: { stage: () => ready('blinks'), then: (s) => s.go(5) },
  senses: {
    stage: () => ready('night-light'),
    before: (s) => s.go(1),
    then: (s) => s.set(s.lab.circuit.parts.find((p) => p.type === 'ldr')!.id, { lux: 0 }).go(1),
  },
  memory: {
    stage: () => ready('latch'),
    before: (s) => s.go(2),
    then: (s) => {
      const [on] = s.lab.circuit.parts.filter((p) => p.type === 'button');
      s.press(on!.id).go(0.4).press(on!.id, false).go(6);
    },
  },
  gate: {
    stage: () => ready('nand'),
    before: (s) => s.go(1),
    then: (s) => {
      const [a, b] = s.lab.circuit.parts.filter((p) => p.type === 'slide').map((p) => p.id) as [
        string,
        string,
      ];
      s.set(a, { right: true }).go(1).set(b, { right: true }).go(1).set(a, { right: false }).go(1);
    },
  },
  louder: { stage: () => ready('times-eleven'), then: (s) => s.go(1) },
  'more-volts': {
    stage: () =>
      build(
        {
          v: ['battery', { kind: 'aa2' }],
          l: ['inductor', { henries: 0.1 }],
          sw: ['button'],
          d: ['diode', { model: '1N4001' }],
          c: ['electrolytic', { farads: 1e-4, volts: 25 }],
        },
        ['v.+', 'l.a'],
        ['l.b', 'sw.a1'],
        ['sw.b1', 'v.-'],
        ['l.b', 'd.a'],
        ['d.k', 'c.+'],
        ['c.-', 'v.-'],
      ),
    before: (s) => s.go(2),
    then: (s) => s.press('sw').go(0.5).press('sw', false).go(2),
  },
  swing: {
    stage: () => ready('ringing'),
    before: (s) => s.go(0.5).press('button').go(0.5),
    then: (s) => s.press('button', false).go(0.3),
  },
  stacked: { stage: () => ready('above-and-below'), then: (s) => s.go(1) },
  measured: { stage: () => ready('divider'), then: (s) => s.go(1.5) },
  wave: { stage: () => ready('waves-to-steady'), then: (s) => s.go(1) },
  'slow-motion': {
    stage: () => {
      const s = new Stage(firstCircuit());
      s.speed = 1e-3;
      return s;
    },
    then: (s) => s.go(2),
  },
};

describe('making a discovery', () => {
  it('is possible for every one of them', () => {
    expect([...Object.keys(HOW), ...BY_THE_PAGE].sort()).toEqual(DISCOVERIES.map((d) => d.id).sort());
  });

  it.each(Object.keys(HOW))('%s', (id) => {
    const { before, stage, then } = HOW[id]!;
    const s = stage();
    before?.(s);
    expect(found(s)).not.toContain(id);
    then(s);
    expect(found(s)).toContain(id);
  });

  it('names the logic gate', () => {
    const names = ['nand', 'nor', 'cmos-nand', 'stairs'].map((id) => {
      const s = ready(id).go(1);
      const [a, b] = s.lab.circuit.parts.filter((p) => p.type === 'slide').map((p) => p.id) as [
        string,
        string,
      ];
      for (const x of [a, b, a, b]) s.set(x, { right: !s.lab.part(x).props.right }).go(1);
      return s.found.get('gate');
    });
    expect(names).toEqual(['NAND', 'NOR', 'NAND', 'XNOR'].map((gate) => `This one is called ${gate}.`));
  });
});

describe('what is no discovery', () => {
  it('a light that goes out slowly is no memory', () => {
    const s = ready('lingers').go(1).press('button').go(0.5).press('button', false).go(6);
    expect(found(s)).not.toContain('memory');
  });

  it('a motor that runs down is no memory', () => {
    const s = ready('light-touch').go(1).press('button').go(2).press('button', false).go(8);
    expect(found(s)).toEqual(['round']);
  });

  it('a light that is switched by hand is not alive', () => {
    const s = ready('coil-kick').go(1);
    for (let k = 0; k < 6; k++) s.press('button').go(0.4).press('button', false).go(0.4);
    expect(found(s)).not.toContain('alive');
  });

  it('starting again undoes nothing, but going back to the very start does', () => {
    for (const again of [true, false]) {
      const s = ready('no-resistor').go(0.1);
      const start = s.still();
      s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(1);
      // (What broke stays broken when the power goes off and on.)
      const { netlist } = s;
      for (let k = 0; k < 10; k++) s.back(again || !k ? { ...start, netlist } : start, 0.03 * k);
      expect(found(s).includes('undone')).toBe(!again);
    }
  });

  it('a new part undoes nothing', () => {
    const s = ready('no-resistor').go(0.1);
    s.set(s.lab.circuit.parts.find((p) => p.type === 'switch')!.id, { on: true }).go(1);
    s.set(s.lab.broken[0]!.part, { dead: '' }).go(0.05);
    expect(found(s)).not.toContain('undone');
  });

  it('a wave from the generator is not made bigger by a coil', () => {
    expect(found(ready('waves-to-steady').go(3))).not.toContain('louder');
  });
});
