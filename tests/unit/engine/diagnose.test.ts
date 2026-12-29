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
const FUSE = (amps: number): Link => ['fuse', { amps }, 'a', 'b'];
const MOTOR = (load = 0): Link => ['motor', { load }, 'a', 'b'];
const NINE = { kind: '9v' };
const AA2 = { kind: 'aa2' };
const AA4 = { kind: 'aa4' };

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

/** Everything that breaks in some time, in order. */
function breakages(sim: Simulator, seconds: number): Diagnostic[] {
  const broke: Diagnostic[] = [];
  while (sim.t < seconds) {
    sim.run(0.05);
    for (const e of sim.takeEvents()) if (e.kind === 'damage') broke.push(explainDamage(sim, e));
  }
  return broke;
}

/** Parts by name, joined up by a list of wires: "B.+ R.a, R.b B.-". */
function wired(parts: Record<string, [string, Props]>, wires: string): CircuitBuilder {
  const b = new CircuitBuilder();
  Object.entries(parts).forEach(([id, [type, props]], i) => b.part(type, 20 * i, 0, props, { id }));
  for (const w of wires.split(', ')) {
    const [from, to] = w.split(' ').map((s) => s.split('.')) as [[string, string], [string, string]];
    b.connect(...from, ...to);
  }
  return b;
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
      // One ohm would do for the coil, but not for the one ohm.
      name: 'a small coil on 6 V',
      battery: AA4,
      chain: [['inductor', { henries: 1e-6 }, 'a', 'b']],
      title: 'L1 burned out',
      says: ['9 A went through it'],
      buttons: ['Get a 22 Ω, 2 W resistor'],
    },
    {
      name: 'a 2.5 V bulb on 6 V',
      battery: AA4,
      chain: [['bulb', { kind: '2.5v' }, 'a', 'b']],
      title: 'LP1 burned out',
      says: ['it is a 2.5 V bulb', 'Use a 6 V bulb'],
      buttons: ['Change LP1 to 6 V', 'Get a 12 Ω, 2 W resistor'],
    },
    {
      // At rest the motor takes next to nothing, and the bulb gets it all. Later it doesn't.
      name: 'a bulb in front of a motor that has to start',
      battery: NINE,
      chain: [['bulb', { kind: '2.5v' }, 'a', 'b'], MOTOR()],
      title: 'LP1 burned out',
      says: ['It got 6.3 V', 'Use a 12 V bulb'],
      buttons: ['Change LP1 to 12 V', 'Get an 18 Ω, 2 W resistor'],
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
      // It only has to turn, but getting it going takes 1.6 A.
      name: 'a fuse that is too small for a motor to start',
      battery: NINE,
      chain: [FUSE(0.1), MOTOR()],
      title: 'F1 blew',
      says: ['1.6 A flowed through a 0.1 A fuse', 'The current went through M1'],
      buttons: ['Change F1 to 1 A'],
    },
    {
      // The motor is already turning when the fuse blows. A 0.5 A one would carry it from
      // there, and blow the next time it has to start.
      name: 'a fuse that has to survive the next start as well',
      battery: NINE,
      chain: [FUSE(0.25), MOTOR(), R(2, 2)],
      title: 'F1 blew',
      says: ['If that much is what you want, use a 1 A fuse'],
      buttons: ['Change F1 to 1 A'],
    },
    {
      name: 'a fuse that saves an LED',
      battery: NINE,
      chain: [FUSE(0.1), LED()],
      title: 'F1 blew',
      says: ['a bigger one would only let LED1 break', '7.1 V ÷ 20 mA = 355 Ω', 'Then replace F1.'],
      buttons: ['Get a 390 Ω resistor'],
    },
    {
      name: 'a fuse that saves an LED with too small a resistor',
      battery: NINE,
      chain: [FUSE(0.1), LED(), R(10)],
      title: 'F1 blew',
      says: ['See to LED1 first. Change R1 to 390 Ω', 'Then replace F1.'],
      buttons: ['Change R1 to 390 Ω and replace F1'],
    },
    {
      // Even with less to do the motor needs more than that fuse allows.
      name: 'a fuse that saves a motor, but is too small for it too',
      battery: NINE,
      chain: [FUSE(0.5), MOTOR(1)],
      title: 'F1 blew',
      says: ['would only let M1 break', 'Then use a 2 A fuse: more than 0.5 A goes through it even then'],
      buttons: ["Ease M1's load to 50 % and change F1 to 2 A"],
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
    expect(d!.detail).toContain('Nothing but wire was in the way of the current: that is a short circuit');
    expect(d!.actions).toBeUndefined();
  });

  it('a fuse with more behind it than any fuse can carry', () => {
    // Eight times 10 Ω side by side: 1.25 Ω, so 6 V ÷ 1.9 Ω = 3.2 A, and no resistor minds.
    const eight = [...'abcdefgh'];
    const b = wired(
      {
        B: ['battery', AA4],
        F: ['fuse', { amps: 2 }],
        ...Object.fromEntries(eight.map((r) => [r, ['resistor', { ohms: 10, watts: 2 }]] as const)),
      },
      ['B.+ F.a', ...eight.flatMap((r) => [`F.b ${r}.a`, `${r}.b B.-`])].join(', '),
    );
    const [d] = problems(simulate(b));
    expect(d!.detail).toContain('3.2 A flowed through a 2 A fuse');
    expect(d!.fix).toBe('Put more resistance in the way, then replace the fuse.');
    expect(d!.actions).toBeUndefined();
  });

  it('a fuse that has nothing to do with the busiest part of the circuit', () => {
    // R1 takes far more from the battery, but none of that goes through F1.
    const b = wired(
      {
        B: ['battery', AA4],
        R1: ['resistor', { ohms: 15, watts: 2 }],
        F: ['fuse', { amps: 0.1 }],
        R2: ['resistor', { ohms: 33, watts: 2 }],
      },
      'B.+ R1.a, R1.b B.-, B.+ F.a, F.b R2.a, R2.b B.-',
    );
    const [d] = problems(simulate(b));
    expect(d!.detail).toContain('The current went through R2 (33 Ω).');
  });

  it('a fuse behind a timer that takes a while', () => {
    // C1 charges through R1, and after some seconds Q1 switches 20 Ω on: 0.4 A. From
    // power-on, three seconds of looking ahead would show nothing at all.
    const b = wired(
      {
        B: ['battery', NINE],
        F: ['fuse', { amps: 0.1 }],
        R1: ['resistor', { ohms: 100_000 }],
        C: ['electrolytic', { farads: 470e-6 }],
        R2: ['resistor', { ohms: 10, watts: 2 }],
        R3: ['resistor', { ohms: 10, watts: 2 }],
        Q: ['nmos', { model: 'IRLZ44N' }],
      },
      'B.+ F.a, F.b R2.a, R2.b R3.a, R3.b Q.D, Q.S B.-, B.+ R1.a, R1.b C.+, C.+ Q.G, C.- B.-',
    );
    const sim = simulate(b);
    sim.run(5);
    expect(sim.takeEvents().filter((e) => e.kind === 'damage')).toEqual([]);
    const [d] = problems(sim, 60);
    expect(d!.title).toBe('F1 blew');
    expect(d!.actions!.map((a) => a.label)).toEqual(['Change F1 to 0.5 A']);
  });

  it('a fuse behind a button blows while it is held down', () => {
    // From the moment it blew, and from the moment the power comes on, with the button down.
    const b = wired(
      {
        B: ['battery', NINE],
        S: ['button', {}],
        F: ['fuse', { amps: 0.25 }],
        M: ['motor', { load: 0 }],
        R: ['resistor', { ohms: 2, watts: 2 }],
      },
      'B.+ S.a1, S.b1 F.a, F.b M.a, M.b R.a, R.b B.-',
    );
    const sim = simulate(b);
    sim.run(0.5);
    expect(sim.takeEvents().filter((e) => e.kind === 'damage')).toEqual([]);
    sim.input('S', 1);
    const [d] = problems(sim, 1);
    expect(d!.detail).toContain('The current went through M1 and R1 (2 Ω).');
    expect(d!.actions!.map((a) => a.label)).toEqual(['Change F1 to 1 A']);
  });

  it('a fuse blown by a part that melted', () => {
    const { b, ids } = series(NINE, [
      ['fuse', { amps: 0.5 }, 'a', 'b'],
      ['diode', { dead: 'short' }, 'k', 'a'],
    ]);
    const [d] = problems(simulate(b));
    expect(d!.detail).toContain('D1 is broken inside and lets the current straight through.');
    expect(d!.actions).toEqual([
      { kind: 'change', label: 'Replace D1 and F1', changes: [{ part: ids[1] }, { part: ids[0] }] },
    ]);
  });

  it('a fuse blown by a part that melted, and would again', () => {
    const { b } = series(NINE, [FUSE(2), ['diode', {}, 'a', 'k']]);
    const [first, second] = breakages(simulate(b), 1);
    expect(first!.title).toBe('D1 burned out');
    expect(second!.title).toBe('F1 blew');
    expect(second!.detail).toContain('D1 is broken inside');
    expect(second!.detail).toContain('a new one would go the same way');
    expect(second!.fix).toMatch(/^See to D1 first\. .*270 Ω.* Then replace D1 and F1\.$/);
    // Just replacing them is no use, so that is not on offer.
    expect(second!.actions!.map((a) => a.label)).toEqual(['Get a 270 Ω, ½ W resistor']);
  });

  it('a battery emptied by a part that melted, and would again', () => {
    const { b } = series(NINE, [['diode', {}, 'a', 'k']]);
    const sim = simulate(b);
    expect(breakages(sim, 1)).toHaveLength(1);
    const monitor = new Monitor();
    monitor.look(sim);
    const [d] = monitor.list;
    expect(d!.title).toBe('B1 is overloaded');
    expect(d!.detail).toContain('a new one would go the same way');
    expect(d!.fix).toMatch(/^See to D1 first\..* Then replace D1\.$/);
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

  it('a transistor with nothing to hold any current back', () => {
    const Q: [string, Props] = ['npn', { model: '2N3904' }];
    const [d] = problems(simulate(wired({ B: ['battery', NINE], Q }, 'B.+ Q.C, B.+ Q.B, Q.E B.-')));
    expect(d!.title).toBe('Q1 burned out');
    expect(d!.detail).toContain('Apart from Q1, there was only wire in the way of the current.');
    // 8.3 V ÷ 10 mA for the base; some 9 V ÷ 140 mA (70 % of its 200 mA) for the collector.
    expect(d!.fix).toContain('Put an 820 Ω resistor in front of its base');
    expect(d!.fix).toContain('Put a 68 Ω, 2 W resistor at its collector as well');
    const [rb, rc] = d!.actions!.map((a): [string, Props] => [
      a.kind === 'place' ? a.type : '',
      a.kind === 'place' ? a.props : {},
    ]);
    const cured = wired(
      { B: ['battery', NINE], Q, RB: rb!, RC: rc! },
      'B.+ RC.a, RC.b Q.C, B.+ RB.a, RB.b Q.B, Q.E B.-',
    );
    expect(problems(simulate(cured))).toEqual([]);
  });

  it('a transistor with nothing to switch', () => {
    // (The first is half on, the others are just asked for far too much.)
    for (const [type, props, ohms, where, extra] of [
      ['npn', { model: '2N3904' }, 10_000, 'C', '47 Ω, 1 W'],
      ['npn', { model: '2N3904' }, 1000, 'C', '68 Ω, 2 W'],
      ['nmos', { model: '2N7000' }, 1000, 'D', '68 Ω, 2 W'],
    ] as const) {
      const [input, out] = where === 'C' ? ['B', 'E'] : ['G', 'S'];
      const parts = { B: ['battery', NINE], Q: [type, props], R: ['resistor', { ohms }] } as Record<
        string,
        [string, Props]
      >;
      const rest = `B.+ R.a, R.b Q.${input}, Q.${out} B.-`;
      const [d] = problems(simulate(wired(parts, `B.+ Q.${where}, ${rest}`)));
      expect(d!.title).toBe('Q1 burned out');
      expect(d!.detail).toContain('Apart from Q1, there was only wire');
      expect(d!.fix).toContain(
        `Put the part it has to switch at its ${where === 'C' ? 'collector' : 'drain'}, or at least a ${extra} resistor`,
      );
      const [get] = d!.actions!;
      if (get?.kind !== 'place') throw new Error('nothing to place');
      const cured = wired({ ...parts, L: [get.type, get.props] }, `B.+ L.a, L.b Q.${where}, ${rest}`);
      expect(problems(simulate(cured)), extra).toEqual([]);
    }
  });

  it('two transistors side by side, neither of them to blame for the other', () => {
    const b = wired(
      {
        B: ['battery', NINE],
        Q1: ['npn', { model: '2N3904' }],
        Q2: ['npn', { model: '2N3904' }],
        R: ['resistor', { ohms: 1000 }],
      },
      'B.+ Q1.C, B.+ Q2.C, B.+ R.a, R.b Q1.B, R.b Q2.B, Q1.E B.-, Q2.E B.-',
    );
    const sim = simulate(b);
    const broke = breakages(sim, 1);
    expect(broke.map((d) => d.title)).toEqual(['Q1 burned out', 'Q2 burned out']);
    for (const d of broke)
      expect(d.detail).toContain(`Apart from ${d.title.slice(0, 2)}, there was only wire`);
    // Both of them short out the battery now: replacing one is no use.
    const monitor = new Monitor();
    monitor.look(sim);
    const [d] = monitor.list;
    expect(d!.title).toBe('B1 is overloaded');
    expect(d!.detail).toContain(
      'Q1 and Q2 are broken inside and let the current straight through, and new ones would go the same way',
    );
    expect(d!.fix).toMatch(/Then replace Q1 and Q2\.$/);
  });

  it('a transistor whose resistors are both too small', () => {
    const b = wired(
      {
        B: ['battery', NINE],
        Q: ['npn', { model: '2N3904' }],
        RB: ['resistor', { ohms: 10, watts: 2 }],
        RC: ['resistor', { ohms: 4.7, watts: 2 }],
      },
      'B.+ RC.a, RC.b Q.C, B.+ RB.a, RB.b Q.B, Q.E B.-',
    );
    const sim = simulate(b);
    const monitor = new Monitor();
    sim.run(0.2);
    monitor.look(sim);
    const d = monitor.list.find((p) => p.parts![0] === 'Q');
    expect(d!.detail).toContain('into its base, where a few milliamps are plenty');
    // One click for both.
    expect(d!.actions).toEqual([
      {
        kind: 'change',
        label: 'Change R1 to 820 Ω and R2 to 68 Ω',
        changes: [
          { part: 'RB', props: { ohms: 820, watts: 2 } },
          { part: 'RC', props: { ohms: 68, watts: 2 } },
        ],
      },
    ]);
  });

  it('a MOSFET the wrong way round', () => {
    const led = {
      B: ['battery', NINE],
      Q: ['nmos', { model: '2N7000' }],
      L: ['led', {}],
      R: ['resistor', { ohms: 470 }],
    } as Record<string, [string, Props]>;
    const lit = (b: CircuitBuilder) => {
      const sim = simulate(b);
      const list = problems(sim, 1);
      return { list, amps: sim.legCurrent('L', 'a') };
    };
    // Its gate is off, and the LED is on all the same.
    const wrong = lit(wired(led, 'B.+ R.a, R.b L.a, L.k Q.S, Q.D B.-, Q.G B.-'));
    expect(wrong.amps).toBeGreaterThan(0.01);
    expect(wrong.list).toMatchObject([{ code: 'backwards', title: 'Q1 is in backwards', parts: ['Q'] }]);
    expect(wrong.list[0]!.detail).toBe(
      "Current comes in at its source and goes out at its drain. That way round a MOSFET is just a diode, whatever its gate does, so it can't switch anything off.",
    );
    expect(wrong.list[0]!.fix).toContain('The source of an N-channel MOSFET goes on the − side');
    // The way the fix says.
    const right = lit(wired(led, 'B.+ R.a, R.b L.a, L.k Q.D, Q.S B.-, Q.G B.-'));
    expect(right).toMatchObject({ list: [] });
    expect(right.amps).toBeLessThan(1e-6);
  });

  it('a MOSFET that burns because it is the wrong way round', () => {
    const b = wired({ B: ['battery', NINE], Q: ['pmos', { model: 'BS250' }] }, 'B.+ Q.D, Q.S B.-, Q.G B.+');
    const sim = simulate(b);
    const monitor = new Monitor();
    // One warning about it says it all, at any moment.
    const said: string[] = [];
    let d: Diagnostic | undefined;
    while (!d && sim.t < 5) {
      sim.run(0.02);
      const e = sim.takeEvents().find((q) => q.kind === 'damage');
      if (e?.kind === 'damage') d = explainDamage(sim, e);
      monitor.look(sim);
      const list = monitor.list.filter((q) => q.parts![0] === 'Q');
      expect(list.length).toBeLessThanOrEqual(1);
      said.push(...list.map((q) => q.title));
    }
    expect(new Set(said)).toEqual(new Set(['Q1 carries too much current']));
    expect(said.length).toBeGreaterThan(10);
    expect(d!.title).toBe('Q1 burned out');
    expect(d!.detail).toContain(
      'It was in backwards: the current came in at its drain and went out at its source.',
    );
    expect(d!.fix).toContain('The source of a P-channel MOSFET goes on the + side');
  });

  it('a MOSFET that guards against a battery put in the wrong way is right where it is', () => {
    // Current does come in at its drain, but the gate is on: a well-known trick.
    const b = wired(
      {
        B: ['battery', NINE],
        Q: ['pmos', { model: 'IRF9540' }],
        L: ['led', {}],
        R: ['resistor', { ohms: 470 }],
      },
      'B.+ Q.D, Q.S R.a, R.b L.a, L.k B.-, Q.G B.-',
    );
    expect(problems(simulate(b), 2)).toEqual([]);
  });

  it('an LED on a battery that something else drags down', () => {
    // 2.2 Ω pulls the 9 V down to 5 V. That won't last, so the resistor is for all 9 V of it.
    const b = wired(
      { B: ['battery', NINE], L: ['led', {}], R: ['resistor', { ohms: 2.2, watts: 2 }] },
      'B.+ L.a, L.k B.-, B.+ R.a, R.b B.-',
    );
    const [d] = problems(simulate(b));
    expect(d!.title).toBe('LED1 burned out');
    expect(d!.detail).toContain('621 mA rushed through it');
    expect(d!.fix).toContain('7.1 V ÷ 20 mA = 355 Ω, and 390 Ω is the next size up');
  });

  it('two transistors that drag the battery down for each other', () => {
    // Either base pulls the 6 V down to 1 V. Worked out for that, 33 Ω would seem to do.
    const parts: Record<string, [string, Props]> = {
      B: ['battery', AA4],
      Q1: ['npn', { model: '2N3904' }],
      Q2: ['npn', { model: '2N3904' }],
      L1: ['led', {}],
      L2: ['led', {}],
      R1: ['resistor', { ohms: 220 }],
      R2: ['resistor', { ohms: 220 }],
    };
    const loads = 'B.+ R1.a, R1.b L1.a, L1.k Q1.C, Q1.E B.-, B.+ R2.a, R2.b L2.a, L2.k Q2.C, Q2.E B.-';
    const broke = breakages(simulate(wired(parts, `${loads}, B.+ Q1.B, B.+ Q2.B`)), 1);
    expect(broke.map((d) => d.title)).toEqual(['Q1 burned out', 'Q2 burned out']);
    // (6 V − 0.8 V) ÷ 10 mA = 520 Ω.
    for (const d of broke) expect(d.fix).toBe('Put a 560 Ω resistor in front of its base.');
    const [get] = broke[0]!.actions!;
    if (get?.kind !== 'place') throw new Error('nothing to place');
    const cured = wired(
      { ...parts, R3: [get.type, get.props], R4: [get.type, get.props] },
      `${loads}, B.+ R3.a, R3.b Q1.B, B.+ R4.a, R4.b Q2.B`,
    );
    expect(problems(simulate(cured), 5)).toEqual([]);
  });

  /** What the warnings about a part offer to do. */
  const offers = (b: CircuitBuilder, part: string, seconds: number): string[] => {
    const sim = simulate(b);
    const monitor = new Monitor();
    sim.run(seconds);
    monitor.look(sim);
    const about = monitor.list.filter((d) => d.parts![0] === part);
    return about.flatMap((d) => d.actions ?? []).map((a) => a.label);
  };

  it('a resistor that has to stand all of the battery’s volts later on', () => {
    // Q2 holds the 9 V down to 1 V. Without it, Q1's 140 mA make 1.2 W in those 68 Ω.
    const b = wired(
      {
        B: ['battery', NINE],
        Q1: ['npn', { model: '2N3904' }],
        Q2: ['npn', { model: '2N3904' }],
        RB: ['resistor', { ohms: 47, watts: 2 }],
        RC: ['resistor', { ohms: 1000 }],
      },
      'B.+ Q1.C, B.+ RB.a, RB.b Q1.B, Q1.E B.-, B.+ Q2.B, B.+ RC.a, RC.b Q2.C, Q2.E B.-',
    );
    expect(offers(b, 'Q1', 0.2)).toEqual(['Get a 68 Ω, 2 W resistor']);
  });

  it('an LED that has nothing to do with the battery that is dragged down', () => {
    const b = wired(
      {
        B: ['battery', NINE],
        L: ['led', {}],
        R: ['resistor', { ohms: 100 }],
        B2: ['battery', AA4],
        Q: ['npn', { model: '2N3904' }],
        RC: ['resistor', { ohms: 220 }],
      },
      'B.+ R.a, R.b L.a, L.k B.-, B2.+ Q.B, B2.+ RC.a, RC.b Q.C, Q.E B2.-',
    );
    expect(offers(b, 'L', 0.1)).toEqual(['Change R1 to 390 Ω']);
  });

  it('a potentiometer whose resistor is at the wrong leg to help', () => {
    const b = wired(
      {
        B: ['battery', NINE],
        P: ['pot', { ohms: 1000, turn: 0.02 }],
        R: ['resistor', { ohms: 1000 }],
      },
      'B.+ P.a, P.w B.-, P.b R.a, R.b B.-',
    );
    const [d] = problems(simulate(b));
    expect(d!.title).toBe('RV1 burned out');
    expect(d!.fix).toContain('Put a 680 Ω resistor in series with its middle leg');
    expect(d!.actions!.map((a) => a.label)).toEqual(['Get a 680 Ω resistor']);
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

describe('chips, displays and bench supplies', () => {
  const PS = (volts: number, limit = 3): [string, Props] => ['supply', { volts, limit }];
  const REG = 'P.+ U.in, P.- U.gnd, U.out R.a, R.b P.-';

  interface Trouble {
    name: string;
    parts: Record<string, [string, Props]>;
    wires: string;
    title: string;
    says: string[];
    buttons: string[];
    /** For a button that gives a new part: the wires as they are with it in place (as X). */
    placed?: string;
  }

  const CASES: Trouble[] = [
    {
      name: 'an RGB LED with too small a resistor for one colour',
      parts: {
        P: PS(5),
        L: ['rgb', {}],
        R: ['resistor', { ohms: 47 }],
        Q: ['resistor', { ohms: 150 }],
      },
      wires: 'P.+ R.a, R.b L.r, P.+ Q.a, Q.b L.b, L.com P.-',
      title: "LED1's red light is getting too much current",
      says: ['3.1 V ÷ 20 mA = 155 Ω', 'Change R1 to 180 Ω'],
      buttons: ['Change R1 to 180 Ω'],
    },
    {
      name: 'a display segment without a resistor',
      parts: { P: PS(5), L: ['display', {}] },
      wires: 'P.+ L.g, L.com P.-',
      title: "DS1's segment g burned out",
      says: ['Put a 180 Ω resistor in series with its segment g', '3.1 V ÷ 20 mA = 155 Ω'],
      buttons: ['Get a 180 Ω resistor'],
      placed: 'P.+ X.a, X.b L.g, L.com P.-',
    },
    {
      name: 'a display with + on its common leg',
      parts: { P: PS(5), L: ['display', {}], R: ['resistor', { ohms: 150 }] },
      wires: 'P.+ L.com, L.a R.a, R.b P.-',
      title: 'DS1 is connected the wrong way round',
      says: ['Connect its common leg to −'],
      buttons: [],
    },
    {
      name: 'a bridge that carries too much',
      parts: { P: PS(12), B: ['bridge', {}], R: ['switch', { on: true }] },
      wires: 'P.+ B.~1, P.- B.~2, B.+ R.a, R.b B.-',
      title: 'BR1 burned out',
      says: ['made for 1 A', 'Let less current through it'],
      buttons: ['Get a 68 Ω, 2 W resistor'],
      placed: 'P.+ X.a, X.b B.~1, P.- B.~2, B.+ R.a, R.b B.-',
    },
    {
      name: 'a phototransistor straight across the supply',
      parts: { P: PS(15), Q: ['phototransistor', { lux: 5000 }] },
      wires: 'P.+ Q.C, Q.E P.-',
      title: 'Q1 is overheating',
      says: ['safe even in full daylight'],
      buttons: ['Get a 1 kΩ, ½ W resistor'],
      placed: 'P.+ X.a, X.b Q.C, Q.E P.-',
    },
    {
      name: 'a solar panel that gets current from a battery',
      parts: { B: ['battery', NINE], S: ['solar', { lux: 500 }] },
      wires: 'B.+ S.+, B.- S.-',
      title: 'Current is flowing backwards into PV1',
      says: ['1N5819', 'stripe pointing away from the panel'],
      buttons: ['Get a 1N5819 diode'],
      placed: 'S.+ X.a, X.k B.+, B.- S.-',
    },
    {
      name: 'a reed switch with a big load',
      parts: { P: PS(9), S: ['reed', { magnet: true }], R: ['switch', { on: true }] },
      wires: 'P.+ S.a, S.b R.a, R.b P.-',
      title: "SW1's contacts welded together",
      says: ['about 0.5 A', 'gate of a MOSFET'],
      buttons: [],
    },
    {
      name: 'a regulator without enough to work with',
      parts: { P: PS(5), U: ['regulator', {}], R: ['resistor', { ohms: 220 }] },
      wires: REG,
      title: "U1 doesn't get enough volts to work with",
      says: ['instead of 5 V', 'Feed it at least 7 V'],
      buttons: ['Set PS1 to 8 V'],
    },
    {
      name: 'a regulator that has too much to burn off',
      parts: { P: PS(20), U: ['regulator', {}], R: ['resistor', { ohms: 22, watts: 2 }] },
      wires: REG,
      title: 'U1 got too hot and switched itself off',
      says: ['the 15 V between them', '1.5 W for every 100 mA', '7.5 V is enough'],
      buttons: ['Set PS1 to 7.5 V'],
    },
    {
      name: 'a 555 with its supply backwards',
      parts: { P: PS(9), U: ['timer', {}] },
      wires: 'P.+ U.gnd, P.- U.vcc',
      title: 'U1 burned out',
      says: ['Swap its supply', '"Supply (+) (pin 8)" belongs at +'],
      buttons: [],
    },
    {
      name: 'a 555 on too many volts',
      parts: { P: PS(20), U: ['timer', {}] },
      wires: 'P.+ U.vcc, P.- U.gnd',
      title: 'U1 gets too many volts',
      says: ['made for 18 V at most', 'Turn PS1 down to 13 V'],
      buttons: ['Set PS1 to 13 V'],
    },
    {
      name: 'a 555 on too few volts',
      parts: { P: PS(3), U: ['timer', {}] },
      wires: 'P.+ U.vcc, P.- U.gnd',
      title: "U1 doesn't get enough volts",
      says: ['at least 4.5 V'],
      buttons: ['Set PS1 to 5 V'],
    },
    {
      name: 'a 555 whose discharge leg goes straight to +',
      parts: { P: PS(9), U: ['timer', {}], R: ['resistor', { ohms: 10_000 }] },
      wires: 'P.+ U.vcc, P.- U.gnd, P.+ U.dis, P.+ U.thr, P.+ R.a, R.b U.trig',
      title: 'U1 burned out',
      says: ['Discharge (pin 7)', 'in series with that leg'],
      buttons: ['Get a 33 Ω, 2 W resistor'],
      placed: 'P.+ U.vcc, P.- U.gnd, P.+ X.a, X.b U.dis, P.+ U.thr, P.+ R.a, R.b U.trig',
    },
    {
      name: 'a temperature sensor on a 9 V battery',
      parts: { B: ['battery', NINE], U: ['tmp36', {}] },
      wires: 'B.+ U.v+, B.- U.gnd',
      title: 'U1 burned out',
      says: ['made for 7 V at most', 'A 7805 regulator makes 5 V'],
      buttons: ['Get a 7805'],
      placed: 'B.+ X.in, B.- X.gnd, X.out U.v+, B.- U.gnd',
    },
    {
      name: 'a bench supply that saves an LED',
      parts: { P: PS(9, 0.02), L: ['led', {}] },
      wires: 'P.+ L.a, L.k P.-',
      title: 'PS1 is holding the current back',
      says: ['more than the 20 mA it is set to', 'more would break LED1', '355 Ω'],
      buttons: ['Get a 390 Ω resistor'],
      placed: 'P.+ X.a, X.b L.a, L.k P.-',
    },
    {
      name: 'a bench supply set too low',
      parts: { P: PS(5, 0.05), R: ['resistor', { ohms: 50, watts: 1 }] },
      wires: 'P.+ R.a, R.b P.-',
      title: 'PS1 is holding the current back',
      says: ['goes through R1 (50 Ω)', 'Set its limit to 200 mA'],
      buttons: ["Set PS1's limit to 200 mA"],
    },
    {
      name: 'a motor on too many volts from a bench supply',
      parts: { P: PS(12), M: ['motor', { load: 0.5 }] },
      wires: 'P.+ M.a, M.b P.-',
      title: 'M1 is overheating',
      says: ['turn PS1 down'],
      buttons: ["Ease M1's load to 30 %", 'Set PS1 to 3 V'],
    },
  ];

  it.each(CASES)('$name', ({ parts, wires, title, says, buttons, placed }) => {
    const { circuit } = wired(parts, wires);
    const sim = new Simulator(compileNetlist(circuit));
    const [d] = problems(sim, 60);
    expect(d?.title).toBe(title);
    const text = `${d!.detail} ${d!.fix}`;
    for (const s of says) expect(text).toContain(s);
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
    expect((d!.actions ?? []).map((a) => a.label)).toEqual(buttons);
    for (const a of d!.actions ?? []) {
      let after: Circuit;
      if (a.kind === 'place') after = wired({ ...parts, X: [a.type, a.props] }, placed!).circuit;
      else {
        after = wrecked(circuit, sim);
        after.parts = after.parts.map((p) =>
          a.changes.filter((ch) => ch.part === p.id).reduce((q, ch) => applyChange(q, ch), p),
        );
      }
      expect(problems(new Simulator(compileNetlist(after)), 60).map((p) => p.title)).toEqual([]);
    }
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
