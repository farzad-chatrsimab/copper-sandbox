import { describe, expect, it } from 'vitest';
import { firstCircuit } from '../../../src/circuits/starters';
import { compileNetlist } from '../../../src/engine';
import { Simulator } from '../../../src/engine/sim/simulator';
import { ledBrightness } from '../../../src/engine/parts/models';
import { dotSpeed, Flow, liveFrame, segments, voltSlot } from '../../../src/ui/bench/live';
import { Scene } from '../../../src/ui/bench/scene';
import { VOLT_NEGATIVE, VOLT_RAMP } from '../../../src/styles/tokens';

function running() {
  const c = firstCircuit();
  const nl = compileNetlist(c);
  const sim = new Simulator(nl);
  expect(sim.dcOp()).toBe(true);
  const live = liveFrame(sim.frame(), nl);
  return { c, nl, live, scene: new Scene(c) };
}

describe('voltage colours', () => {
  it('runs from blue at 0 V to red at the top, violet below zero', () => {
    expect(voltSlot(0, 9)).toBe(VOLT_RAMP[0]);
    expect(voltSlot(9, 9)).toBe(VOLT_RAMP[VOLT_RAMP.length - 1]);
    expect(voltSlot(-3, 9)).toBe(VOLT_NEGATIVE);
    expect(voltSlot(NaN, 9)).toBeNull();
  });

  it('knows the top voltage of the circuit', () => {
    const { live } = running();
    // A 9 V battery with a little internal resistance, loaded with about 15 mA.
    expect(live.vmax).toBeGreaterThan(8.5);
    expect(live.vmax).toBeLessThanOrEqual(9.01);
  });
});

describe('current dots', () => {
  it('move faster for more current, the right way, and not at all for nothing', () => {
    expect(dotSpeed(0)).toBe(0);
    expect(dotSpeed(1e-7)).toBe(0);
    expect(dotSpeed(0.001)).toBeGreaterThan(0);
    expect(dotSpeed(0.1)).toBeGreaterThan(dotSpeed(0.001));
    expect(dotSpeed(-0.01)).toBe(-dotSpeed(0.01));
  });

  it('keep their place between frames and wrap round', () => {
    const flow = new Flow();
    const seg = [{ key: 'w:1', pts: [], amps: 0.015 }];
    flow.advance(seg, 0.1, false);
    const a = flow.offset('w:1');
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);
    flow.advance(seg, 10, false);
    expect(flow.offset('w:1')).toBeGreaterThanOrEqual(0);
    expect(flow.offset('w:1')).toBeLessThan(1);
    // Electron flow runs the other way.
    const back = new Flow();
    back.advance(seg, 0.1, true);
    expect(back.offset('w:1')).toBeCloseTo(1 - a, 9);
  });

  it('carry the same current all the way round a series circuit', () => {
    const { live, scene, c } = running();
    const segs = segments(scene, live);
    const moving = segs.filter((s) => Math.abs(s.amps) > 1e-6);
    expect(moving.length).toBeGreaterThan(4);
    for (const s of moving) expect(Math.abs(s.amps)).toBeCloseTo(0.0151, 3);
    // Conventional current leaves the battery's + along the red wire, and comes back along the blue one.
    const bat = c.parts.find((p) => p.type === 'battery')!;
    const plus = c.wires.find((w) => w.a[0] === bat.x && w.a[1] === bat.y)!;
    const minus = c.wires.find((w) => w !== plus && w.a[0] === bat.x)!;
    expect(segs.find((s) => s.key === `w:${plus.id}`)!.amps).toBeGreaterThan(0);
    expect(segs.find((s) => s.key === `w:${minus.id}`)!.amps).toBeLessThan(0);
  });
});

describe('LEDs', () => {
  it('glow brighter with more current, up to full at about 15 mA', () => {
    expect(ledBrightness(0)).toBe(0);
    expect(ledBrightness(1e-6)).toBe(0);
    expect(ledBrightness(0.002)).toBeGreaterThan(0);
    expect(ledBrightness(0.002)).toBeLessThan(ledBrightness(0.01));
    expect(ledBrightness(0.02)).toBe(1);
  });
});
