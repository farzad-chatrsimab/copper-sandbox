import { describe, expect, it } from 'vitest';
import {
  CircuitBuilder,
  compileNetlist,
  PART_DEFS,
  Simulator,
  type Circuit,
  type PartInstance,
  type Props,
} from '../../../src/engine';
import { BJTS, MOTOR, OPAMP, RELAYS } from '../../../src/engine/parts/models';
import { liveFrame, type LiveFrame } from '../../../src/ui/bench/live';
import { closeUpOf, drawInside, drawSign, insideOf, Motion, SIGNS, type Sign } from '../../../src/ui/inside';
import { many } from '../../../src/ui/inside/stores';
import { paper, randomCircuits, TYPES } from './circuits';

/** Parts with nothing to see in them: instruments you only read, and things that are just a sign. */
const NOTHING = ['supply', 'generator', 'scope', 'ground', 'flag', 'clamp'];
const SHOWN = [...TYPES, 'breadboard'].filter((t) => !NOTHING.includes(t));

/** Wire colours (palette slots). */
const WIRE = { red: 11, black: 1 };

interface Look {
  /** Seconds to run before looking (null: the power is off). */
  t?: number | null;
  /** Frames to look for, and how far apart. */
  frames?: number;
  dt?: number;
  /** What happens just before looking. */
  then?: (sim: Simulator) => void;
}

/** Look inside a part of a circuit: what is drawn and what is said. */
function look(circuit: Circuit, id = 'X', { t = 0.5, frames = 1, dt = 1 / 60, then }: Look = {}) {
  const part = circuit.parts.find((p) => p.id === id)!;
  const nl = compileNetlist(circuit);
  const sim = new Simulator(nl);
  const motion = new Motion();
  const up = closeUpOf(part.type)!;
  const page = paper();
  let live: LiveFrame | null = null;
  if (t !== null) {
    if (t > 0) sim.run(t);
    then?.(sim);
    sim.frame();
  }
  let s = insideOf(part, null, motion, true, nl);
  for (let k = 0; k < frames; k++) {
    if (t !== null) {
      sim.run(dt);
      live = liveFrame(sim.frame(), nl);
    }
    motion.tick(dt);
    s = insideOf(part, live, motion, true, nl);
    drawInside(page.ctx, up, s, motion, 3);
  }
  const say = (x: string | ((q: typeof s) => string)): string => (typeof x === 'function' ? x(s) : x);
  return {
    s,
    sim,
    live,
    page,
    now: up.now(s),
    sum: up.sum?.(s) ?? '',
    title: say(up.title),
    about: say(up.about),
  };
}

/** Anything in the words or in the drawing that shows that something went wrong. */
function flaws(l: ReturnType<typeof look>): string[] {
  const out = l.page.bad.slice(0, 3);
  for (const text of [l.title, l.about, l.now, l.sum])
    if (/undefined|NaN|Infinity|null|\[object|--|−−/.test(text)) out.push(text);
  for (const text of [l.about, l.now]) if (!/[.!?]\)?$/.test(text)) out.push(`not a sentence: ${text}`);
  if (!l.title || /[.!]$/.test(l.title)) out.push(`title: ${l.title}`);
  return out;
}

/** One part between the ends of a battery, with a resistor in front of it. */
function between(type: string, props: Props = {}, ohms = 470, [p, n]: string[] = []): Circuit {
  const b = new CircuitBuilder('t');
  const legs = PART_DEFS[type]!.legs(props).map((l) => l.name);
  const v = b.part('battery', 0, 0, {}, { id: 'V' });
  const r = b.part('resistor', 10, 0, { ohms }, { id: 'R' });
  const x = b.part(type, 30, 0, props, { id: 'X' });
  b.connect(v, '+', r, 'a');
  if (legs.length > 1) {
    b.connect(r, 'b', x, p ?? legs[0]!);
    b.connect(x, n ?? legs[1]!, v, '-');
  }
  return b.circuit;
}

/** Every number with its unit in a sentence, in the order they come: "8.32 mA" → 0.00832. */
function numbers(text: string): number[] {
  const scale: Record<string, number> = { p: 1e-12, n: 1e-9, µ: 1e-6, m: 1e-3, k: 1e3, M: 1e6 };
  return [
    ...text.replaceAll(',', '').matchAll(/([−-]?\d+(?:\.\d+)?) ?([pnµmkM]?)(?=(V|A|Ω|W|J|F|C|H)\b|Ω)/g),
  ].map((m) => Number(m[1]!.replace('−', '-')) * (scale[m[2]!] ?? 1));
}

describe('looking inside a part', () => {
  it('has something to show for every part that has an inside', () => {
    for (const type of SHOWN) expect(closeUpOf(type), type).not.toBeNull();
    for (const type of NOTHING) expect(closeUpOf(type), type).toBeNull();
  });

  it('draws every part with any of its settings, with and without power', () => {
    for (const type of SHOWN) {
      const variants: Props[] = [{}];
      for (const spec of PART_DEFS[type]!.props) {
        if (spec.kind === 'choice')
          for (const c of spec.choices ?? []) variants.push({ [spec.key]: c.value });
        else if (spec.kind === 'bool') variants.push({ [spec.key]: true }, { [spec.key]: false });
        else variants.push({ [spec.key]: spec.min ?? 0 }, { [spec.key]: spec.max ?? 1 });
      }
      for (const props of variants) {
        const what = `${type} ${JSON.stringify(props)}`;
        const circuit = between(type, props);
        expect(flaws(look(circuit, 'X', { t: null })), `${what}, off`).toEqual([]);
        expect(flaws(look(circuit, 'X', { t: 0.01, frames: 2 })), `${what}, on`).toEqual([]);
      }
    }
  });

  it('shows what broke', () => {
    const broken: [string, string[]][] = [
      ['burnt', ['resistor', 'pot', 'led', 'motor', 'relay', 'buzzer', 'speaker', 'timer', 'opamp', 'bulb']],
      ['short', ['diode', 'zener', 'bridge', 'npn', 'pnp', 'nmos', 'pmos', 'reed', 'capacitor']],
      ['popped', ['electrolytic']],
      ['gate', ['nmos', 'pmos']],
    ];
    for (const [dead, types] of broken)
      for (const type of types) {
        const l = look(between(type, { dead }));
        expect(flaws(l), `${type} ${dead}`).toEqual([]);
        expect(l.s.damage, type).toBe(dead);
        expect(l.now, `${type} ${dead}`).not.toBe(look(between(type)).now);
      }
    expect(look(between('fuse', { blown: true })).now).toMatch(/gap|melted/);
    expect(look(between('meter', { blown: true, dial: 'ma' })).now).toContain('blown the fuse');
  });

  it('copes with circuits nobody would build', () => {
    for (const circuit of randomCircuits(120, 7)) {
      circuit.parts.forEach((p, k) => {
        if (!closeUpOf(p.type)) return;
        // (Looking at every one of them costs a simulation each: a few per circuit will do.)
        if (k > 2) return;
        const l = look(circuit, p.id, { t: 0.02, frames: 3 });
        expect(flaws(l), `${p.type} in ${JSON.stringify(circuit.parts.map((q) => q.type))}`).toEqual([]);
      });
    }
  });

  it('has a picture and words for every sign it uses', () => {
    for (const type of SHOWN)
      for (const sign of closeUpOf(type)!.signs) expect(SIGNS[sign], `${type}: ${sign}`).toBeTruthy();
    for (const sign of Object.keys(SIGNS) as Sign[]) {
      const page = paper();
      drawSign(page.ctx, sign, 2);
      expect(page.bad).toEqual([]);
      expect(page.strokes(), sign).toBeGreaterThan(1);
    }
  });

  it('knows a quick change from one that goes on and on', () => {
    // A single jump, and 1 kHz.
    const jump = look(between('switch', { on: false }), 'X', {
      frames: 2,
      then: (sim) => sim.setProps('X', { on: true }),
    });
    expect(jump.s.busy).toBe(false);
    const b = new CircuitBuilder('t');
    const g = b.part('generator', 0, 0, { hz: 1000, vpp: 10 });
    const r = b.part('resistor', 10, 0, { ohms: 1000 }, { id: 'X' });
    b.connect(g, '+', r, 'a');
    b.connect(r, 'b', g, '-');
    const l = look(b.circuit, 'X', { frames: 10 });
    expect(l.s.busy).toBe(true);
    expect(l.s.text('a')).toMatch(/^±4\.\d V$/);
    // The sum goes by the heat then: a sine of 4.76 V peak in 1 kΩ gives 11.3 mW.
    expect(l.sum).toMatch(/^P = I² × R/);
    expect(numbers(l.sum).at(-1)! * 1e3).toBeCloseTo(((5 * 1000) / 1050) ** 2 / 2, 1);
  });
});

// ------------------------------------------------------------------ what it says has to be so

describe('what the close-ups say', () => {
  it('does Ohm’s law with numbers that fit together', () => {
    const { sum } = look(between('resistor', { ohms: 330 }, 470));
    const [amps, ohms, volts] = numbers(sum) as [number, number, number];
    expect(ohms).toBe(330);
    expect(volts / (amps * ohms)).toBeCloseTo(1, 1.9);
  });

  it('is right about how much more resistance a white-hot filament has', () => {
    const bulb = (t: number) => {
      const b = new CircuitBuilder('t');
      const v = b.part('battery', 0, 0, { kind: 'aa4' });
      const x = b.part('bulb', 10, 0, { kind: '6v' }, { id: 'X' });
      b.connect(v, '+', x, 'a');
      b.connect(x, 'b', v, '-');
      return look(b.circuit, 'X', { t, dt: 1e-5 });
    };
    const [cold, hot] = [bulb(0), bulb(2)];
    expect(hot.now).toMatch(/about 2[34]\d0 °C/);
    const said = Number(/has (\d+) times the ohms/.exec(hot.sum)![1]);
    expect(said).toBe(Math.round(hot.s.r.ohms! / cold.s.r.ohms!));
    // Resistance goes with T^1.2: (2700 K ÷ 300 K)^1.2 = 14 when it burns as it should.
    expect(said).toBeGreaterThan(12);
    expect(said).toBeLessThan(17);
    expect(cold.sum).not.toContain('times');
  });

  it('counts the electrons in a full capacitor', () => {
    const l = look(between('capacitor', { farads: 1e-7 }, 1000));
    // Q = C × V = 100 nF × 9 V = 900 nC, and an electron has 1.602 × 10⁻¹⁹ C.
    expect(l.sum).toContain('100 nF × 9 V = 900 nC');
    expect(l.sum).toContain('5.6 million million');
    expect(l.now).toContain('full');
    expect(many(5.6e12)).toBe('5.6 million million');
    expect(many(1500)).toBe('1.5 thousand');
    // While it fills, and when nothing crosses.
    expect(look(between('capacitor', { farads: 1e-5 }, 10_000), 'X', { t: 0.02 }).now).toContain('filling');
  });

  it('gives a coil its field back when the current goes away', () => {
    const b = new CircuitBuilder('t');
    const v = b.part('battery', 0, 0);
    const sw = b.part('switch', 6, 0, { on: true }, { id: 'S' });
    const r = b.part('resistor', 10, 0, { ohms: 100, watts: 1 });
    const d = b.part('diode', 10, 8);
    const x = b.part('inductor', 20, 0, { henries: 1 }, { id: 'X' });
    b.connect(v, '+', sw, 'a');
    b.connect(sw, 'b', r, 'a');
    b.connect(r, 'b', x, 'a');
    b.connect(x, 'b', v, '-');
    b.connect(d, 'k', r, 'a');
    b.connect(d, 'a', v, '-');
    const at = (more: Look) => look(b.circuit, 'X', { dt: 1e-3, ...more }).now;
    expect(at({ t: 0.004 })).toContain('growing');
    expect(at({ t: 0.5 })).toContain('steady');
    expect(
      at({
        t: 0.5,
        then: (sim) => {
          sim.setProps('S', { on: false });
          sim.run(0.003);
        },
      }),
    ).toContain('less');
  });

  it('says what a transistor makes of its base current', () => {
    const npn = (rb: number, rc: number) => {
      const b = new CircuitBuilder('t');
      const v = b.part('battery', 0, 0);
      const x = b.part('npn', 10, 0, {}, { id: 'X' });
      const [r1, r2] = [b.part('resistor', 20, 0, { ohms: rb }), b.part('resistor', 30, 0, { ohms: rc })];
      b.connect(v, '+', r1, 'a');
      b.connect(r1, 'b', x, 'B');
      b.connect(v, '+', r2, 'a');
      b.connect(r2, 'b', x, 'C');
      b.connect(x, 'E', v, '-');
      return look(b.circuit);
    };
    const active = npn(1e6, 1000);
    const beta = Object.values(BJTS).find((m) => m.polarity === 'npn')!.bf;
    const got = Number(/about (\d+) get across/.exec(active.now)![1]);
    expect(got / beta).toBeGreaterThan(0.9);
    expect(got / beta).toBeLessThan(1.15);
    expect(active.s.i('C') / active.s.i('B') / got).toBeCloseTo(1, 1.5);
    expect(npn(10_000, 1000).now).toContain('fully on');
  });

  it('knows a leak from a breakdown', () => {
    const back = (type: string, props: Props) => look(between(type, props, 470, ['k', 'a']));
    expect(back('diode', { model: '1N5819' }).now).toContain('never closes quite tight');
    expect(back('diode', { model: '1N4148' }).now).toContain('wider');
    expect(back('zener', { volts: 5.1 }).now).toContain('stays at about 5.1 V');
    expect(back('zener', { volts: 12 }).now).not.toContain('stays at about');
  });

  it('names the current a relay needs, and that is what it needs', () => {
    for (const [key, m] of Object.entries(RELAYS)) {
      const rated = m.volts / m.ohms;
      const coil = (amps: number) => {
        const b = new CircuitBuilder('t');
        const v = b.part('supply', 0, 0, { volts: amps * m.ohms, limit: 1 });
        const x = b.part('relay', 10, 0, { volts: key }, { id: 'X' });
        b.connect(v, '+', x, 'c1');
        b.connect(x, 'c2', v, '-');
        return look(b.circuit);
      };
      const weak = coil(0.72 * rated);
      expect(numbers(weak.now)[1]! / (0.75 * rated)).toBeCloseTo(1, 1.9);
      expect(weak.s.r.energized).toBe(0);
      expect(coil(0.78 * rated).now).toContain('holds the lever down');
    }
  });

  it('adds up what a motor does with its voltage', () => {
    for (const load of [0, 40]) {
      const b = new CircuitBuilder('t');
      const v = b.part('supply', 0, 0, { volts: 3, limit: 3 });
      const x = b.part('motor', 10, 0, { load }, { id: 'X' });
      b.connect(v, '+', x, 'b');
      b.connect(x, 'a', v, '-');
      const l = look(b.circuit, 'X', { t: 3 });
      const all = numbers(l.sum);
      expect(all[1]).toBe(MOTOR.r);
      // I × R + what the turning makes = the voltage at its legs, whichever way round.
      expect(all[0]! * all[1]! + all[2]!).toBeCloseTo(3, 1);
      expect(all[3]).toBeCloseTo(3, 1);
    }
  });

  it('names the marks at which a 555 switches', () => {
    const b = new CircuitBuilder('t');
    const v = b.part('battery', 0, 0);
    const x = b.part('timer', 10, 0, {}, { id: 'X' });
    const r1 = b.part('resistor', 20, 0, { ohms: 1000 });
    const r2 = b.part('resistor', 20, 5, { ohms: 47_000 });
    const c = b.part('electrolytic', 20, 10, { farads: 1e-5 });
    b.connect(v, '+', x, 'vcc');
    b.connect(v, '-', x, 'gnd');
    b.connect(x, 'reset', x, 'vcc');
    b.connect(r1, 'a', x, 'vcc');
    b.connect(r1, 'b', x, 'dis');
    b.connect(r2, 'a', x, 'dis');
    b.connect(r2, 'b', x, 'thr');
    b.connect(x, 'thr', x, 'trig');
    b.connect(c, '+', x, 'thr');
    b.connect(c, '-', x, 'gnd');
    const l = look(b.circuit, 'X', { t: 0.1 });
    const [supply, upper, , lower] = numbers(l.sum) as [number, number, number, number];
    expect(upper / supply).toBeCloseTo(2 / 3, 2);
    expect(lower / supply).toBeCloseTo(1 / 3, 2);
    // Follow the capacitor for two rounds: it turns round at just those two voltages.
    const net = l.live!.netlist.parts.find((p) => p.id === 'X')!.legs.find((leg) => leg.name === 'thr')!.net;
    let [lo, hi] = [Infinity, -Infinity];
    l.sim.run(1);
    for (let k = 0; k < 1500; k++) {
      l.sim.run(0.001);
      const volts = l.sim.frame().v[net]!;
      [lo, hi] = [Math.min(lo, volts), Math.max(hi, volts)];
    }
    expect(hi).toBeCloseTo(upper, 1);
    expect(lo).toBeCloseTo(lower, 1);
  });

  it('is right about how little an op-amp needs', () => {
    const b = new CircuitBuilder('t');
    const v = b.part('battery', 0, 0);
    const p = b.part('supply', 0, 20, { volts: 4 });
    const x = b.part('opamp', 10, 0, {}, { id: 'X' });
    const r = b.part('resistor', 30, 0, { ohms: 1000 });
    b.connect(v, '+', x, 'v+');
    b.connect(v, '-', x, 'v-');
    b.connect(p, '-', v, '-');
    b.connect(p, '+', x, 'in1+');
    b.connect(x, 'out1', x, 'in1-');
    b.connect(x, 'out1', r, 'a');
    b.connect(r, 'b', v, '-');
    const l = look(b.circuit);
    expect(l.now).toContain('as good as equal');
    const said = numbers(l.sum).at(-1)!;
    expect(said).toBeCloseTo(4 / OPAMP.gain, 6);
    expect((l.s.v('in1+') - l.s.v('in1-')) / said).toBeCloseTo(1, 1);
  });

  it('accounts for all the heat of a regulator', () => {
    const b = new CircuitBuilder('t');
    const v = b.part('supply', 0, 0, { volts: 12, limit: 3 });
    const x = b.part('regulator', 10, 0, {}, { id: 'X' });
    const r = b.part('resistor', 30, 0, { ohms: 47, watts: 1 });
    b.connect(v, '+', x, 'in');
    b.connect(v, '-', x, 'gnd');
    b.connect(x, 'out', r, 'a');
    b.connect(r, 'b', v, '-');
    const l = look(b.circuit);
    const all = numbers(l.sum);
    // (12 V − 5 V) × 106 mA = 745 mW, and what it takes itself.
    expect(all[3]).toBeCloseTo(7 * (5 / 47), 2);
    expect((all[3]! + all[4]!) / l.s.watts).toBeCloseTo(1, 2);
  });

  it('shows the strips of a breadboard and what runs through them', () => {
    const b = new CircuitBuilder('t');
    const board = b.part('breadboard', 0, 0, { size: 'half' }, { id: 'X' });
    b.part('battery', -2, -2);
    b.wire([-2, -2], [3, 0], WIRE.red);
    b.wire([-2, 1], [3, 1], WIRE.black);
    b.part('resistor', 10, 4, { ohms: 470 });
    b.wire([10, 0], [10, 3], WIRE.red);
    b.wire([14, 3], [14, 1], WIRE.black);
    const off = look(b.circuit, board, { t: null });
    const on = look(b.circuit, board);
    for (const l of [off, on]) expect(flaws(l)).toEqual([]);
    const used = on.s.strips.filter((s) => s.used.length);
    expect(used.map((s) => s.label)).toEqual([
      'column 10 (a–e)',
      'column 14 (a–e)',
      'top + rail',
      'top − rail',
    ]);
    expect(off.s.strips.filter((s) => s.used.length)).toHaveLength(4);
    // What comes into a strip leaves it again: 9 V through 470 Ω.
    for (const s of used) {
      expect(s.used.reduce((sum, u) => sum + u.amps, 0)).toBeCloseTo(0, 9);
      expect(Math.max(...s.used.map((u) => Math.abs(u.amps)))).toBeCloseTo(9 / 472, 3);
    }
    expect(on.now).toMatch(/^Column 10 \(a–e\) is at 8\.9\d V, all of it\. 19\.\d mA go through it\.$/);
    expect(off.now).toBe('Column 10 (a–e) has 2 holes in use. The power is off.');
  });

  it('never says anything about a part that isn’t there any more', () => {
    // The circuit was edited, and the last frame still belongs to the old one.
    const old = look(between('led'));
    const stranger: PartInstance = { id: 'Y', type: 'led', x: 0, y: 0, rot: 0, props: {} };
    const s = insideOf(stranger, old.live, new Motion());
    expect(s.on).toBe(false);
    expect(closeUpOf('led')!.now(s)).toContain('off');
  });
});
