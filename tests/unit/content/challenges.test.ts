import { describe, expect, it } from 'vitest';
import { Bench } from '../../../src/circuits/bench';
import { CHALLENGE_GROUPS, CHALLENGES, findChallenge, type Verdict } from '../../../src/content/challenges';
import { judge, sameWay, ways } from '../../../src/content/challenges/attempt';
import { findEntry } from '../../../src/content/guide';
import { Lab, OutOfPatience } from '../../../src/content/lab';
import { linksOf, plain } from '../../../src/content/rich';
import { SCENARIOS } from '../../../src/content/scenarios';
import { input, output } from '../../../src/content/scenarios/logic';
import { astable } from '../../../src/content/scenarios/time';
import { cloneCircuit, hasName, type Circuit } from '../../../src/engine';
import { linkOf } from '../../../src/ui/links';
import { expectComplete, expectNeat } from './wiring';

const get = (id: string) => findChallenge(id)!;
const said = (v: Verdict): string => v.findings.map((f) => f.text).join('\n');

/** Try a circuit out for a challenge. */
const attempt = (id: string, circuit: Circuit): Verdict => judge(get(id), circuit);

/** The solution, with something changed. */
function almost(id: string, change: (c: Circuit) => void): Verdict {
  const circuit = get(id).bench(true);
  change(circuit);
  return attempt(id, circuit);
}

const part = (c: Circuit, type: string, props: Record<string, unknown> = {}) => {
  const hits = c.parts.filter(
    (p) => p.type === type && Object.entries(props).every(([k, v]) => p.props[k] === v),
  );
  expect(hits.length, `${type} ${JSON.stringify(props)}`).toBeGreaterThan(0);
  return hits[0]!;
};
const remove = (c: Circuit, id: string): void => void (c.parts = c.parts.filter((p) => p.id !== id));

describe('challenges', () => {
  it('have names of their own and something to say', () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
    const titles = [...CHALLENGES, ...SCENARIOS].map((c) => c.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(CHALLENGE_GROUPS.map((g) => g.id)).size).toBe(CHALLENGE_GROUPS.length);
    for (const c of CHALLENGES) {
      expect(c.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(c.bench(false).name, c.id).toBe(c.title);
      expect(c.bench(true).name, c.id).toBe(c.title);
      expect(c.blurb.length, c.id).toBeLessThan(90);
      expect(c.hints.length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.guide.length, c.id).toBeGreaterThan(0);
      for (const id of c.guide) expect(findEntry(id), `${c.id}: ${id}`).toBeDefined();
      for (const text of [c.goal, ...c.hints, c.done]) {
        expect(plain(text), c.id).not.toMatch(/[*`[\]]|undefined|NaN/);
        for (const to of linksOf(text)) expect(linkOf(to), `${c.id}: ${to}`).not.toBeNull();
      }
    }
  });

  it('are about the parts that have a name', () => {
    for (const c of CHALLENGES) {
      const roles = (solved: boolean) =>
        c
          .bench(solved)
          .parts.filter(hasName)
          .map((p) => [p.label, p.id, p.type, p.x, p.y]);
      // They stay where they are in the solution, so nobody has to look for them.
      const sorted = (list: unknown[][]) => list.map((r) => r.join(' ')).sort();
      expect(sorted(roles(true)), c.id).toEqual(sorted(roles(false)));
      const named = roles(false).map((r) => String(r[0]));
      const bold = [...c.goal.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]!);
      expect([...new Set(bold)].sort(), c.id).toEqual([...named].sort());
    }
  });

  describe.each(CHALLENGES.map((c) => [c.id, c] as const))('%s', (id, c) => {
    it('is put together with care', () => {
      expect(c.bench(false)).toEqual(c.bench(false));
      expectNeat(c.bench(false), id);
      expectNeat(c.bench(true), id);
      expectComplete(c.bench(true), id);
    });

    it('is not solved at the beginning, but it can be', () => {
      const before = judge(c, c.bench(false));
      expect(before.solved).toBe(false);
      expect(before.parts).toBe(0);
      const after = judge(c, c.bench(true));
      expect(said(after), id).not.toMatch(/undefined|NaN/);
      expect(after.findings.filter((f) => !f.ok)).toEqual([]);
      expect(after.solved).toBe(true);
    });

    it('leaves the bench alone', () => {
      const circuit = c.bench(true);
      const copy = cloneCircuit(circuit);
      judge(c, circuit);
      expect(circuit).toEqual(copy);
    });
  });
});

describe('whatever works is right', () => {
  const bench = (rails = true): Bench => new Bench('Mine', { battery: '9v', rails });
  const gate = (build: (b: Bench) => void, column = 22): Circuit => {
    const b = bench();
    input(b, 'A');
    input(b, 'B');
    build(b);
    output(b, column);
    return b.done();
  };

  const other: Record<string, () => Circuit> = {
    'light: the resistor after the LED': () => {
      const b = bench(false);
      b.across('led', 'e14', 'e15', { color: 'red' }, { label: 'LIGHT' });
      b.across('resistor', 'a15', '-15', { ohms: 680 });
      return b.join('T14', '+').done();
    },
    'half: an op-amp that follows a weak divider': () => {
      const b = bench();
      b.put('flag', 'f4', {}, { label: 'OUT' });
      b.across('resistor', 'h4', 'h8', { ohms: 10_000 }, { label: 'LOAD' });
      b.across('resistor', '+10', 'a10', { ohms: 100_000 });
      b.across('resistor', 'c10', 'c14', { ohms: 100_000 });
      b.put('opamp', 'f20');
      b.join('B8', '_-').join('T14', '-').join('T20', '+').join('B23', '_-');
      return b.join('T10', 'B22').join('B20', 'B21').join('B20', 'B4').done();
    },
    'stairs: each switch takes + or −, with the lamp between them': () => {
      const b = new Bench('Mine', { battery: 'aa4' });
      b.put('slide', 'e5', {}, { label: 'DOWN' });
      b.put('slide', 'e14', {}, { label: 'UP' });
      b.put('bulb', 'e22', { kind: '6v' }, { label: 'LAMP' });
      b.join('T5', '-').join('T7', '+').join('T14', '-').join('T16', '+');
      return b.join('T6', 'T22').join('T15', 'T24').done();
    },
    'fridge: a MOSFET': () => {
      const b = bench(false);
      b.put('ldr', 'e5', {}, { label: 'EYE' });
      b.put('buzzer', 'e20', {}, { label: 'BUZZER' });
      b.put('nmos', 'e13');
      b.across('resistor', 'b14', 'b10', { ohms: 10_000 });
      b.join('T5', '+').join('T7', 'T14').join('T10', '-').join('T13', '-');
      return b.join('T15', 'T23').join('T20', '+').done();
    },
    'leaving: a small capacitor is enough for a MOSFET': () => {
      const b = bench(false);
      b.put('button', 'e3', {}, { label: 'BUTTON' });
      b.across('led', 'e22', 'e23', { color: 'yellow' }, { label: 'LIGHT' });
      b.across('capacitor', 'b9', 'b11', { farads: 1e-6 });
      b.across('resistor', 'd9', 'd13', { ohms: 6_800_000 });
      b.put('nmos', 'c16');
      b.across('resistor', '+22', 'a22', { ohms: 470 });
      b.join('+', 'T3').join('T5', 'T9').join('T11', '-').join('T13', '-').join('T9', 'T17');
      return b.join('T16', '-').join('T18', 'T23').done();
    },
    'warm: a transistor on its own': () => {
      const b = bench(false);
      b.put('ntc', 'e5', {}, { label: 'SENSOR' });
      b.across('led', 'e20', 'e21', { color: 'red' }, { label: 'LIGHT' });
      b.put('npn', 'c13');
      b.across('resistor', 'b7', 'b11', { ohms: 470 });
      b.across('resistor', '+20', 'a20', { ohms: 470 });
      b.join('T5', '+').join('T11', '-').join('T7', 'T14').join('T13', '-');
      return b.join('T15', 'T21').done();
    },
    'five: a Zener diode and a transistor': () => {
      const b = new Bench('Mine', { supply: { volts: 9, limit: 1 }, rails: true });
      b.put('flag', 'f20', {}, { label: 'OUT' });
      b.across('resistor', 'h20', 'h24', { ohms: 100, watts: 0.5 }, { label: 'LOAD' });
      b.across('resistor', 'j20', 'j24', { ohms: 10_000 });
      b.across('resistor', '+5', 'a5', { ohms: 470 });
      b.across('zener', 'c9', 'c5', { volts: 5.6 });
      b.put('npn', 'c13', { model: '2N2222' });
      b.join('B24', '_-').join('T9', '-').join('T5', 'T14').join('T15', '+');
      return b.join('T13', 'B20').done();
    },
    'muscle: no diode, for this transistor can take the kick': () => {
      const circuit = get('muscle').bench(true);
      remove(circuit, part(circuit, 'diode').id);
      return circuit;
    },
    'waves: a single diode and a bigger capacitor': () => {
      const b = new Bench('Mine');
      b.beside('generator', -2, 9, { wave: 'sine', hz: 50, vpp: 20 });
      b.across('resistor', 'c22', 'c26', { ohms: 1000 }, { label: 'LOAD' });
      b.across('diode', 'c5', 'c9', { model: '1N4001' });
      b.put('electrolytic', 'e14', { farads: 4.7e-4, volts: 16 });
      const g = b.done().parts.at(-4)!.id;
      b.join(`${g}.+`, 'T5').join(`${g}.-`, '-').join('T9', '+').join('T14', '+').join('T15', '-');
      return b.join('T22', '+').join('T26', '-').done();
    },
    'or: two transistors that follow': () =>
      gate((b) => {
        b.across('resistor', 'b4', 'b8', { ohms: 10_000 });
        b.across('resistor', 'i4', 'i8', { ohms: 10_000 });
        b.put('npn', 'c12');
        b.put('npn', 'c17');
        b.join('T8', 'T13').join('B8', 'T18').join('T14', '+').join('T19', '+');
        b.join('T12', 'T17').join('T17', 'T22');
      }),
    'not: a light between + and the switch': () => {
      const b = bench();
      input(b, 'A');
      b.across('resistor', '+20', 'a20', { ohms: 1000 });
      b.across('led', 'e20', 'e21', { color: 'green' }, { label: 'OUT' });
      return b.join('T21', 'T4').done();
    },
    'xor: the sneaky way': () => {
      const b = bench();
      input(b, 'A');
      input(b, 'B');
      b.put('bridge', 'e12');
      b.across('resistor', 'b22', 'b26', { ohms: 1000 });
      b.across('led', 'e26', 'e27', { color: 'green' }, { label: 'OUT' });
      b.join('T4', 'B12').join('B4', 'B14').join('T12', 'T22');
      return b.join('T27', 'T14').done();
    },
    'latch: a 555': () => {
      const b = bench();
      b.put('button', 'e1', {}, { label: 'SET' });
      b.put('button', 'e5', {}, { label: 'RESET' });
      b.put('timer', 'f12');
      b.across('resistor', '_+10', 'i10', { ohms: 10_000 });
      b.across('resistor', '_+17', 'i17', { ohms: 10_000 });
      b.join('T12', '+').join('B12', '_-').join('T14', '-').join('B10', 'B13').join('B17', 'B15');
      b.join('B1', '_-').join('B3', 'B13').join('B5', '_-').join('B7', 'B15').join('B14', 'T22');
      output(b, 22);
      return b.done();
    },
  };

  it.each(Object.keys(other))('%s', (name) => {
    const verdict = attempt(name.slice(0, name.indexOf(':')), other[name]!());
    expect(verdict.findings.filter((f) => !f.ok)).toEqual([]);
    expect(verdict.solved).toBe(true);
  });
});

describe('nearly right is not right, and the judge says why', () => {
  const miss: Record<string, [() => Verdict, RegExp]> = {
    'light: no resistor': [
      () =>
        almost('light', (c) => {
          const r = part(c, 'resistor');
          remove(c, r.id);
          c.wires.push({ id: 'w99', a: [r.x, r.y], b: [r.x, r.y + 3], color: 1 });
        }),
      /^LIGHT burned out\. Put a \d+ Ω resistor in series with it.*$/,
    ],
    'light: too dark': [
      () => almost('light', (c) => (part(c, 'resistor').props.ohms = 10_000)),
      /^7\d\d µA go through LIGHT\. Between 5 and 20 mA would be right\.$/,
    ],
    'light: the LED the wrong way round': [
      () =>
        almost('light', (c) => {
          const led = part(c, 'led');
          Object.assign(led, { x: led.x + 1, rot: 2 });
        }),
      /No current gets through LIGHT/,
    ],
    'own: one resistor for both': [
      () => {
        const b = new Bench('Mine', { battery: '9v' });
        b.across('led', 'e8', 'e9', { color: 'red' }, { label: 'RED' });
        b.across('led', 'e20', 'e21', { color: 'green' }, { label: 'GREEN' });
        b.across('resistor', '+8', 'a8', { ohms: 330 });
        b.join('T8', 'T20').join('T9', '-').join('T21', '-');
        return attempt('own', b.done());
      },
      /RED gets .* mA, and GREEN .*Between 3 and 20 mA each/,
    ],
    'own: one behind the other': [
      () => {
        const b = new Bench('Mine', { battery: '9v' });
        b.across('led', 'e8', 'e9', { color: 'red' }, { label: 'RED' });
        b.across('led', 'e20', 'e21', { color: 'green' }, { label: 'GREEN' });
        b.across('resistor', '+8', 'a8', { ohms: 330 });
        b.join('T9', 'T20').join('T21', '-');
        return attempt('own', b.done());
      },
      /With RED pulled out, GREEN goes dark\./,
    ],
    'half: too weak': [
      () => almost('half', (c) => c.parts.forEach((p) => p.type === 'resistor' && (p.props.ohms = 10_000))),
      /^With LOAD, OUT is at 3 V\. 4\.5 V would be right\.\nWithout LOAD, OUT is at 4\.5 V\.$/,
    ],
    'dimmer: only two legs of the knob': [
      () => {
        const b = new Bench('Mine', { battery: '9v' });
        b.put('pot', 'e5', { ohms: 10_000 }, { label: 'KNOB' });
        b.across('led', 'e18', 'e19', { color: 'yellow' }, { label: 'LIGHT' });
        b.across('resistor', 'b14', 'b18', { ohms: 470 });
        b.join('T7', '+').join('T6', 'T14').join('T19', '-');
        return attempt('dimmer', b.done());
      },
      /LIGHT never gets dark: 6\d\d µA are the least it gets/,
    ],
    'stairs: two switches in a row': [
      () => {
        const b = new Bench('Mine', { battery: 'aa4' });
        b.put('slide', 'e5', {}, { label: 'DOWN' });
        b.put('slide', 'e14', {}, { label: 'UP' });
        b.put('bulb', 'e22', { kind: '6v' }, { label: 'LAMP' });
        b.join('+', 'T6').join('T7', 'T16').join('T15', 'T22').join('T24', '-');
        return attempt('stairs', b.done());
      },
      /There are times when flicking a switch changes nothing/,
    ],
    'stairs: only one of them does anything': [
      () => {
        const b = new Bench('Mine', { battery: 'aa4' });
        b.put('slide', 'e5', {}, { label: 'DOWN' });
        b.put('slide', 'e14', {}, { label: 'UP' });
        b.put('bulb', 'e22', { kind: '6v' }, { label: 'LAMP' });
        b.join('+', 'T6').join('T7', 'T22').join('T24', '-');
        return attempt('stairs', b.done());
      },
      /There are times when flicking UP changes nothing/,
    ],
    'fridge: nothing holds the base down': [
      () => almost('fridge', (c) => remove(c, part(c, 'resistor').id)),
      /With the door shut, BUZZER still gets 1\.\d+ mA/,
    ],
    'leaving: the capacitor feeds the light itself': [
      () => {
        const b = new Bench('Mine', { battery: '9v' });
        b.put('button', 'e3', {}, { label: 'BUTTON' });
        b.across('led', 'e22', 'e23', { color: 'yellow' }, { label: 'LIGHT' });
        b.put('electrolytic', 'e9', { farads: 1e-4, volts: 16 });
        b.across('resistor', 'b18', 'b22', { ohms: 470 });
        b.join('+', 'T3').join('T5', 'T9').join('T10', '-').join('T9', 'T18').join('T23', '-');
        return attempt('leaving', b.done());
      },
      /Three seconds after that, it gets nothing any more/,
    ],
    'clockwork: too fast': [
      () => almost('clockwork', (c) => (part(c, 'resistor', { ohms: 68_000 }).props.ohms = 47_000)),
      /LIGHT comes on every 0\.7\d s\. Between 0\.9 and 1\.1 s would be right/,
    ],
    'clockwork: always on': [
      () => {
        const b = new Bench('Mine', { battery: '9v', rails: true });
        b.across('led', 'h21', 'h22', { color: 'green' }, { label: 'LIGHT' });
        b.across('resistor', 'j17', 'j21', { ohms: 470 });
        return attempt('clockwork', b.join('B17', '_+').join('B22', '_-').done());
      },
      /LIGHT shines, but it never goes off/,
    ],
    'concert-pitch: too high': [
      () => almost('concert-pitch', (c) => (part(c, 'resistor', { ohms: 16_000 }).props.ohms = 10_000)),
      /SPEAKER hums at 6\d\d Hz\. That is too high/,
    ],
    'warm: a knob in the wrong place': [
      () => almost('warm', (c) => (part(c, 'pot').props.turn = 0.4)),
      /At 30 °C, LIGHT gets .* It should be dark/,
    ],
    'muscle: the gate stays full': [
      () => almost('muscle', (c) => remove(c, part(c, 'resistor').id)),
      /Five seconds after letting go, it still turns at 8\d\d0 rpm/,
    ],
    'muscle: a transistor that is too small': [
      () => {
        const b = new Bench('Mine', { battery: 'aa2' });
        b.put('button', 'e4', {}, { label: 'BUTTON' });
        b.put('motor', 'f21', {}, { label: 'MOTOR' });
        b.put('npn', 'c13');
        b.across('resistor', 'b6', 'b10', { ohms: 1000 });
        b.join('T4', '+').join('T10', 'T14').join('T13', '-').join('T15', 'B23');
        return attempt('muscle', b.join('B21', '+').done());
      },
      /MOTOR|Q1/,
    ],
    'five: two resistors': [
      () => {
        const b = new Bench('Mine', { supply: { volts: 9, limit: 1 }, rails: true });
        b.put('flag', 'f20', {}, { label: 'OUT' });
        b.across('resistor', 'h20', 'h24', { ohms: 100, watts: 0.5 }, { label: 'LOAD' });
        b.across('resistor', '_+20', 'i20', { ohms: 47, watts: 1 });
        return attempt('five', b.join('B24', '_-').done());
      },
      /With 12 V from the supply and without LOAD, OUT is at 12 V/,
    ],
    'ten-times: eleven': [
      () => almost('ten-times', (c) => (part(c, 'resistor', { ohms: 18_000 }).props.ohms = 20_000)),
      /at IN turn into .* at OUT\. That is 11\.0 times as much/,
    ],
    'waves: no capacitor': [
      () => almost('waves', (c) => remove(c, part(c, 'electrolytic').id)),
      /At times, LOAD only gets/,
    ],
    'waves: straight on': [
      () => {
        const b = new Bench('Mine');
        const g = b.beside('generator', -2, 9, { wave: 'sine', hz: 50, vpp: 20 });
        b.across('resistor', 'c22', 'c26', { ohms: 1000 }, { label: 'LOAD' });
        return attempt('waves', b.join(`${g}.+`, 'T22').join(`${g}.-`, 'T26').done());
      },
      /LOAD gets everything from −9\.\d+ V to 9\.\d+ V: both ways round/,
    ],
    'or: two plain wires': [
      () =>
        attempt(
          'or',
          gate((b) => b.join('T4', 'T22').join('B4', 'T22')),
        ),
      /^When A says no and B says yes, only \d+ mV are left of the battery's 9 V\. That is a short circuit\.\nB1 is overloaded/,
    ],
    'and: an or': [() => attempt('and', get('or').bench(true)), /^2 of 4 lines are right\.$/],
    'nand: an and': [() => attempt('nand', get('and').bench(true)), /^No line is right\.$/],
    'nor: a nand': [() => attempt('nor', get('nand').bench(true)), /^2 of 4 lines are right\.$/],
    'xor: an or': [() => attempt('xor', get('or').bench(true)), /^3 of 4 lines are right\.$/],
    'adder: nothing to carry': [
      // (The resistor that pulls column 22 up at the bottom.)
      () => almost('adder', (c) => remove(c, part(c, 'resistor', { ohms: 1000 }).id)),
      /^3 of 4 lines are right\.$/,
    ],
    'not: swapping the wires of the switch': [
      () => {
        const b = new Bench('Mine', { battery: '9v', rails: true });
        b.put('slide', 'e3', {}, { label: 'A' });
        b.join('T3', '+').join('T5', '-').join('T4', 'T22');
        output(b, 22);
        return attempt('not', b.done());
      },
      /^No line is right\.$/,
    ],
    'not: a switch that only says no': [
      () => {
        const b = new Bench('Mine', { battery: '9v', rails: true });
        b.put('slide', 'e3', {}, { label: 'A' });
        b.join('T3', '-').join('T5', '-').join('T22', '+');
        output(b, 22);
        return attempt('not', b.done());
      },
      /A says no whichever way its switch is/,
    ],
    'latch: a light that forgets': [
      () => {
        const b = new Bench('Mine', { battery: '9v', rails: true });
        b.put('button', 'e1', {}, { label: 'SET' });
        b.put('button', 'e5', {}, { label: 'RESET' });
        output(b, 22);
        return attempt('latch', b.join('T1', '+').join('T3', 'T22').done());
      },
      /Let go of SET, and OUT goes dark again/,
    ],
    'latch: no way back': [
      () =>
        almost('latch', (c) => {
          const { x } = part(c, 'button', {});
          expect(x).toBe(1);
          c.wires = c.wires.filter((w) => ![w.a, w.b].some(([px, py]) => px === 5 && py < 9));
        }),
      /Press RESET, and OUT goes on shining/,
    ],
  };

  function gate(build: (b: Bench) => void): Circuit {
    const b = new Bench('Mine', { battery: '9v', rails: true });
    input(b, 'A');
    input(b, 'B');
    build(b);
    output(b, 22);
    return b.done();
  }

  it.each(Object.keys(miss))('%s', (name) => {
    const [run, words] = miss[name]!;
    const verdict = run();
    expect(verdict.solved).toBe(false);
    expect(said(verdict)).toMatch(words);
  });
});

describe('the judge', () => {
  it('knows its parts by their names', () => {
    // A new LED with the old name is as good as the old one, whatever it is called inside.
    const renamed = almost('light', (c) => (part(c, 'led').id = 'p99'));
    expect(renamed.solved).toBe(true);
    // One that lost its name is still the only LED there is.
    expect(almost('light', (c) => delete part(c, 'led').label).solved).toBe(true);
    // Everything else is up to whoever builds it, the breadboard included.
    const own = almost('light', (c) => {
      Object.assign(part(c, 'breadboard'), { id: 'mine', label: 'BB7' });
      Object.assign(part(c, 'battery'), { id: 'mine2', label: 'B9' });
    });
    expect(own.solved).toBe(true);
    const gone = almost('light', (c) => remove(c, 'light'));
    expect(said(gone)).toMatch(/^LIGHT is missing\. .*LED/);
    // Two that changed names are taken by them.
    const swapped = almost('own', (c) => {
      const [red, green] = c.parts.filter((p) => p.type === 'led');
      [red!.label, green!.label] = ['GREEN', 'RED'];
    });
    expect(swapped.solved).toBe(true);
  });

  it('wants whole parts, and no more batteries than there were', () => {
    const dead = almost('light', (c) => (part(c, 'led').props.dead = 'burnt'));
    expect(said(dead)).toBe('LIGHT is broken. Put in a new one first.');
    const more = almost('light', (c) => c.parts.push({ ...part(c, 'battery'), id: 'more', x: -9, y: 12 }));
    expect(said(more)).toBe('There is another battery on the bench. It has to work without.');
    const none = almost('light', (c) => remove(c, 'V'));
    expect(said(none)).toBe('The battery is missing. It has to work with that one.');
  });

  it('puts a full battery in, and sets the supply as it was', () => {
    expect(almost('light', (c) => (part(c, 'battery').props.charge = 0)).solved).toBe(true);
    expect(almost('light', (c) => (part(c, 'battery').props.kind = 'coin')).solved).toBe(true);
    expect(almost('five', (c) => (part(c, 'supply').props.volts = 5)).solved).toBe(true);
  });

  it('counts what was added, but not what only shows things', () => {
    expect(judge(get('light'), get('light').bench(true)).parts).toBe(1);
    const measured = almost('light', (c) =>
      c.parts.push({ id: 'm', type: 'meter', x: 20, y: -9, rot: 0, props: { dial: 'vdc' } }),
    );
    expect(measured).toMatchObject({ solved: true, parts: 1 });
  });

  it('can tell its own way from other ones', () => {
    const mine = get('or').bench(true);
    expect(sameWay(cloneCircuit(mine), mine)).toBe(true);
    mine.parts.at(-1)!.x += 1;
    expect(sameWay(mine, get('or').bench(true))).toBe(false);
    expect(sameWay(get('or').bench(false), get('or').bench(true))).toBe(false);
  });

  it('goes through all the ways to set the switches', () => {
    expect(ways(1)).toEqual([[false], [true]]);
    expect(ways(2)).toEqual([
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ]);
    expect(judge(get('adder'), get('adder').bench(true)).rows).toEqual([
      { inputs: [false, false], got: [false, false] },
      { inputs: [false, true], got: [false, true] },
      { inputs: [true, false], got: [false, true] },
      { inputs: [true, true], got: [true, false] },
    ]);
  });

  it('gives up when something takes forever', () => {
    const b = new Bench('Mine', { battery: '9v', rails: true });
    astable(b, 1000, ['capacitor', { farads: 1e-9 }]);
    b.across('resistor', 'c12', 'c16', { ohms: 1000 });
    const lab = new Lab(b.join('T16', 'T11').done(), 50);
    expect(() => lab.run(100)).toThrow(OutOfPatience);
  });
});
