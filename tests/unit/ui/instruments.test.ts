import { describe, expect, it } from 'vitest';
import {
  CircuitBuilder,
  compileNetlist,
  rotate,
  type PartInstance,
  type Props,
  type Rot,
  type Trace,
} from '../../../src/engine';
import { DIALS, SCOPE } from '../../../src/engine/parts/models';
import { Simulator } from '../../../src/engine/sim/simulator';
import { dialAt, generatorKnobAt, pixelText, scopeKnobAt, waveSpot } from '../../../src/ui/bench/instruments';
import { clampedWire, flagText, liveFrame, swings, wireAmps } from '../../../src/ui/bench/live';
import { readingAt, voltageText } from '../../../src/ui/bench/readings';
import { Scene, type Pick } from '../../../src/ui/bench/scene';
import { channels, columnAt, heightOf } from '../../../src/ui/bench/scope';
import { meterSays } from '../../../src/ui/describe';

const TURNS: Rot[] = [0, 1, 2, 3];

const instrument = (type: string, rot: Rot, props: Props = {}): PartInstance => ({
  id: 'x',
  type,
  x: 7,
  y: -3,
  rot,
  props,
});

/** Where on the bench a spot of an instrument is (art pixels from its first leg, before turning). */
function spot(part: PartInstance, x: number, y: number): [number, number] {
  const [dx, dy] = rotate(x / 8, y / 8, part.rot);
  return [part.x + dx, part.y + dy];
}

describe('knobs and buttons on the bench', () => {
  it('every setting of a multimeter can be clicked on its dial, whichever way it lies', () => {
    for (const rot of TURNS) {
      const part = instrument('meter', rot);
      // The marks go round the dial clockwise from the bottom left.
      const found = DIALS.map((_, n) => {
        const a = ((-140 + 40 * n) * Math.PI) / 180;
        return dialAt(part, ...spot(part, -16 + 16 * Math.sin(a), -39 - 16 * Math.cos(a)));
      });
      expect(found).toEqual(DIALS.map((d) => d.key));
      // Not on the display, and not right in the middle of the knob.
      expect(dialAt(part, ...spot(part, -16, -76))).toBeNull();
      expect(dialAt(part, ...spot(part, -16, -39))).toBeNull();
    }
  });

  it('an oscilloscope has three knobs and a button', () => {
    for (const rot of TURNS) {
      const part = instrument('scope', rot);
      expect(scopeKnobAt(part, ...spot(part, 60, -78))).toBe('time');
      expect(scopeKnobAt(part, ...spot(part, 60, -60))).toBe('volts1');
      expect(scopeKnobAt(part, ...spot(part, 60, -42))).toBe('volts2');
      expect(scopeKnobAt(part, ...spot(part, 55, -17))).toBe('auto');
      expect(scopeKnobAt(part, ...spot(part, 0, -60))).toBeNull();
    }
  });

  it('a function generator has a button for every wave and a knob for its height', () => {
    for (const rot of TURNS) {
      const part = instrument('generator', rot);
      const keys = [0, 1, 2, 3].map((n) => generatorKnobAt(part, ...spot(part, -75 + 11 * n, 23)));
      expect(keys).toEqual(['sine', 'square', 'triangle', 'ramp']);
      expect(generatorKnobAt(part, ...spot(part, -27, 24))).toBe('vpp');
      expect(generatorKnobAt(part, ...spot(part, -60, 0))).toBeNull();
    }
  });

  it('the bright spot of a function generator follows its wave', () => {
    const y = (wave: string, phase: number) => waveSpot({ wave, duty: 0.5 }, phase)[1];
    // (Down the screen is a bigger number.)
    expect(y('sine', 0.25)).toBeLessThan(y('sine', 0));
    expect(y('sine', 0.75)).toBeGreaterThan(y('sine', 0));
    expect(y('square', 0.2)).toBeLessThan(y('square', 0.7));
    expect(waveSpot({ wave: 'sine' }, 1)[0]).toBeGreaterThan(waveSpot({ wave: 'sine' }, 0)[0]);
  });
});

describe('the screen of an oscilloscope', () => {
  it('has 0 V in the middle, moved by whole squares', () => {
    expect(heightOf(0, { volts: 2, zero: 0 })).toBe(0.5);
    expect(heightOf(2 * (SCOPE.down / 2), { volts: 2, zero: 0 })).toBe(0);
    expect(heightOf(0, { volts: 2, zero: 1 })).toBeCloseTo(0.5 - 1 / SCOPE.down, 12);
    expect(channels({ volts1: 0.5, zero1: 2 })[0]).toMatchObject({ n: 1, volts: 0.5, zero: 2 });
  });

  it('finds what was recorded at a column, at any width', () => {
    // A ramp: every column is 1 V higher than the one before; channel 2 is its mirror image.
    const cols = 24;
    const time = 1e-3;
    const dt = (SCOPE.across * time) / cols;
    const data = new Float32Array(cols * 4);
    for (let k = 0; k < cols; k++) data.set([k, k + 1, -k - 1, -k], k * 4);
    const trace: Trace = { dt, from: -SCOPE.before * time, kind: 'trigger', seq: 1, data };
    expect(columnAt(trace, 1, time, 0, 1 / cols)).toEqual([0, 1]);
    expect(columnAt(trace, 1, time, 0.5, 1 / cols)).toEqual([12, 13]);
    expect(columnAt(trace, 2, time, 0.5, 1 / cols)).toEqual([-13, -12]);
    // One pixel of a small screen covers more of it, one of a big screen less than a column.
    expect(columnAt(trace, 1, time, 0.5, 4 / cols)).toEqual([12, 16]);
    expect(columnAt(trace, 1, time, 0.5, 0.2 / cols)).toEqual([12, 13]);
    // With the time knob turned afterwards, the old picture only fills part of the screen.
    expect(columnAt(trace, 1, 10 * time, 0, 1 / cols)).toBeNull();
    expect(columnAt(trace, 1, 10 * time, SCOPE.before / SCOPE.across, 1 / cols)).not.toBeNull();
  });
});

/** A battery, 1 kΩ and a wire back, with things to measure it by. */
function loop(source: [string, Props] = ['battery', { kind: '9v', rint: 0 }]) {
  const b = new CircuitBuilder();
  b.part(source[0], 0, 0, source[1], { id: 'src' });
  b.part('resistor', 6, 0, { ohms: 1000, span: 4 }, { id: 'r' });
  b.wire([0, 0], [6, 0]);
  b.wire([10, 0], [0, 3], undefined, [
    [10, 3],
    [5, 3],
  ]);
  b.part('flag', 6, 0, {}, { id: 'flag' });
  b.part('flag', 30, 30, {}, { id: 'lost' });
  b.part('clamp', 3, 0, {}, { id: 'clamp' });
  b.part('clamp', 10, 2, {}, { id: 'back' });
  b.part('clamp', 3, 8, {}, { id: 'nowhere' });
  const { circuit } = b;
  const nl = compileNetlist(circuit);
  const sim = new Simulator(nl);
  expect(sim.dcOp()).toBe(true);
  const scene = new Scene(circuit);
  const at = (part: string): Pick => ({ kind: 'part', part });
  return {
    circuit,
    nl,
    sim,
    scene,
    /** Run on, and tell what it says about a part. */
    after(seconds: number) {
      if (seconds) sim.run(seconds);
      const live = liveFrame(sim.frame(), nl);
      return { live, says: (part: string) => readingAt(scene, live, at(part)) };
    },
  };
}

describe('live readings under the pointer', () => {
  const along = (wire: string): Pick => ({ kind: 'wire', wire, segment: 0, at: [2, 0] });

  it('tell volts, amps and heat', () => {
    const { after, scene, circuit } = loop();
    const { live, says } = after(0);
    expect(says('r')).toBe('9 V across it, 9 mA through it, 81 mW of heat');
    expect(says('src')).toBe('9 V, gives 9 mA');
    expect(says('flag')).toBe('9 V');
    expect(says('lost')).toBe('');
    expect(says('clamp')).toBe('9 mA');
    expect(says('nowhere')).toBe('');
    const [out, back] = circuit.wires;
    expect(readingAt(scene, live, along(out!.id))).toBe('9 V, 9 mA through it');
    expect(readingAt(scene, live, along(back!.id))).toBe('0 V, 9 mA through it');
  });

  it('know which wire a clamp is round, and which way the current goes in it', () => {
    const { after, scene, circuit } = loop();
    const { live } = after(0);
    const [out, back] = circuit.wires;
    const clamp = (id: string) =>
      clampedWire(
        scene,
        circuit.parts.find((p) => p.id === id)!,
      );
    expect(clamp('clamp')).toBe(out!.id);
    expect(clamp('back')).toBe(back!.id);
    expect(clamp('nowhere')).toBeNull();
    // From + to the resistor, and from there back to −: both from end a to end b.
    expect(wireAmps(live, scene, out!.id)).toBeCloseTo(9e-3, 6);
    expect(wireAmps(live, scene, back!.id)).toBeCloseTo(9e-3, 6);
    expect(wireAmps(live, scene, 'no such wire')).toBeNull();
  });

  it('give the lowest and the highest of a voltage that is too quick to follow', () => {
    const { after, nl } = loop(['generator', { wave: 'square', hz: 1000, vpp: 10, offset: 5 }]);
    const { live, says } = after(0.05);
    const net = nl.parts.find((p) => p.id === 'flag')!.legs[0]!.net;
    // 50 Ω inside the generator and 1 kΩ outside: 10 V × 1000/1050.
    const [lo, hi] = swings(live, net)!;
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(9.524, 3);
    expect(voltageText(live, net)).toBe('between 0 V and 9.52 V');
    expect(flagText(live, net)).toBe('0-9.5 V');
    // Half of the time 9.5 mA, half of the time none.
    expect(says('r')).toMatch(
      /^between 0 V and 9\.52 V across it, 4\.7\d mA on average through it, 45\.\d mW of heat$/,
    );
  });

  it('leave out the average of a current that goes back and forth', () => {
    const { after, nl } = loop(['generator', { wave: 'sine', hz: 1000, vpp: 10 }]);
    const { live, says } = after(0.05);
    const net = nl.parts.find((p) => p.id === 'flag')!.legs[0]!.net;
    expect(flagText(live, net)).toBe('±4.8 V');
    expect(says('r')).toMatch(/^between −4\.76 V and 4\.76 V across it, 11\.\d mW of heat$/);
    // Slow enough to follow, it is simply the voltage now.
    const slow = loop(['generator', { wave: 'sine', hz: 0.25, vpp: 10 }]);
    slow.after(0.99);
    expect(slow.after(0.01).says('flag')).toBe('4.76 V');
  });
});

describe('what a multimeter says in words', () => {
  it('explains the number', () => {
    expect(meterSays('vdc', { reading: 4.98 })).toBe('The red lead is 4.980 V above the black one.');
    expect(meterSays('vdc', { reading: -4.98 })).toBe('The red lead is 4.980 V below the black one.');
    expect(meterSays('ohm', { reading: Infinity })).toMatch(/^OL: more than it can measure/);
    expect(meterSays('beep', { reading: 0.1, beep: 1 })).toMatch(/^Joined/);
  });

  it('warns when the number means nothing', () => {
    expect(meterSays('ohm', { reading: 330 }, { live: true })).toMatch(/Take the power off first/);
    expect(meterSays('vdc', { reading: 5 }, { live: true })).toMatch(/above the black one/);
    expect(meterSays('ma', { reading: 0 }, { blown: true })).toMatch(/^Its fuse has blown/);
  });

  it('tells what to do before there is a number', () => {
    expect(meterSays('ma', null)).toMatch(/put the meter in the gap/);
    expect(meterSays('off', { reading: 1 })).toMatch(/^Turn the dial/);
  });
});

it('milli gets a small letter of its own in the pixel font, mega does not', () => {
  expect(pixelText('12.3 mA')).toBe('12.3ₘA');
  expect(pixelText('1 MΩ')).toBe('1MΩ');
});
