import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { cloneCircuit } from '../../../src/engine/circuit';
import { applyChange, explainDamage, mended, Monitor, turnedRound } from '../../../src/engine/diagnose';
import { an, nextUp, rating, ratingFor } from '../../../src/engine/diagnose/words';
import { legsOf } from '../../../src/engine/geometry';
import { compileNetlist } from '../../../src/engine/netlist';
import { damageOf, damageProps } from '../../../src/engine/parts/damage';
import { Simulator } from '../../../src/engine/sim/simulator';
import type { Circuit, Diagnostic, FixAction, PartInstance, Props, Rot } from '../../../src/engine/types';
import { series, simulate } from './helpers';

type Link = [string, Props, string, string];
const R = (ohms: number, watts = 0.25): Link => ['resistor', { ohms, watts }, 'a', 'b'];
const LED = (color = 'red'): Link => ['led', { color }, 'a', 'k'];
const NINE = { kind: '9v' };
const AA2 = { kind: 'aa2' };

/** Run until something breaks (or time is up); every problem found, breakages first. */
function problems(sim: Simulator, seconds = 40): Diagnostic[] {
  const monitor = new Monitor();
  const broke: Diagnostic[] = [];
  while (sim.t < seconds && !broke.length) {
    sim.run(0.05);
    for (const e of sim.takeEvents()) if (e.kind === 'damage') broke.push(explainDamage(sim, e));
    monitor.look(sim);
  }
  return [...broke, ...monitor.list];
}

/** The circuit as the bench has it after a run: what broke is marked. */
function wrecked(circuit: Circuit, sim: Simulator): Circuit {
  const c = cloneCircuit(circuit);
  for (const p of c.parts) p.props = { ...p.props, ...marked(p, sim) };
  return c;
}
const marked = (p: PartInstance, sim: Simulator): Props => {
  const damage = sim.device(p.id)?.damage;
  return damage ? damageProps(p.type, damage) : {};
};

/** Press the button: the circuit with the fix carried out (parts to place go in series). */
function carryOut(a: FixAction, circuit: Circuit, battery: Props, chain: Link[]): Circuit {
  if (a.kind === 'place') {
    const legs = Object.fromEntries([
      ['resistor', ['a', 'b']],
      ['electrolytic', ['+', '-']],
    ]) as Record<string, [string, string]>;
    return series(battery, [[a.type, a.props, ...legs[a.type]!], ...chain]).b.circuit;
  }
  const c = cloneCircuit(circuit);
  c.parts = c.parts.map((p) =>
    a.changes.filter((ch) => ch.part === p.id).reduce((q, ch) => applyChange(q, ch), p),
  );
  return c;
}

describe('fixes worked out from the circuit', () => {
  /**
   * Every one of these goes wrong in its own way. `says`: what has to be in the
   * explanation; `buttons`: the fixes on offer, each of which has to cure the circuit.
   */
  const CASES: {
    name: string;
    battery: Props;
    chain: Link[];
    title: string;
    says: string[];
    buttons: string[];
  }[] = [
    {
      // 9 V − 1.9 V = 7.1 V to lose at 20 mA: 355 Ω. The next size up is 390 Ω.
      name: 'a red LED straight on 9 V',
      battery: NINE,
      chain: [LED()],
      title: 'LED1 burned out',
      says: ['1.2 A rushed through it', '7.1 V ÷ 20 mA = 355 Ω, and 390 Ω is the next size up'],
      buttons: ['Get a 390 Ω resistor'],
    },
    {
      // 9 V − 3.2 V = 5.8 V: 290 Ω.
      name: 'a white LED straight on 9 V',
      battery: NINE,
      chain: [LED('white')],
      title: 'LED1 burned out',
      says: ['5.8 V ÷ 20 mA = 290 Ω, and 330 Ω is the next size up'],
      buttons: ['Get a 330 Ω resistor'],
    },
    {
      // 3 V − 1.9 V = 1.1 V: 55 Ω, and 56 Ω is a standard value.
      name: 'a red LED straight on two AA cells',
      battery: AA2,
      chain: [LED()],
      title: 'LED1 burned out',
      says: ['244 mA', '1.1 V ÷ 20 mA = 55 Ω, and 56 Ω is the closest size'],
      buttons: ['Get a 56 Ω resistor'],
    },
    {
      name: 'an LED with too small a resistor',
      battery: NINE,
      chain: [LED(), R(47)],
      title: 'LED1 burned out',
      says: ['R1 (47 Ω) let too much through', 'Change R1 to 390 Ω'],
      buttons: ['Change R1 to 390 Ω and replace LED1'],
    },
    {
      // 4 × 1.9 V = 7.6 V, which leaves 1.4 V: 70 Ω.
      name: 'four LEDs in a row',
      battery: NINE,
      chain: [LED(), LED(), LED(), LED()],
      title: 'LED1, LED2, LED3 and LED4 are getting too much current',
      says: ['in series with them', 'the LEDs take 7.6 V and leave 1.4 V', '= 70 Ω'],
      buttons: ['Get a 68 Ω resistor'],
    },
    {
      name: 'an LED the wrong way round',
      battery: NINE,
      chain: [['led', {}, 'k', 'a'], R(470)],
      title: 'LED1 is in backwards',
      says: ['9 V pushes against it the wrong way', 'Turn it round'],
      buttons: ['Turn LED1 round'],
    },
    {
      // Turned round it would get (9 − 2.6) V ÷ 47 Ω and burn out: both at once, then.
      name: 'an LED the wrong way round, with too small a resistor',
      battery: NINE,
      chain: [['led', {}, 'k', 'a'], R(47)],
      title: 'LED1 is in backwards',
      says: ['without that it would get 134 mA'],
      buttons: ['Change R1 to 390 Ω and turn LED1 round'],
    },
    {
      // 1.6 W: a 2 W one takes it. Or at least 81 V² ÷ (0.25 W × 0.8) = 405 Ω.
      name: 'a quarter-watt resistor with too much to do',
      battery: NINE,
      chain: [R(47)],
      title: 'R1 burned up',
      says: ['8.7 V across it and 185 mA through it, which makes 1.6 W of heat', '¼ W resistor'],
      buttons: ['Change R1 to 2 W', 'Change R1 to 470 Ω'],
    },
    {
      name: 'a resistor that only smokes',
      battery: NINE,
      chain: [R(100)],
      title: 'R1 is overheating',
      says: ['0.78 W', 'settle at about 291 °C, hot enough to smoke'],
      buttons: ['Change R1 to 1 W', 'Change R1 to 470 Ω'],
    },
    {
      name: 'a potentiometer turned nearly all the way',
      battery: NINE,
      chain: [['pot', { ohms: 1000, turn: 0.05 }, 'a', 'w'], LED()],
      title: 'RV1 burned out',
      says: ['only 50 Ω of its track was left', 'in series with its middle leg'],
      buttons: ['Get a 390 Ω resistor'],
    },
    {
      name: 'a light sensor in full daylight',
      battery: NINE,
      chain: [['ldr', { lux: 1e4 }, 'a', 'b']],
      title: 'LDR1 burned out',
      says: ['The more light, the less it resists', 'about 0.1 W'],
      buttons: ['Get a 270 Ω resistor'],
    },
    {
      name: 'a diode straight across a battery',
      battery: NINE,
      chain: [['diode', {}, 'a', 'k']],
      title: 'D1 burned out',
      says: ['a 1N4148 is made for 300 mA', 'melted inside'],
      buttons: ['Get a 270 Ω, ½ W resistor'],
    },
    {
      // Half of its 0.5 W at 5.1 V is 49 mA: 3.8 V ÷ 49 mA = 78 Ω.
      name: 'a Zener with nothing to hold it back',
      battery: NINE,
      chain: [['zener', { volts: 5.1 }, 'k', 'a']],
      title: 'D1 burned out',
      says: ['can carry about 98 mA'],
      buttons: ['Get an 82 Ω resistor'],
    },
    {
      name: 'an electrolytic the wrong way round',
      battery: NINE,
      chain: [['electrolytic', {}, '-', '+']],
      title: 'C1 popped',
      says: ['8.4 V the wrong way', 'the stripe on the can marks its − leg'],
      buttons: ['Turn C1 round'],
    },
    {
      name: 'an electrolytic made for fewer volts, and the wrong way round too',
      battery: NINE,
      chain: [['electrolytic', { volts: 6.3 }, '-', '+']],
      title: 'C1 popped',
      says: ['Turn it round', '16 V or more as well'],
      buttons: ['Turn C1 round and make it 16 V'],
    },
    {
      name: 'an electrolytic with a hint of current the wrong way',
      battery: NINE,
      chain: [['electrolytic', {}, '-', '+'], R(10_000)],
      title: 'C1 is in backwards',
      says: ['1.1 V the wrong way'],
      buttons: ['Turn C1 round'],
    },
    {
      name: 'a motor held back until it burns',
      battery: NINE,
      chain: [['motor', { load: 1 }, 'a', 'b']],
      title: 'M1 burned out',
      says: ['Its shaft was being held back (load 100 %)', "a slow one can't"],
      buttons: ["Ease M1's load to 50 %"],
    },
    {
      name: 'a 5 V relay on 9 V',
      battery: NINE,
      chain: [['relay', { volts: '5v' }, 'c1', 'c2']],
      title: "K1's coil is overheating",
      says: ['It is a 5 V relay, and its coil gets 8.8 V'],
      buttons: ['Change K1 to 9 V'],
    },
    {
      // 9 V ÷ 400 Ω is not quite the 75 % of 12 V ÷ 400 Ω it needs.
      name: 'a 12 V relay on 9 V',
      battery: NINE,
      chain: [['relay', { volts: '12v' }, 'c1', 'c2']],
      title: "K1 doesn't get enough to switch",
      says: ['22 mA, and it needs 23 mA'],
      buttons: ['Change K1 to 9 V'],
    },
    {
      name: 'a buzzer the wrong way round',
      battery: NINE,
      chain: [['buzzer', {}, '-', '+']],
      title: 'BZ1 is in backwards',
      says: ['so it stays quiet'],
      buttons: ['Turn BZ1 round'],
    },
    {
      name: 'a speaker on a steady voltage',
      battery: NINE,
      chain: [['speaker', {}, 'a', 'b']],
      title: 'LS1 burned out',
      says: ['Sound is a changing current'],
      buttons: ['Get a 100 µF capacitor'],
    },
    {
      name: 'a coil straight across a battery',
      battery: NINE,
      chain: [['inductor', {}, 'a', 'b']],
      title: 'L1 burned out',
      says: ['just a long piece of wire'],
      buttons: ['Get a 47 Ω, 2 W resistor'],
    },
    {
      name: 'a 2.5 V bulb on 6 V',
      battery: { kind: 'aa4' },
      chain: [['bulb', { kind: '2.5v' }, 'a', 'b']],
      title: 'LP1 burned out',
      says: ['it is a 2.5 V bulb', 'Use a 6 V bulb'],
      buttons: ['Change LP1 to 6 V', 'Get a 12 Ω, 2 W resistor'],
    },
    {
      // 9 V ÷ 48.7 Ω = 185 mA: the next fuse up from 0.1 A that carries that is 0.25 A.
      name: 'a fuse that is too small',
      battery: NINE,
      chain: [['fuse', { amps: 0.1 }, 'a', 'b'], R(47, 2)],
      title: 'F1 blew',
      says: ['That is its job', 'R1 (47 Ω)', 'use a 0.25 A fuse'],
      buttons: ['Change F1 to 0.25 A'],
    },
    {
      name: 'a battery that is nearly flat',
      battery: { kind: '9v', charge: 0.03 },
      chain: [R(1000)],
      title: 'B1 is nearly flat',
      says: ['3 % of its charge left'],
      buttons: ['Put in a fresh B1'],
    },
  ];

  it.each(CASES)('$name', ({ battery, chain, title, says, buttons }) => {
    const { b } = series(battery, chain);
    const sim = simulate(b);
    const [d] = problems(sim);
    expect(d?.title).toBe(title);
    const text = `${d!.detail} ${d!.fix}`;
    for (const s of says) expect(text).toContain(s);
    expect((d!.actions ?? []).map((a) => a.label)).toEqual(buttons);
    const after = wrecked(b.circuit, sim);
    for (const a of d!.actions!) {
      const cured = new Simulator(compileNetlist(carryOut(a, after, battery, chain)));
      expect(
        problems(cured).map((p) => p.title),
        a.label,
      ).toEqual([]);
    }
  });

  it('takes two steps when one click would only break it again', () => {
    // Turned round without a resistor it would burn out, so the resistor comes first…
    const chain: Link[] = [['led', {}, 'k', 'a']];
    const { b } = series(NINE, chain);
    const [first] = problems(simulate(b), 1);
    expect(first!.fix).toMatch(/390 Ω resistor in series with it first.*Then turn it round/);
    expect(first!.actions!.map((a) => a.label)).toEqual(['Get a 390 Ω resistor']);
    // …and with that in place, turning it is all that is left.
    const half = carryOut(first!.actions![0]!, b.circuit, NINE, chain);
    const [second] = problems(new Simulator(compileNetlist(half)), 1);
    expect(second!.actions!.map((a) => a.label)).toEqual(['Turn LED1 round']);
    const done = carryOut(second!.actions![0]!, half, NINE, chain);
    expect(problems(new Simulator(compileNetlist(done)))).toEqual([]);
  });

  it('has something sensible to say whatever breaks', () => {
    for (const { battery, chain } of CASES) {
      for (const d of problems(simulate(series(battery, chain).b))) {
        expect(d.title).not.toMatch(/broke$/);
        expect(d.detail).not.toMatch(/pushed too hard|NaN|undefined|Infinity/);
        expect(d.fix).toBeTruthy();
        expect(d.fix).not.toMatch(/NaN|undefined|Infinity/);
        expect(d.parts!.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('explanations that name the culprit', () => {
  it('a fuse blown by a short circuit', () => {
    const [d] = problems(simulate(series(NINE, [['fuse', { amps: 0.5 }, 'a', 'b']]).b));
    expect(d).toMatchObject({ title: 'F1 blew', severity: 'warning' });
    expect(d!.fix).toContain('Nothing but wire was in the way of the current: that is a short circuit');
  });

  it('a fuse blown by a part that melted', () => {
    const { b, ids } = series(NINE, [
      ['fuse', { amps: 0.5 }, 'a', 'b'],
      ['diode', { dead: 'short' }, 'k', 'a'],
    ]);
    const [d] = problems(simulate(b));
    expect(d!.fix).toContain('D1 is broken inside');
    expect(d!.actions).toEqual([
      { kind: 'change', label: 'Replace D1 and F1', changes: [{ part: ids[1] }, { part: ids[0] }] },
    ]);
  });

  it('a relay that sends spikes into a transistor', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, { kind: 'aa4' });
    const k = b.part('relay', 10, 0, { volts: '5v' });
    const q = b.part('npn', 30, 0, { model: '2N3904' });
    const btn = b.part('button', 40, 0);
    const r = b.part('resistor', 50, 0, { ohms: 1000 });
    b.connect(bat, '+', k, 'c1').connect(k, 'c2', q, 'C').connect(q, 'E', bat, '-');
    b.connect(bat, '+', btn, 'a1').connect(btn, 'b1', r, 'a').connect(r, 'b', q, 'B');
    const sim = simulate(b);
    const monitor = new Monitor();
    const broke: Diagnostic[] = [];
    let warned: Diagnostic | undefined;
    for (let i = 0; i < 40 && !broke.length; i++) {
      sim.input(btn, i % 2 ? 0 : 1);
      sim.run(0.1);
      monitor.look(sim);
      warned ??= monitor.list[0];
      for (const e of sim.takeEvents()) if (e.kind === 'damage') broke.push(explainDamage(sim, e));
    }
    expect(warned).toMatchObject({ code: 'spikes', title: 'K1 sends voltage spikes into Q1' });
    expect(broke[0]).toMatchObject({ code: 'transistor-spiked', title: 'Q1 was killed by voltage spikes' });
    expect(broke[0]!.fix).toContain("Put a 1N4001 diode across K1's coil");
  });

  it('a half-switched-on transistor, with a sturdier one and a better base resistor', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, NINE);
    const load = b.part('resistor', 10, 0, { ohms: 10, watts: 2 });
    const q = b.part('npn', 30, 0, { model: '2N3904' });
    const rb = b.part('resistor', 40, 0, { ohms: 10_000 });
    b.connect(bat, '+', load, 'a').connect(load, 'b', q, 'C').connect(q, 'E', bat, '-');
    b.connect(bat, '+', rb, 'a').connect(rb, 'b', q, 'B');
    const [d] = problems(simulate(b));
    expect(d!.title).toBe('Q1 burned out');
    expect(d!.detail).toContain('only half switched on');
    expect(d!.actions).toEqual([
      {
        kind: 'change',
        label: 'Change Q1 to a 2N2222 and R2 to 1.2 kΩ',
        changes: [
          { part: q, props: { model: '2N2222' } },
          { part: rb, props: { ohms: 1200 } },
        ],
      },
    ]);
  });

  it('two LEDs back to back are nobody’s mistake', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0, NINE);
    const r = b.part('resistor', 10, 0, { ohms: 470 });
    const one = b.part('led', 20, 0, { color: 'blue' });
    const two = b.part('led', 30, 0, { color: 'red' });
    b.connect(bat, '+', r, 'a').connect(r, 'b', one, 'a').connect(one, 'k', bat, '-');
    b.connect(two, 'k', one, 'a').connect(two, 'a', one, 'k');
    expect(problems(simulate(b), 2)).toEqual([]);
  });
});

describe('carrying out a fix', () => {
  const part = (type: string, props: Props, rot: Rot = 0): PartInstance => ({
    id: 'x',
    type,
    x: 5,
    y: 7,
    rot,
    props,
  });

  it.each(['led', 'buzzer', 'diode', 'zener', 'electrolytic'])('turns a %s round where it stands', (type) => {
    for (const rot of [0, 1, 2, 3] as Rot[]) {
      const before = part(type, {}, rot);
      const at = (p: PartInstance) => legsOf(p).map((l) => [l.x, l.y]);
      expect(at(turnedRound(before))).toEqual(at(before).reverse());
      expect(turnedRound(turnedRound(before))).toEqual(before);
    }
  });

  it('mends what it changes', () => {
    const led = part('led', { color: 'red', dead: 'burnt' });
    expect(damageOf('led', mended(led).props)).toBe('');
    expect(damageOf('led', applyChange(led, { part: 'x', props: { color: 'blue' } }).props)).toBe('');
    const fuse = part('fuse', { amps: 0.1, blown: true });
    expect(applyChange(fuse, { part: 'x', props: { amps: 0.25 } }).props).toEqual({
      amps: 0.25,
      blown: false,
    });
    const fine = part('led', { color: 'red' });
    expect(mended(fine)).toBe(fine);
  });
});

describe('words', () => {
  it('says "a" or "an" the way you would read it out', () => {
    for (const w of ['82 Ω resistor', '820 Ω resistor', '8.2 kΩ', '18 Ω', '11 Ω', 'LED', 'IRLZ44N', 'NPN'])
      expect(an(w)).toBe(`an ${w}`);
    for (const w of [
      '390 Ω',
      '180 Ω',
      '1.8 kΩ',
      '110 Ω',
      '1N4148',
      '2N3904',
      'battery',
      '9 V battery',
      'PNP',
    ])
      expect(an(w)).toBe(`a ${w}`);
  });

  it('knows the sizes resistors come in', () => {
    expect(nextUp(355)).toBe(390);
    expect(nextUp(55)).toBe(56);
    expect(nextUp(1000)).toBe(1000);
    // A little to spare: 1.6 W × 1.2 = 1.9 W.
    expect([0.1, 0.25, 0.7, 1.6, 1.7].map(ratingFor)).toEqual([0.25, 0.5, 1, 2, null]);
    expect([0.125, 0.25, 0.5, 1, 2].map(rating)).toEqual(['⅛ W', '¼ W', '½ W', '1 W', '2 W']);
  });
});
