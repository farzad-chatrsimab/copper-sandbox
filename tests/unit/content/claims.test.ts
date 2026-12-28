import { describe, expect, it } from 'vitest';
import { findEntry } from '../../../src/content/guide';
import type { Demo } from '../../../src/content/guide';
import { loose, setUp } from '../../../src/content/guide/figures';
import { Lab } from '../../../src/content/lab';
import { plain } from '../../../src/content/rich';
import type { Props } from '../../../src/engine';
import { OPAMP } from '../../../src/engine/parts/models';

/** The circuit of a page's moving picture, with its knobs where they stand at first. */
const picture = (id: string): Lab => setUp(findEntry(id)!.figure as Demo);

const lab = (parts: Record<string, [string, Props?]>, ...nets: string[]): Lab =>
  new Lab(loose(parts, ...nets)());

/** One part between the two ends of something that pushes. */
const across = (part: [string, Props?], from: [string, Props?], plus = 'a', minus = 'b'): Lab =>
  lab({ V: from, X: part }, `V.+ X.${plus}`, `X.${minus} V.-`);

/** A supply that can give all that is asked for. */
const push = (volts: number): [string, Props] => ['supply', { volts, limit: 100 }];
/** A resistor that takes any heat. */
const load = (ohms: number): [string, Props] => ['resistor', { ohms, watts: 1000 }];

const near = (value: number, wanted: number, off = 0.03): void => {
  expect(value).toBeGreaterThan(wanted * (1 - off));
  expect(value).toBeLessThan(wanted * (1 + off));
};

/** The sentence is still there: whoever changes it has to look at the number below, too. */
const says = (id: string, words: string): void => {
  const e = findEntry(id)!;
  const text = [e.body, e.hood, e.analogy].map((t) => plain(t).replace(/\s+/g, ' ')).join(' ');
  expect(text, `${id} says "${words}"`).toContain(words);
};

describe('what the Field Guide says is true on the bench', () => {
  const claims: Record<string, () => void> = {
    'a divider with something connected': () => {
      says('divider', 'the voltage drops from 4.5 V to 3 V');
      const l = picture('divider').run(0.1);
      near(l.volts('low.a'), 4.5, 0.001);
      l.set('S', { on: true }).run(0.1);
      near(l.volts('low.a'), 3, 0.001);
    },
    'heat, for every watt': () => {
      says('heat', 'A quarter-watt resistor gets 340 °C hotter for every watt, a one-watt one only 85 °C');
      for (const [watts, each] of [
        [0.25, 340],
        [1, 85],
      ] as const) {
        // A tenth of a watt.
        const l = across(['resistor', { ohms: 1000, watts }], push(10)).run(120);
        near(l.read('X').celsius! - 25, each * 0.1);
      }
    },
    'short circuits': () => {
      says(
        'short-circuit',
        'The 9 V battery here gives more than 5 A, the pack of four AA cells almost 10 A',
      );
      const amps = (kind: string): number =>
        -picture('short-circuit').set('V', { kind }).set('S', { on: true }).run(0.05).amps('V.+');
      near(amps('9v'), 5.23);
      near(amps('aa4'), 9.7);
    },
    'filling a capacitor': () => {
      says(
        'rc',
        'after one of them it is at 63 % - after two at 86 % - after three at 95 % - after five at 99 %',
      );
      const l = lab(
        { V: push(10), R: ['resistor', { ohms: 10_000 }], C: ['electrolytic', { farads: 1e-4, volts: 25 }] },
        'V.+ R.a',
        'R.b C.+',
        'C.- V.-',
      );
      const full: number[] = [];
      for (let s = 1; s <= 5; s++) full.push(l.run(0.999).run(0.001).volts('C.+', 'C.-') / 10);
      [0.632, 0.865, 0.95, 0.982, 0.993].forEach((x, k) => expect(full[k]).toBeCloseTo(x, 2));
    },
    'a transistor half open': () => {
      says('switching', 'With 10 kΩ at its base the same transistor is only half open');
      says('switching', 'It keeps 4.2 V, at 78 mA. That is 0.33 W, seventy times as much');
      const heat = (ohms: number): [volts: number, amps: number] => {
        const l = picture('switching').set('B', { ohms }).run(3).run(0.02);
        return [l.volts('Q.C', 'Q.E'), l.amps('Q.C')];
      };
      const [open, shut] = [heat(390), heat(10_000)];
      near(open[1], 0.15);
      near(shut[0], 4.2);
      near(shut[1], 0.078);
      near((shut[0] * shut[1]) / (open[0] * open[1]), 70, 0.05);
    },
    'the gain of a real op-amp': () => {
      says('feedback', 'The real op-amp gets to 10.9988');
      expect(OPAMP.gain / (1 + OPAMP.gain / 11)).toBeCloseTo(10.9988, 4);
      const l = picture('feedback').run(0.1).run(0.02);
      const height = (at: string): number => l.swing(at)[1] - l.swing(at)[0];
      near(height('chip.out1') / height('chip.in1+'), 11, 0.002);
    },
    'a solar panel': () => {
      says('solar', 'In full sun it has 6.9 V with nothing connected, and gives 180 mA into a short circuit');
      says('solar', 'at about 6 V and 170 mA');
      const sun: [string, Props] = ['solar', { lux: 100_000 }];
      near(across(load(1e7), sun).run(0.2).volts('V.+', 'V.-'), 6.9);
      near(across(load(0.01), sun).run(0.2).amps('X.a'), 0.18);
      const power = (ohms: number): [number, number] => {
        const l = across(load(ohms), sun).run(0.2);
        return [l.volts('V.+', 'V.-'), l.amps('X.a')];
      };
      const [v, i] = power(35);
      near(v, 6);
      near(i, 0.17);
      for (const other of [25, 30, 40, 50]) expect(power(other)[0] * power(other)[1]).toBeLessThan(v * i);
    },
    'what an instrument takes': () => {
      says('meter', 'On volts it is a 10 MΩ resistor');
      says('scope', 'Each channel is a resistor of 1 MΩ to 0 V');
      const m = lab({ V: push(10), M: ['meter', { dial: 'vdc' }] }, 'V.+ M.v', 'V.- M.com').run(0.1);
      near(m.amps('M.v'), 1e-6);
      const s = lab({ V: push(10), S: ['scope'] }, 'V.+ S.1', 'V.- S.gnd').run(0.1);
      near(s.amps('S.1'), 1e-5);
    },
    'the inside of a generator': () => {
      says('generator', 'With another 50 Ω connected, half of the voltage is left');
      const l = across(load(50), ['generator', { vpp: 0, offset: 8 }]).run(0.1);
      near(l.volts('X.a', 'X.b'), 4);
    },
    'the kick of a coil': () => {
      says('inductor', 'That kick can be a hundred volts, out of a 9 V battery');
      const l = lab(
        {
          V: ['battery', { kind: '9v' }],
          S: ['switch', { on: true }],
          R: load(470),
          L: ['inductor', { henries: 0.1 }],
        },
        'V.+ S.a',
        'S.b R.a',
        'R.b L.a',
        'L.b V.-',
      ).run(0.1);
      l.set('S', { on: false }).run(0.01);
      const [low] = l.swing('L.a');
      expect(low - l.volts('V.-')).toBeLessThan(-100);
    },
    'the toll of a diode': () => {
      says('diode', 'about 0.7 V');
      says('diode', 'its toll is only 0.2 to 0.4 V');
      const toll = (model: string, amps: number): number => {
        const l = lab(
          { V: push(20), R: load(20 / amps), D: ['diode', { model }] },
          'V.+ R.a',
          'R.b D.a',
          'D.k V.-',
        ).run(0.02);
        return l.volts('D.a', 'D.k');
      };
      near(toll('1N4148', 0.01), 0.7, 0.05);
      near(toll('1N4001', 0.01), 0.7, 0.05);
      expect(toll('1N5819', 0.01)).toBeGreaterThan(0.2);
      expect(toll('1N5819', 1)).toBeLessThan(0.45);
    },
    'how much a Zener diode takes': () => {
      says('zener', 'a 5.1 V one can take almost 100 mA for good, and a 12 V one only 40');
      for (const [volts, amps] of [
        [5.1, 0.095],
        [12, 0.04],
      ] as const) {
        const l = lab(
          { V: push(30), R: load((30 - volts) / amps), Z: ['zener', { volts }] },
          'V.+ R.a',
          'R.b Z.k',
          'Z.a V.-',
        ).run(300);
        expect(l.broken).toEqual([]);
        near(l.amps('Z.k'), amps, 0.06);
      }
    },
    'what is left behind a bridge': () => {
      says('bridge', 'it costs you about 1.4 V');
      says('bridge', 'With 10 mA, 50 Hz and 100 µF, that is 1 V');
      const dc = lab(
        { V: push(10), B: ['bridge'], R: load(1000) },
        'V.+ B.~1',
        'V.- B.~2',
        'B.+ R.a',
        'B.- R.b',
      );
      near(10 - dc.run(0.1).volts('R.a', 'R.b'), 1.4, 0.05);
      const l = lab(
        {
          G: ['generator', { wave: 'sine', hz: 50, vpp: 20 }],
          B: ['bridge'],
          C: ['electrolytic', { farads: 1e-4, volts: 25 }],
          R: load(780),
        },
        'G.+ B.~1',
        'G.- B.~2',
        'B.+ C.+ R.a',
        'B.- C.- R.b',
      ).run(1);
      const volts = l.record(0.04, 1e-4, (q) => q.volts('C.+', 'C.-'));
      const ripple = Math.max(...volts) - Math.min(...volts);
      const sum = l.run(0.04).amps('R.a') / (2 * 50 * 1e-4);
      // (The sum forgets that it is already filling up again while the last bit runs out.)
      expect(ripple).toBeLessThan(sum);
      expect(ripple).toBeGreaterThan(sum * 0.6);
    },
    'the gain of an NPN': () => {
      says('npn', 'Here it is 150 for each NPN');
      says('npn', 'Below 0.6 V nothing happens at the base at all');
      const base = (volts: number): Lab =>
        lab(
          { V: push(9), B: push(volts), R: load(100_000), C: load(100), Q: ['npn', { model: '2N3904' }] },
          'V.+ C.a',
          'C.b Q.C',
          'B.+ R.a',
          'R.b Q.B',
          'Q.E V.- B.-',
        ).run(0.1);
      const l = base(5);
      near(l.amps('Q.C') / l.amps('Q.B'), 150, 0.1);
      expect(base(0.5).amps('Q.C')).toBeLessThan(1e-4);
    },
    'a MOSFET that is wide open': () => {
      says('nmos', '2 A through the 0.022 Ω of an IRLZ44N make less than a tenth of a watt');
      const l = lab(
        { V: push(10), G: push(5), R: load(5), Q: ['nmos', { model: 'IRLZ44N' }] },
        'V.+ R.a',
        'R.b Q.D',
        'G.+ Q.G',
        'Q.S V.- G.-',
      ).run(0.1);
      near(l.amps('Q.D'), 2);
      const heat = l.volts('Q.D', 'Q.S') * l.amps('Q.D');
      expect(heat).toBeLessThan(0.1);
      expect(heat).toBeGreaterThan(0.05);
    },
    'the headroom of a regulator': () => {
      says('regulator', 'A 7805 wants 7 V or more');
      says('regulator', 'only 56 % of the energy arrives');
      const from = (volts: number, ohms = 5): Lab =>
        lab(
          { V: push(volts), U: ['regulator', { model: '7805' }], R: load(ohms) },
          'V.+ U.in',
          'V.- U.gnd R.b',
          'U.out R.a',
        ).run(0.2);
      near(from(7).volts('U.out', 'V.-'), 5, 0.02);
      expect(from(6).volts('U.out', 'V.-')).toBeLessThan(4.7);
      const l = from(9, 10);
      const [given, taken] = [l.volts('R.a', 'R.b') * l.amps('R.a'), l.volts('V.+', 'V.-') * -l.amps('V.+')];
      near(given / taken, 0.56, 0.05);
    },
    'a regulator that saves itself': () => {
      says('regulator', 'At 155 °C it switches itself off, cools down, and tries again');
      const l = lab(
        { V: push(12), U: ['regulator', { model: '7805' }], R: load(10) },
        'V.+ U.in',
        'V.- U.gnd R.b',
        'U.out R.a',
      );
      const heat = l.record(120, 0.5, (q) => q.read('U').celsius!);
      expect(Math.max(...heat)).toBeGreaterThan(150);
      expect(Math.max(...heat)).toBeLessThan(165);
      expect(l.broken).toEqual([]);
    },
    'how high an op-amp gets': () => {
      says('opamp', 'The output gets down to 0 V, but up only to 1.5 V below the +');
      const l = lab(
        { V: push(9), S: push(3), U: ['opamp'], R: load(10_000) },
        'V.+ U.v+',
        'V.- U.v- S.- R.b U.in1-',
        'S.+ U.in1+',
        'U.out1 R.a',
      ).run(0.01);
      near(l.volts('U.out1', 'V.-'), 7.5);
    },
    'how fast an op-amp is': () => {
      says('opamp', "The output can't move faster than 0.3 V in a millionth of a second");
      says('opamp', 'At a gain of 100 it keeps up until about 7 kHz');
      const amp = (gain: number, hz: number, vpp: number): number => {
        const l = lab(
          {
            V: push(30),
            S: ['generator', { wave: 'sine', hz, vpp, offset: 0.1 }],
            U: ['opamp'],
            F: load((gain - 1) * 1000),
            G: load(1000),
          },
          'V.+ U.v+',
          'V.- U.v- S.- G.b',
          'S.+ U.in1+',
          'U.in1- F.a G.a',
          'F.b U.out1',
        );
        const [low, high] = l
          .run(20 / hz)
          .run(4 / hz)
          .swing('U.out1');
        return (high - low) / vpp;
      };
      near(amp(100, 100, 0.02), 100);
      // At its limit a signal has 1 ÷ √2 of its height.
      near(amp(100, 7000, 0.02), 71, 0.1);
      // A square wave that turns back after 25 millionths of a second is too fast for it.
      const [low, high] = lab(
        { V: push(30), S: ['generator', { wave: 'square', hz: 20_000, vpp: 10, offset: 8 }], U: ['opamp'] },
        'V.+ U.v+',
        'V.- U.v- S.-',
        'S.+ U.in1+',
        'U.in1- U.out1',
      )
        .run(2e-3)
        .run(1e-4)
        .swing('U.out1');
      near(high - low, 0.3 * 25, 0.1);
    },
    'the pace of a 555': () => {
      says('timer', '> T = 0.69 × (R1 + 2 × R2) × C'.slice(2));
      const l = picture('timer').run(3);
      const high = l.record(12, 0.005, (q) => q.volts('U.out') > 4.5);
      const ups = high.flatMap((on, k) => (on && k && !high[k - 1] ? [k] : []));
      const each = ((ups.at(-1)! - ups[0]!) / (ups.length - 1)) * 0.005;
      near(each, 0.69 * (10_000 + 2 * 100_000) * 1e-5);
    },
    'the way of an LED with volts': () => {
      says('led', 'A red one lets next to nothing through at 1.5 V, just the right amount at 1.9 V');
      says('led', 'On a bare 9 V battery it is dead in a few hundredths of a second');
      says('led', '30 mA are the limit');
      const amps = (volts: number): number =>
        across(['led', { color: 'red' }], push(volts), 'a', 'k')
          .run(0.001)
          .amps('X.a');
      expect(amps(1.5)).toBeLessThan(1e-3);
      expect(amps(1.9)).toBeGreaterThan(0.01);
      expect(amps(1.9)).toBeLessThan(0.02);
      expect(amps(2.5)).toBeGreaterThan(0.06);
      const bare = across(['led', { color: 'red' }], ['battery', { kind: '9v' }], 'a', 'k');
      bare.until((q) => q.broken.length > 0, 1, 0.002);
      expect(bare.broken[0]!.time).toBeGreaterThan(0.01);
      expect(bare.broken[0]!.time).toBeLessThan(0.08);
    },
    'the three lights in one': () => {
      says('rgb', 'Red is content with 1.9 V, green and blue want about 3 V');
      const l = picture('rgb');
      for (const id of ['r', 'g', 'b']) l.set(id, { volts: 7 });
      l.run(0.1);
      near(l.volts('D.r', 'D.com'), 1.9, 0.05);
      near(l.volts('D.g', 'D.com'), 3, 0.07);
      near(l.volts('D.b', 'D.com'), 3, 0.07);
    },
    'a light bulb': () => {
      says('bulb', 'Current heats it to more than 2000 °C');
      says('bulb', 'The 6 V bulb here burns through at about 10 V');
      const l = across(['bulb', { kind: '6v' }], push(6)).run(5);
      expect(l.read('X').kelvin! - 273).toBeGreaterThan(2000);
      expect(across(['bulb', { kind: '6v' }], push(9.7)).run(60).broken).toEqual([]);
      expect(across(['bulb', { kind: '6v' }], push(10.5)).run(60).broken).toHaveLength(1);
    },
    'a motor, free and held': () => {
      says(
        'motor',
        'Running freely on 3 V, this little motor takes 0.15 A. Hold it still, and it takes 2.1 A',
      );
      says('motor', 'it burns out in less than half a minute');
      const free = across(['motor', { load: 0 }], push(3))
        .run(3)
        .run(0.1);
      near(free.amps('X.a'), 0.15);
      const held = across(['motor', { load: 1 }], push(3)).run(1);
      near(held.amps('X.a'), 2.1);
      held.run(28);
      expect(held.broken).toHaveLength(1);
    },
    'a relay, in and out': () => {
      says('relay', 'This 5 V relay pulls in at 3.8 V, and only lets go below 0.7 V');
      const l = across(['relay', { volts: '5v' }], push(3.6), 'c1', 'c2').run(0.3);
      const held = (volts: number): boolean => !!l.set('V', { volts }).run(0.3).read('X').energized;
      expect(held(3.6)).toBe(false);
      expect(held(3.9)).toBe(true);
      expect(held(0.8)).toBe(true);
      expect(held(0.6)).toBe(false);
    },
    'a speaker on a battery': () => {
      says('speaker', 'straight on a 9 V battery it burns out in about a second');
      const l = across(['speaker'], ['battery', { kind: '9v' }]);
      l.until((q) => q.broken.length > 0, 3, 0.02);
      near(l.broken[0]!.time, 1, 0.3);
    },
    'a phototransistor in a bright room': () => {
      says('phototransistor', 'here 2.8 mA in a bright room of 1000 lx');
      const l = lab(
        { V: push(1), Q: ['phototransistor', { lux: 1000 }], R: load(1) },
        'V.+ Q.C',
        'Q.E R.a',
        'R.b V.-',
      ).run(0.1);
      near(l.amps('R.a'), 2.8e-3, 0.08);
    },
    'a thermometer chip': () => {
      says('tmp36', '0.5 V at 0 °C, and 0.01 V more for every degree');
      const at = (celsius: number): number => picture('tmp36').set('T', { celsius }).run(0.1).volts('T.out');
      near(at(0), 0.5, 0.005);
      near(at(25), 0.75, 0.005);
      near(at(100), 1.5, 0.005);
    },
    'a thermistor': () => {
      says(
        'ntc',
        'From 0 to 10 °C it changes by more than 13 kΩ, from 50 to 60 °C by not much more than 1 kΩ',
      );
      const ohms = (celsius: number): number => {
        const l = across(['ntc', { celsius }], push(0.1)).run(0.1);
        return 0.1 / l.amps('X.a');
      };
      near(ohms(25), 10_000, 0.01);
      expect(ohms(0) - ohms(10)).toBeGreaterThan(13_000);
      near(ohms(50) - ohms(60), 1100, 0.15);
    },
    'the patience of a fuse': () => {
      says(
        'fuse',
        'At twice its rating it holds out for about a third of a second, at ten times for a hundredth',
      );
      const blows = (times: number): number => {
        const l = across(['fuse', { amps: 0.5 }], push(0.5));
        // (A supply that gives just so much.)
        l.set('V', { volts: 5, limit: 0.5 * times });
        l.until((q) => q.broken.length > 0, 2, 0.001);
        return l.broken[0]!.time;
      };
      near(blows(2), 0.33, 0.1);
      near(blows(10), 0.01, 0.3);
    },
    'a capacitor for something fast': () => {
      says('capacitor', '100 nF are 1600 Ω at 1 kHz');
      const l = lab(
        {
          G: ['generator', { wave: 'sine', hz: 1000, vpp: 2 }],
          C: ['capacitor', { farads: 1e-7 }],
          R: load(1),
        },
        'G.+ C.a',
        'C.b R.a',
        'R.b G.-',
      ).run(0.01);
      l.run(0.005);
      const [vLow, vHigh] = l.swing('C.a');
      const [iLow, iHigh] = l.swing('R.a');
      near((vHigh - vLow) / (iHigh - iLow), 1600);
    },
  };

  it.each(Object.entries(claims))('%s', (_, check) => check());
});
