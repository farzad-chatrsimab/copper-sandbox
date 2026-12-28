import { describe, expect, it } from 'vitest';
import { Lab } from '../../../src/content/lab';
import { linksOf, plain } from '../../../src/content/rich';
import { findScenario, SCENARIOS } from '../../../src/content/scenarios';
import {
  bodyOf,
  compileNetlist,
  holesOf,
  legNet,
  legsOf,
  PART_DEFS,
  PART_TYPES,
  type Circuit,
} from '../../../src/engine';

const lab = (id: string, change?: (c: Circuit) => void): Lab => {
  const circuit = findScenario(id)!.circuit();
  change?.(circuit);
  return new Lab(circuit);
};

const without = (id: string) => (c: Circuit) => {
  expect(c.parts.some((p) => p.id === id)).toBe(true);
  c.parts = c.parts.filter((p) => p.id !== id);
};

/** The one part of a type, or the n-th. */
const find = (l: Lab, type: string, n = 0): string => l.circuit.parts.filter((p) => p.type === type)[n]!.id;

/** The resistor with so many ohms. */
const ohmic = (l: Lab, ohms: number): string =>
  l.circuit.parts.find((p) => p.type === 'resistor' && p.props.ohms === ohms)!.id;

const mA = (l: Lab, at: string): number => l.amps(at) * 1000;

/** How often a second a light comes on. */
function blinks(l: Lab, id: string, seconds: number, step = 0.01): number {
  const lit = l.record(seconds, step, (q) => q.light(id) > 0.4);
  const starts = lit.flatMap((on, k) => (on && k && !lit[k - 1] ? [k] : []));
  return (starts.length - 1) / ((starts.at(-1)! - starts[0]!) * step);
}

const near = (value: number, wanted: number, off = 0.03): void => {
  expect(value).toBeGreaterThan(wanted * (1 - off));
  expect(value).toBeLessThan(wanted * (1 + off));
};

describe('ready-made circuits', () => {
  it('have names of their own and something to say', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
    expect(new Set(SCENARIOS.map((s) => s.title)).size).toBe(SCENARIOS.length);
    for (const s of SCENARIOS) {
      expect(s.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(s.circuit().name, s.id).toBe(s.title);
      expect(s.try.length, s.id).toBeGreaterThanOrEqual(3);
      expect(s.guide.length, s.id).toBeGreaterThan(0);
      expect(s.blurb.length, s.id).toBeLessThan(90);
      for (const text of [...s.try, s.why]) {
        expect(plain(text), s.id).not.toMatch(/[*`[\]]|undefined/);
        for (const to of linksOf(text))
          if (to.startsWith('scenario:')) expect(findScenario(to.slice(9)), `${s.id}: ${to}`).toBeDefined();
      }
    }
  });

  it('use every part there is', () => {
    const used = new Set(SCENARIOS.flatMap((s) => s.circuit().parts.map((p) => p.type)));
    expect(PART_TYPES.filter((t) => !used.has(t))).toEqual([]);
  });

  it('come out the same every time', () => {
    for (const s of SCENARIOS) expect(s.circuit()).toEqual(s.circuit());
  });

  describe.each(SCENARIOS.map((s) => [s.id, s] as const))('%s', (id, s) => {
    it('is wired up properly', () => {
      const c = s.circuit();
      const nl = compileNetlist(c);
      expect(nl.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      // No leg is loose, unless it may be.
      for (const p of c.parts) {
        for (const l of legsOf(p)) {
          if (l.optional) continue;
          const net = nl.nets[legNet(nl, p.id, l.name)]!;
          const others = nl.parts.flatMap((q) => q.legs.filter((k) => nl.nets[k.net] === net));
          expect(others.length, `${id}: ${p.id}.${l.name}`).toBeGreaterThan(1);
        }
      }
      // Every wire ends in a hole or at a leg.
      const points = new Set(
        c.parts.flatMap((p) => [...legsOf(p), ...holesOf(p)].map((q) => `${q.x},${q.y}`)),
      );
      for (const w of c.wires) for (const end of [w.a, w.b]) expect(points.has(end.join()), id).toBe(true);
      // Nothing stands on top of something else.
      const bodies = c.parts
        .filter((p) => PART_DEFS[p.type]!.category !== 'board' && !['clamp', 'flag'].includes(p.type))
        .map((p) => ({ id: p.id, r: bodyOf(p) }));
      for (const a of bodies)
        for (const b of bodies) {
          if (a.id >= b.id) continue;
          const w = Math.min(a.r.x + a.r.w, b.r.x + b.r.w) - Math.max(a.r.x, b.r.x);
          const h = Math.min(a.r.y + a.r.h, b.r.y + b.r.h) - Math.max(a.r.y, b.r.y);
          expect(Math.min(w, h), `${id}: ${a.id} and ${b.id}`).toBeLessThan(1.3);
        }
    });

    it('runs without trouble until somebody plays with it', () => {
      const l = new Lab(s.circuit());
      for (let k = 0; k < 6; k++) l.run(0.25);
      expect(l.broken).toEqual([]);
      expect(l.warnings.map((w) => w.title)).toEqual([]);
    });
  });
});

describe('what the texts say is true', () => {
  const claims: Record<string, () => void> = {
    'first-light': () => {
      const l = lab('first-light').run(0.1);
      const led = find(l, 'led');
      near(mA(l, `${led}.a`), 15);
      near(l.volts(`${led}.a`, `${led}.k`), 1.9);
      near(l.volts(`${ohmic(l, 470)}.a`, `${ohmic(l, 470)}.b`), 7.1);
      l.set(ohmic(l, 470), { ohms: 1000 }).run(0.1);
      near(mA(l, `${led}.a`), 7.5, 0.05);
    },
    'two-in-a-row': () => {
      const l = lab('two-in-a-row').run(0.1);
      const [one, two] = [find(l, 'led'), find(l, 'led', 1)];
      near(mA(l, `${one}.a`), 16);
      near(mA(l, `${two}.a`), 16);
      near(l.volts(`${two}.a`, `${two}.k`), 1.9);
      near(l.volts(`${ohmic(l, 330)}.a`, `${ohmic(l, 330)}.b`), 5.2);
      l.set(two, { color: 'blue' }).run(0.1);
      expect(mA(l, `${one}.a`)).toBeLessThan(13);
      near(mA(l, `${two}.a`), mA(l, `${one}.a`));
      expect(lab('two-in-a-row', without(two)).run(0.1).light(one)).toBe(0);
    },
    'side-by-side': () => {
      const l = lab('side-by-side').run(0.1);
      near(-mA(l, 'V.+'), 45);
      const leds = [0, 1, 2].map((n) => find(l, 'led', n));
      const volts = leds.map((id) => l.volts(`${id}.a`, `${id}.k`));
      near(volts[0]!, 1.9);
      near(volts[1]!, 2.1);
      near(volts[2]!, 3);
      const less = lab('side-by-side', without(leds[1]!)).run(0.1);
      near(-mA(less, 'V.+'), 30);
      near(less.light(leds[0]!), l.light(leds[0]!));
    },
    stairs: () => {
      const l = lab('stairs').run(1);
      const on = (): boolean => l.run(1).run(0.1).light('lamp') > 0.5;
      expect(on()).toBe(false);
      for (const id of ['up', 'down', 'down', 'up', 'down', 'up']) {
        const before = on();
        l.set(id, { right: !l.part(id).props.right });
        expect(on()).toBe(!before);
      }
    },
    dimmer: () => {
      const l = lab('dimmer');
      const at = (turn: number): number => l.set('knob', { turn }).run(0.1).light('light');
      expect(at(0)).toBe(0);
      expect(at(0.15)).toBe(0);
      expect(l.volts('knob.w')).toBeLessThan(1.5);
      expect(at(0.22)).toBeGreaterThan(0.02);
      near(l.volts('knob.w'), 1.8, 0.05);
      expect(at(1)).toBe(1);
      near(mA(l, 'light.a'), 21);
    },
    divider: () => {
      const l = lab('divider').run(0.1);
      near(l.volts('half.p'), 4.5);
      near(l.set('lower', { ohms: 20_000 }).run(0.1).volts('half.p'), 6);
      near(l.set('lower', { ohms: 1000 }).run(0.1).volts('half.p'), 0.8);
      const reading = (turn: number): number => l.set('knob', { turn }).run(2).read('meter').reading!;
      expect(reading(0)).toBeLessThan(0.01);
      near(reading(1), 9);
    },
    mixing: () => {
      const l = lab('mixing');
      const colours = (): boolean[] => ['r', 'g', 'b'].map((leg) => l.amps(`light.${leg}`) > 0.01);
      l.set('red', { turn: 1 }).set('green', { turn: 1 }).set('blue', { turn: 1 }).run(1);
      expect(colours()).toEqual([true, true, true]);
      l.set('blue', { turn: 0 }).run(1);
      expect(colours()).toEqual([true, true, false]);
      // From left to right: blue, green and red.
      const x = (id: string): number => l.part(id).x;
      expect(x('blue')).toBeLessThan(x('green'));
      expect(x('green')).toBeLessThan(x('red'));
      expect(l.broken).toEqual([]);
    },
    'above-and-below': () => {
      const l = lab('above-and-below').run(0.1);
      const lights = (): boolean[] => ['above', 'below'].map((id) => l.light(id) > 0.05);
      expect(l.volts('wiper.p')).toBeGreaterThan(3);
      expect(lights()).toEqual([true, false]);
      expect(l.set('knob', { turn: 0.5 }).run(0.1).volts('wiper.p')).toBeCloseTo(0, 1);
      expect(lights()).toEqual([false, false]);
      expect(l.set('knob', { turn: 0.05 }).run(0.1).volts('wiper.p')).toBeLessThan(-3);
      expect(lights()).toEqual([false, true]);
    },
    'no-resistor': () => {
      const l = lab('no-resistor').run(0.5);
      near(mA(l, 'safe.a'), 15);
      l.set('switch', { on: true }).run(0.005).run(0.005);
      expect(l.amps('bare.a')).toBeGreaterThan(1);
      near(l.amps('bare.a') / 0.02, 60, 0.1);
      l.run(0.2);
      expect(l.broken).toMatchObject([{ part: 'bare', damage: 'burnt' }]);
      expect(l.run(1).light('safe')).toBeGreaterThan(0.9);
    },
    'fuse-first': () => {
      const l = lab('fuse-first').run(1).run(0.1);
      near(l.amps('fuse.a'), 0.15);
      const from = l.time;
      l.set('short', { on: true }).run(0.5);
      expect(l.broken.map((b) => b.part)).toEqual(['fuse']);
      near(l.broken[0]!.time - from, 0.01, 0.5);
      l.set('short', { on: false }).set('fuse', { blown: false }).run(1).run(0.1);
      expect(l.light('lamp')).toBeGreaterThan(0.9);
    },
    'wrong-way-round': () => {
      const l = lab('wrong-way-round').run(0.1);
      near(l.volts('right.+', 'right.-'), 9);
      const from = l.time;
      l.set('switch', { on: true }).run(10);
      expect(l.broken).toMatchObject([{ part: 'wrong', damage: 'popped' }]);
      const took = l.broken[0]!.time - from;
      expect(took).toBeGreaterThan(1);
      expect(took).toBeLessThan(5);
    },
    'coil-kick': () => {
      const press = (l: Lab): Lab => l.press('button').run(0.2).press('button', false).run(0.2);
      const l = lab('coil-kick').run(0.1).press('button').run(0.2);
      expect(l.read('relay').energized).toBe(1);
      l.press('button', false).run(0.2);
      near(l.swing('transistor.C')[1], 60);
      let times = 1;
      while (!l.broken.length && times < 50) {
        press(l);
        times++;
      }
      expect(l.broken).toMatchObject([{ part: 'transistor' }]);
      expect(times).toBe(9);
      const safe = lab('coil-kick').set('switch', { on: true });
      for (let k = 0; k < 30; k++) press(safe);
      expect(safe.broken).toEqual([]);
      expect(safe.swing('transistor.C')[1]).toBeLessThan(10);
    },
    'takes-its-time': () => {
      const l = lab('takes-its-time').run(0.5);
      const full = (seconds: number): number =>
        l
          .run(seconds - 0.01)
          .run(0.01)
          .volts('capacitor.+') / 9;
      l.set('switch', { right: true });
      near(full(1), 0.63);
      l.run(1);
      near(full(1), 0.95);
      l.run(5).set('switch', { right: false });
      near(full(1), 0.37);
      const slow = lab('takes-its-time').set('resistor', { ohms: 22_000 }).set('switch', { right: true });
      near(slow.run(2.19).run(0.01).volts('capacitor.+') / 9, 0.63);
    },
    lingers: () => {
      const l = lab('lingers').press('button').run(0.3);
      near(mA(l, 'light.a'), 15, 0.05);
      l.press('button', false).run(1);
      near(mA(l, 'light.a'), 15, 0.05);
      const base = mA(l, 'transistor.B');
      expect(base).toBeLessThan(0.5);
      l.run(1);
      expect(l.run(0.5).light('light')).toBeGreaterThan(0.9);
      expect(l.run(2).run(0.1).light('light')).toBeLessThan(0.8);
      expect(l.run(9).run(0.1).light('light')).toBeLessThan(0.2);
      const long = lab('lingers').set('capacitor', { farads: 1e-3 }).press('button').run(1);
      long.press('button', false).run(24.9);
      expect(long.run(0.1).light('light')).toBeGreaterThan(0.9);
      expect(long.run(20).run(0.1).light('light')).toBeLessThan(0.8);
    },
    blinks: () => {
      near(blinks(lab('blinks'), 'light', 8), 1.4);
      expect(blinks(lab('blinks').set('pace', { ohms: 10_000 }), 'light', 3)).toBeGreaterThan(4);
      near(1 / blinks(lab('blinks').set('pace', { ohms: 220_000 }), 'light', 16, 0.02), 3, 0.06);
      const l = lab('blinks').run(3);
      const [low, high] = l.run(2).swing('capacitor.+');
      near(low, 3, 0.05);
      near(high, 6, 0.05);
    },
    'taking-turns': () => {
      const l = lab('taking-turns').run(1);
      const both = l.record(6, 0.02, (q) => [q.light('red') > 0.5, q.light('green') > 0.5] as const);
      const share = (red: boolean, green: boolean): number =>
        both.filter(([r, g]) => r === red && g === green).length / both.length;
      expect(share(true, false)).toBeGreaterThan(0.35);
      expect(share(false, true)).toBeGreaterThan(0.35);
      const uneven = lab('taking-turns').set('c1', { farads: 1e-4 }).run(2);
      const lit = uneven.record(8, 0.02, (q) => [q.light('red') > 0.5, q.light('green') > 0.5] as const);
      const [r, g] = [0, 1].map((k) => lit.filter((x) => x[k]).length) as [number, number];
      expect(Math.max(r, g) / Math.min(r, g)).toBeGreaterThan(2);
      const quick = lab('taking-turns').set('c1', { farads: 1e-6 }).set('c2', { farads: 1e-6 }).run(1);
      expect(blinks(quick, 'red', 0.5, 0.002)).toBeGreaterThan(15);
    },
    ringing: () => {
      const hz = (farads: number): number => {
        const l = lab('ringing').set('capacitor', { farads }).press('button').run(0.1);
        l.press('button', false);
        const v = l.record(0.006, 2e-5, (q) => q.volts('coil.a', 'coil.b'));
        const ups = v.flatMap((x, k) => (k && x >= 0 && v[k - 1]! < 0 ? [k] : []));
        return (ups.length - 1) / ((ups.at(-1)! - ups[0]!) * 2e-5);
      };
      near(hz(1e-6), 1600);
      near(hz(4e-6), 800);
      const l = lab('ringing').press('button').run(0.1).press('button', false);
      expect(l.run(0.001).swing('coil.a')[1]).toBeGreaterThan(7);
      expect(l.run(0.03).run(0.001).swing('coil.a')[1]).toBeLessThan(1);
    },
    organ: () => {
      const l = lab('organ');
      const hz = (...keys: string[]): number => {
        for (const k of keys) l.press(k);
        l.run(0.15);
        const f = l.read('speaker').hz!;
        for (const k of keys) l.press(k, false);
        l.run(0.05);
        return f;
      };
      const [low, middle, high] = [hz('low'), hz('middle'), hz('high')];
      expect(low).toBeGreaterThan(400);
      expect(middle / low).toBeGreaterThan(1.2);
      expect(high / middle).toBeGreaterThan(1.15);
      near(hz('low', 'high'), high);
      l.set(ohmic(l, 10_000), { ohms: 20_000 });
      expect(hz('low')).toBeLessThan(low * 0.8);
      expect(hz('high')).toBeLessThan(high * 0.8);
      expect(l.run(0.3).read('speaker').loud).toBe(0);
    },
    'light-tune': () => {
      const l = lab('light-tune');
      const hz = (lux: number): number => l.set('sensor', { lux }).run(0.12).read('speaker').hz!;
      const tune = [1, 10, 100, 1000, 10_000].map(hz);
      expect(tune).toEqual([...tune].sort((a, b) => a - b));
      expect(tune[0]).toBeLessThan(80);
      expect(tune[4]).toBeGreaterThan(4000);
      expect(l.broken).toEqual([]);
    },
    'night-light': () => {
      const l = lab('night-light');
      const at = (lux: number): number => l.set('sensor', { lux }).run(0.1).light('light');
      expect(at(300)).toBe(0);
      expect(at(50)).toBeLessThan(0.05);
      expect(at(35)).toBeGreaterThan(0.1);
      expect(at(5)).toBeGreaterThan(0.8);
      near(l.volts('transistor.B'), 0.7, 0.1);
      l.set(ohmic(l, 47_000), { ohms: 100_000 });
      expect(at(35)).toBeLessThan(0.05);
      expect(at(5)).toBeGreaterThan(0.4);
    },
    thermometer: () => {
      const l = lab('thermometer');
      const at = (celsius: number): number => l.set('sensor', { celsius }).run(30).read('meter').reading!;
      expect(at(21)).toBeCloseTo(0.71, 2);
      expect(at(37)).toBeCloseTo(0.87, 2);
      expect(at(0)).toBeCloseTo(0.5, 2);
    },
    'light-meter': () => {
      const l = lab('light-meter');
      const at = (lux: number): number => l.set('sensor', { lux }).run(1).read('meter').reading!;
      near(at(500), 0.49);
      near(at(1000) / at(500), 2);
      expect(at(20_000)).toBeGreaterThan(8);
      expect(at(100_000)).toBeLessThan(9);
      expect(l.broken).toEqual([]);
    },
    'heat-alarm': () => {
      const l = lab('heat-alarm');
      const buzzes = (celsius: number): boolean =>
        l.set('sensor', { celsius }).run(0.2).amps('buzzer.+') > 0.005;
      expect(buzzes(21)).toBe(false);
      expect(buzzes(34)).toBe(false);
      expect(buzzes(36)).toBe(true);
      l.set('limit', { turn: 0.7 });
      expect(buzzes(36)).toBe(false);
      expect(buzzes(60)).toBe(true);
      expect(l.broken).toEqual([]);
    },
    'box-alarm': () => {
      const l = lab('box-alarm');
      const buzzes = (q = l): boolean => q.run(0.1).amps('buzzer.+') > 0.005;
      expect(buzzes()).toBe(false);
      expect(buzzes(l.set('lid', { magnet: false }))).toBe(true);
      expect(buzzes(l.set('lid', { magnet: true }))).toBe(false);
      expect(buzzes(l.set('tilt', { tilted: true }))).toBe(true);
      // Every wire on the way through the two switches, cut.
      const nl = compileNetlist(findScenario('box-alarm')!.circuit());
      const loop = [legNet(nl, 'lid', 'b'), legNet(nl, 'tilt', 'b')];
      const c = findScenario('box-alarm')!.circuit();
      const at = (id: string, leg: string) =>
        legsOf(c.parts.find((p) => p.id === id)!).find((q) => q.name === leg)!;
      const columns = [at('lid', 'b').x, at('tilt', 'b').x];
      const cut = c.wires.filter((w) => [w.a, w.b].some(([x, y]) => columns.includes(x) && y > 1));
      expect(loop.length && cut.length).toBeGreaterThanOrEqual(2);
      for (const w of cut)
        expect(buzzes(lab('box-alarm', (q) => (q.wires = q.wires.filter((v) => v.id !== w.id))))).toBe(true);
    },
    'waves-to-steady': () => {
      const l = lab('waves-to-steady').run(0.1).run(0.02);
      const [low, high] = l.swing('bridge.+');
      expect(low).toBeGreaterThanOrEqual(-0.01);
      expect(low).toBeLessThan(0.1);
      expect(high).toBeGreaterThan(8);
      const ripple = (farads: number): number => {
        l.set('switch', { on: true }).set('capacitor', { farads }).run(1).run(0.04);
        const [a, z] = l.swing('bridge.+');
        return z - a;
      };
      const [small, right, big] = [ripple(1e-5), ripple(1e-4), ripple(1e-3)];
      expect(small).toBeGreaterThan(1.5);
      expect(right).toBeLessThan(0.6);
      expect(big).toBeLessThan(0.1);
      expect(l.broken).toEqual([]);
    },
    'five-volts': () => {
      const l = lab('five-volts');
      const out = (volts: number): number => l.set('V', { volts }).run(0.5).volts('out.p');
      for (const volts of [7, 9, 12, 20, 30]) near(out(volts), 5, 0.01);
      near(out(6.3), 5, 0.01);
      expect(out(6)).toBeLessThan(4.95);
      expect(l.broken).toEqual([]);
    },
    zener: () => {
      const l = lab('zener').run(0.5);
      near(l.volts('voltage.p'), 5.2);
      const before = mA(l, 'zener.k');
      l.set('small', { on: true }).run(0.5);
      near(before - mA(l, 'zener.k'), 5, 0.05);
      near(l.volts('voltage.p'), 5.2);
      l.set('big', { on: true }).run(0.5);
      near(l.volts('voltage.p'), 2.6);
      expect(mA(l, 'zener.k')).toBeLessThan(0.01);
    },
    'sun-motor': () => {
      const l = lab('sun-motor');
      const rpm = (lux: number): number => l.set('panel', { lux }).run(8).read('motor').rpm!;
      const sun = rpm(80_000);
      near(sun, 9000, 0.05);
      near(rpm(40_000) / sun, 0.5, 0.05);
      near(lab('sun-motor', without('motor')).run(1).volts('voltage.p'), 6.9, 0.03);
    },
    'light-touch': () => {
      const l = lab('light-touch').run(0.5);
      expect(l.read('motor').rpm).toBeLessThan(1);
      l.press('button').run(0.002);
      near(l.amps('motor.a'), 1.6, 0.1);
      l.run(2).run(0.1);
      expect(l.amps('motor.a')).toBeLessThan(0.3);
      near(mA(l, 'button.a1'), 0.3, 0.05);
      expect(Math.abs(l.amps('transistor.G'))).toBeLessThan(1e-6);
      l.press('button', false).run(1);
      expect(l.read('motor').rpm).toBeGreaterThan(1000);
      expect(l.run(6).read('motor').rpm).toBeLessThan(100);
      expect(l.broken).toEqual([]);
    },
    relay: () => {
      const l = lab('relay').run(0.2);
      expect([l.light('resting') > 0.5, l.light('pulled') > 0.5]).toEqual([true, false]);
      l.press('button').run(0.1).run(0.1);
      expect([l.light('resting') > 0.5, l.light('pulled') > 0.5]).toEqual([false, true]);
      near(mA(l, 'relay.c1'), 40);
      for (let k = 0; k < 20; k++) l.press('button', false).run(0.1).press('button').run(0.1);
      expect(l.broken).toEqual([]);
    },
    'both-ways': () => {
      const l = lab('both-ways').run(1);
      const rpm = (left: boolean, right: boolean): number =>
        l.set('left', { right: left }).set('right', { right }).run(1).read('motor').rpm!;
      const [one, other] = [rpm(false, true), rpm(true, false)];
      expect(Math.abs(one)).toBeGreaterThan(8000);
      near(-one / other, 1);
      expect(Math.abs(rpm(false, false))).toBeLessThan(10);
      rpm(true, false);
      expect(Math.abs(rpm(true, true))).toBeLessThan(10);
      expect(l.broken).toEqual([]);
    },
    'opposite-twins': () => {
      const l = lab('opposite-twins').run(0.1);
      const lights = (): boolean[] => ['red', 'green'].map((id) => l.light(id) > 0.5);
      expect(lights()).toEqual([false, true]);
      // Out of the PNP's base, into the NPN's.
      expect(mA(l, 'pnp.B')).toBeLessThan(-0.5);
      l.set('switch', { right: true }).run(0.1);
      expect(lights()).toEqual([true, false]);
      expect(mA(l, 'npn.B')).toBeGreaterThan(0.5);
    },
    'times-eleven': () => {
      const gain = (l: Lab): number => {
        const [a, z] = l.run(0.02).run(0.02).swing('chip.out1');
        const [c, d] = l.swing('chip.in1+');
        return (z - a) / (d - c);
      };
      const l = lab('times-eleven');
      near(gain(l), 11, 0.01);
      l.set('ground', { ohms: 10_000 });
      near(gain(l), 2, 0.01);
      l.set('ground', { ohms: 1000 }).set('feedback', { ohms: 22_000 }).run(0.02).run(0.02);
      near(l.swing('chip.out1')[1], 7.5, 0.01);
      expect((1 + 22) * 0.45).toBeGreaterThan(7.5);
    },
    'one-transistor': () => {
      const l = lab('one-transistor').run(1).run(0.02);
      const [a, z] = l.swing('transistor.C');
      const [c, d] = l.swing('in.-');
      near((z - a) / (d - c), 4.5);
      near(l.volts('transistor.B'), 1.5);
      // Upside down: when one is at its highest, the other one is at its lowest.
      const both = l.record(0.01, 0.0005, (q) => [q.volts('in.-'), q.volts('transistor.C')] as const);
      const top = both.reduce((m, x) => (x[0] > m[0] ? x : m));
      expect(top[1]).toBeLessThan(Math.min(...both.map((x) => x[1])) + 0.1);
      l.set('signal', { vpp: 3 }).run(1);
      const flat = l.record(0.02, 0.0005, (q) => q.volts('transistor.C'));
      const max = Math.max(...flat);
      expect(flat.filter((v) => v > max - 0.05).length).toBeGreaterThan(4);
      expect(l.broken).toEqual([]);
    },
    not: () => {
      const l = lab('not').run(0.1);
      expect(l.light('OUT')).toBeGreaterThan(0.4);
      near(l.volts('transistor.C'), 6.7);
      l.set('A', { right: true }).run(0.1);
      expect(l.light('OUT')).toBe(0);
      expect(l.volts('transistor.C')).toBeLessThan(0.2);
    },
    nand: () => expect(table('nand')).toEqual([true, true, true, false]),
    nor: () => expect(table('nor')).toEqual([true, false, false, false]),
    'cmos-nand': () => {
      expect(table('cmos-nand')).toEqual([true, true, true, false]);
      const l = lab('cmos-nand', without('OUT'));
      for (const [a, b] of WAYS)
        expect(Math.abs(set(l, a, b).run(0.1).run(0.1).amps('V.+'))).toBeLessThan(1e-6);
    },
    latch: () => {
      const l = lab('latch').run(0.1);
      const lights = (): boolean[] => ['red', 'green'].map((id) => l.run(0.1).light(id) > 0.4);
      expect(lights()).toEqual([false, true]);
      expect(l.light('red')).toBeGreaterThan(0.02);
      l.press('one').run(0.1).press('one', false);
      expect(lights()).toEqual([true, false]);
      l.run(2);
      expect(lights()).toEqual([true, false]);
      l.press('other').run(0.1).press('other', false);
      expect(lights()).toEqual([false, true]);
    },
    digits: () => {
      const l = lab('digits');
      const lit = (): string => {
        l.run(0.1);
        return [...'abcdefg'].filter((s) => l.amps(`display.${s}`) > 1e-3).join('');
      };
      expect(lit()).toBe('bc');
      const shapes = { seven: 'abc', three: 'abcdg', nine: 'abcdfg', eight: 'abcdefg' };
      for (const [id, shape] of Object.entries(shapes)) {
        l.set(id, { on: true });
        expect(lit()).toBe(shape);
        expect(l.part(id).label).toBe({ seven: '7', three: '3', nine: '9', eight: '8' }[id]);
      }
    },
  };

  const WAYS = [
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ] as const;
  const set = (l: Lab, a: boolean, b: boolean): Lab => l.set('A', { right: a }).set('B', { right: b });
  /** Whether the light is on, for all ways to set A and B. */
  function table(id: string): boolean[] {
    const l = lab(id);
    return WAYS.map(([a, b]) => set(l, a, b).run(0.1).run(0.1).light('OUT') > 0.4);
  }

  it.each(SCENARIOS.map((s) => s.id))('%s', (id) => {
    expect(claims[id], `nobody checks what “${id}” says`).toBeDefined();
    claims[id]!();
  });

  it('every picture has its moment', () => {
    for (const s of SCENARIOS) {
      const l = new Lab(s.circuit());
      if (s.moment) s.moment(l);
      else l.run(0.5);
      expect(l.time, s.id).toBeGreaterThan(0);
      expect(l.broken, s.id).toEqual([]);
    }
  });
});
