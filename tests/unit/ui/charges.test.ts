import { describe, expect, it } from 'vitest';
import { firstCircuit } from '../../../src/circuits/starters';
import { CircuitBuilder, compileNetlist, Simulator, type Circuit } from '../../../src/engine';
import { Camera } from '../../../src/ui/bench/camera';
import { Flow, liveFrame, netVolts, type LiveFrame } from '../../../src/ui/bench/live';
import { AP } from '../../../src/ui/bench/painter';
import { Scene } from '../../../src/ui/bench/scene';
import {
  boundsOf,
  drawLand,
  landSegments,
  outline,
  pickLand,
  piecesOf,
  ROOM,
  type LandInput,
} from '../../../src/ui/charges/draw';
import { LIFT, spread, waysOf, type Piece } from '../../../src/ui/charges/pieces';
import { CLOSE, marks, Relief, roundUp, tall } from '../../../src/ui/charges/relief';
import { taleOf } from '../../../src/ui/charges/tales';
import { terrainKey, terrainOf, type Terrain } from '../../../src/ui/charges/terrain';
import { NO_SELECTION } from '../../../src/ui/state/selection';
import { legsOf, paper, randomCircuits, TYPES } from './circuits';

const STYLE = { volts: true, dots: true, electrons: false, clock: 1.3, speed: 1 };

/** The landscape of a circuit after it has run for a while (or with the power off). */
function land(circuit: Circuit, seconds: number | null = 0.05) {
  const nl = compileNetlist(circuit);
  const terrain = terrainOf(nl);
  const sim = new Simulator(nl);
  let frame: LiveFrame | null = null;
  if (seconds !== null) {
    sim.run(seconds);
    frame = liveFrame(sim.frame(), nl);
  }
  const relief = new Relief();
  relief.settle(terrain, frame, false, null);
  const live: LandInput['live'] = frame && { frame, flow: new Flow(), style: STYLE };
  const pieces = piecesOf(terrain, relief, new Scene(circuit), nl, live);
  const piece = (id: string, sub = ''): Piece =>
    pieces.find((c) => c?.s.unit.id === id && c.s.unit.sub === sub)!;
  return { nl, terrain, sim, frame, relief, live, pieces, piece, scene: new Scene(circuit) };
}

/** Everything that is wrong with the places in a landscape. */
function flaws(t: Terrain): string[] {
  const out: string[] = [];
  t.stands.forEach((s, i) => {
    const next = t.stands[i + 1];
    if (next && next.x < s.x + s.w + 1) out.push(`${s.unit.id} touches ${next.unit.id}`);
    s.pins.forEach((p, k) => {
      if (p.x < s.x - 1e-9 || p.x > s.x + s.w + 1e-9) out.push(`${s.unit.id} pin ${k} is outside its column`);
      if (!p.joined) return;
      const l = t.levels[t.levelOf.get(p.net) ?? -1];
      if (!l || p.x < l.x0 - 1e-9 || p.x > l.x1 + 1e-9) out.push(`${s.unit.id} pin ${k} is not on its net`);
      if (!l?.pins.some((q) => q.stand === i && q.pin === k)) out.push(`net ${p.net} lacks a pin`);
    });
  });
  for (const l of t.levels) if (l.tag < l.x0 - 1e-9 || l.tag > l.x1 + 1e-9) out.push(`tag of ${l.net}`);
  return out;
}

describe('the landscape of the charges', () => {
  it('leads down from the battery through the resistor and the LED', () => {
    const { nl, terrain, relief, frame } = land(firstCircuit());
    const by = terrain.stands.map((s) => nl.parts[s.unit.part]!.type);
    expect(by).toEqual(['battery', 'resistor', 'led']);
    expect(flaws(terrain)).toEqual([]);
    // Heights are volts: as far below the top of the scale as they are less.
    expect(relief.hi).toBe(10);
    for (const [k, l] of terrain.levels.entries())
      expect(relief.y[k]!).toBeCloseTo(((10 - netVolts(frame!, l.net)) / 10) * relief.h, 6);
  });

  it('has room for everything, whatever is connected to whatever', () => {
    for (const circuit of randomCircuits(300)) expect(flaws(terrainOf(compileNetlist(circuit)))).toEqual([]);
  });

  it('keeps what belongs together together, in a large circuit as well', () => {
    // Twenty stages, given in a muddle.
    const b = new CircuitBuilder('large');
    const v = b.part('battery', 0, 0);
    const kinds = ['npn', 'resistor', 'led', 'resistor'];
    const ids = kinds.map((type, k) =>
      Array.from({ length: 20 }, (_, i) => b.part(type, 10 * i, 10 + 10 * k)),
    );
    const [q, r, l, rb] = ids as [string[], string[], string[], string[]];
    for (let i = 0; i < 20; i++) {
      b.connect(v, '+', r[i]!, 'a').connect(r[i]!, 'b', l[i]!, 'a').connect(l[i]!, 'k', q[i]!, 'C');
      b.connect(q[i]!, 'E', v, '-').connect(rb[i]!, 'b', q[i]!, 'B');
      b.connect(rb[i]!, 'a', ...((i ? [q[i - 1]!, 'C'] : [v, '+']) as [string, string]));
    }
    const terrain = terrainOf(compileNetlist(b.circuit));
    expect(flaws(terrain)).toEqual([]);
    const spans = terrain.levels.filter((x) => x.pins.length < 5).map((x) => x.x1 - x.x0);
    expect(spans).toHaveLength(60);
    expect(spans.reduce((sum, x) => sum + x, 0) / spans.length).toBeLessThan(20);
  });

  it('is the same for the same circuit, wherever its parts are on the bench', () => {
    const make = (dx: number) => {
      const b = new CircuitBuilder('twice');
      const v = b.part('battery', dx, 0, {}, { id: 'v' });
      const r = b.part('resistor', 3 * dx + 10, 4, {}, { id: 'r' });
      const c = b.part('capacitor', 20, dx, {}, { id: 'c' });
      b.connect(v, '+', r, 'a').connect(r, 'b', c, 'a').connect(c, 'b', v, '-');
      return compileNetlist(b.circuit);
    };
    const [p, q] = [make(0), make(7)];
    expect(terrainKey(q)).toBe(terrainKey(p));
    expect(terrainOf(q)).toEqual(terrainOf(p));
  });

  it('leaves out what is not connected, except for batteries', () => {
    const b = new CircuitBuilder('loose');
    b.part('resistor', 0, 0);
    b.part('battery', 10, 0);
    expect(land(b.circuit).terrain.stands.map((s) => s.kind)).toEqual(['lift']);
  });

  it('is upside down for electrons', () => {
    const { terrain, frame } = land(firstCircuit());
    const relief = new Relief();
    relief.settle(terrain, frame, true, null);
    expect(relief.at(0)).toBe(0);
    expect(relief.at(relief.hi)).toBe(relief.h);
  });

  it('keeps different nets apart that have the same voltage', () => {
    // An open switch in the middle of a divider: both of its sides carry 0 V.
    const b = new CircuitBuilder('same');
    const v = b.part('battery', 0, 0);
    const [p, q, s] = [b.part('resistor', 10, 0), b.part('resistor', 20, 0), b.part('switch', 30, 0)];
    b.connect(v, '+', s, 'a').connect(s, 'b', p, 'a').connect(p, 'b', q, 'a').connect(q, 'b', v, '-');
    const { terrain, relief } = land(b.circuit);
    for (const [i, l] of terrain.levels.entries())
      for (const [j, m] of terrain.levels.entries()) {
        if (i >= j || l.x1 < m.x0 || m.x1 < l.x0) continue;
        expect(Math.abs(relief.y[i]! - relief.y[j]!)).toBeGreaterThanOrEqual(CLOSE - 1e-9);
      }
  });

  it('fills the window it is shown in', () => {
    const { terrain, relief } = land(firstCircuit());
    for (const window of [
      { w: 730, h: 580 },
      { w: 1300, h: 800 },
    ]) {
      relief.h = tall(terrain, window, ROOM, 48);
      const box = boundsOf(terrain, relief);
      const cam = new Camera();
      cam.fit(box, window.w, window.h, 1, 48);
      expect(box.w * cam.zoom).toBeLessThanOrEqual(window.w);
      expect(box.h * cam.zoom).toBeLessThanOrEqual(window.h);
      expect((box.h + 3) * cam.zoom).toBeGreaterThan(window.h);
    }
    // (But it doesn't become a cliff in a narrow one.)
    expect(tall(terrain, { w: 400, h: 2000 }, ROOM, 48)).toBe(terrain.w * 1.5);
    expect(tall(terrain, { w: 0, h: 0 }, ROOM, 48)).toBeGreaterThan(5);
  });
});

describe('the scale', () => {
  it('ends at round numbers', () => {
    expect([0, 0.9, 1.2, 3.3, 5, 8.97, 9.01, 12, 230].map(roundUp)).toEqual([
      0, 1, 1.5, 4, 5, 10, 10, 15, 300,
    ]);
    expect(marks(0, 10, 6)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(marks(-10, 10, 6)).toEqual([-10, -5, 0, 5, 10]);
    expect(marks(0, 1.5, 6).map((v) => +v.toFixed(3))).toEqual([0, 0.5, 1, 1.5]);
  });

  it('grows at once, and shrinks when the room has been empty for a while', () => {
    const at = (volts: number) => {
      const b = new CircuitBuilder('scale');
      const v = b.part('supply', 0, 0, { volts }, { id: 'v' });
      const r = b.part('resistor', 10, 0, { ohms: 1000 }, { id: 'r' });
      b.connect(v, '+', r, 'a').connect(r, 'b', v, '-');
      return land(b.circuit);
    };
    const [low, high] = [at(2), at(9)];
    const relief = new Relief();
    const run = (frame: LiveFrame, seconds: number) => {
      let moving = false;
      for (let t = 0; t < seconds; t += 0.016) moving = relief.settle(low.terrain, frame, false, 0.016);
      return moving;
    };
    relief.settle(low.terrain, low.frame, false, null);
    expect(relief.hi).toBe(2);
    expect(run(high.frame!, 0.05)).toBe(true);
    expect(relief.hi).toBeGreaterThan(2.5);
    expect(run(high.frame!, 2.5)).toBe(false);
    expect(relief.hi).toBeCloseTo(10, 1);
    run(low.frame!, 0.8);
    expect(relief.hi).toBeCloseTo(10, 1);
    run(low.frame!, 3);
    expect(relief.hi).toBeCloseTo(2, 1);
  });
});

describe('charges on their way', () => {
  /** A bit of everything: transistor, changeover, potentiometer, rectifier. */
  function mixture() {
    const b = new CircuitBuilder('mixture');
    const v = b.part('battery', 0, 0);
    const pot = b.part('pot', 10, 0, { ohms: 10_000, turn: 0.7 });
    const q = b.part('npn', 20, 0);
    const rl = b.part('resistor', 30, 0, { ohms: 470 });
    const led = b.part('led', 40, 0);
    const re = b.part('resistor', 50, 0, { ohms: 100 });
    const sl = b.part('slide', 60, 0, { right: true });
    const d = b.part('bridge', 70, 0);
    const rd = b.part('resistor', 80, 0, { ohms: 1000 });
    b.connect(v, '+', pot, 'a').connect(v, '-', pot, 'b').connect(pot, 'w', q, 'B');
    b.connect(v, '+', rl, 'a').connect(rl, 'b', led, 'a').connect(led, 'k', q, 'C');
    b.connect(q, 'E', re, 'a').connect(re, 'b', v, '-');
    b.connect(v, '+', sl, 'c').connect(sl, 'b', d, '~2').connect(d, '~1', v, '-');
    b.connect(d, '+', rd, 'a').connect(d, '-', rd, 'b');
    return b.circuit;
  }

  it('goes into a part what comes out of it, at every pin', () => {
    const { pieces } = land(mixture());
    const seen = new Set<string>();
    for (const c of pieces) {
      if (!c || ['plates', 'gauge', 'box', 'post'].includes(c.s.kind)) continue;
      seen.add(c.s.kind);
      c.s.pins.forEach((_, k) => {
        const here = ([x, y]: readonly [number, number]) =>
          Math.abs(x - c.x[k]! / AP) < 0.01 && Math.abs(y - (c.y[k]! / AP - LIFT)) < 0.01;
        let sum = 0;
        for (const w of waysOf(c)) {
          if (w.pts.length && here(w.pts[0]!)) sum += w.amps;
          if (w.pts.length && here(w.pts.at(-1)!)) sum -= w.amps;
        }
        expect(sum, `${c.p.type} pin ${k}`).toBeCloseTo(c.amps[k]!, 7);
      });
    }
    expect([...seen].sort()).toEqual(['drop', 'lift', 'points', 'rectifier', 'slope', 'track', 'valve']);
  });

  it('comes together and divides on the way from one part to the next', () => {
    const b = new CircuitBuilder('parallel');
    const v = b.part('battery', 0, 0, {}, { id: 'v' });
    const p = b.part('resistor', 10, 0, { ohms: 100 }, { id: 'p' });
    const q = b.part('resistor', 20, 0, { ohms: 300 }, { id: 'q' });
    for (const r of [p, q]) b.connect(v, '+', r, 'a').connect(v, '-', r, 'b');
    const { terrain, relief, pieces, piece } = land(b.circuit);
    const segs = landSegments(terrain, relief, pieces).filter((s) => s.key.startsWith('n'));
    const [ip, iq] = [piece(p).amps[0]!, piece(q).amps[0]!];
    expect(ip).toBeCloseTo(3 * iq, 5);
    // Both stretches carry everything first, and then what the farther one of the two takes.
    const far = piece(p).s.x > piece(q).s.x ? ip : iq;
    expect(segs.map((s) => Math.abs(s.amps).toPrecision(4)).sort()).toEqual(
      [ip + iq, ip + iq, far, far].map((a) => a.toPrecision(4)).sort(),
    );
  });

  it('spreads the pins of a chip out without changing their order', () => {
    expect(spread([5, 5, 5], 2, 0, 10)).toEqual([5, 7, 9]);
    expect(spread([9, 1, 9], 2, 0, 10)).toEqual([8, 1, 10]);
    expect(spread([0, 4, 8], 2, 0, 10)).toEqual([0, 4, 8]);
  });
});

describe('drawing the landscape', () => {
  const draw = (circuit: Circuit, seconds: number | null, zoom = 24) => {
    const { terrain, relief, scene, nl, live, pieces } = land(circuit, seconds);
    const camera = new Camera();
    camera.zoom = zoom;
    const { ctx, bad, strokes } = paper();
    drawLand(ctx, {
      terrain,
      relief,
      scene,
      netlist: nl,
      camera,
      width: 900,
      height: 600,
      dpr: 1,
      selection: NO_SELECTION,
      hover: { part: null, net: null },
      badges: new Map(),
      live,
    });
    expect(bad).toEqual([]);
    expect(strokes()).toBeGreaterThan(3);
    for (const c of pieces) {
      expect(c).not.toBeNull();
      const tale = taleOf(c!);
      expect(tale, c!.p.type).toMatch(/^[^{}]{12,}$/);
      expect(tale, c!.p.type).not.toMatch(/undefined|NaN|null/);
    }
  };

  it('can draw every part, and has something to say about it', () => {
    for (const type of TYPES) {
      // On its own between a battery and a few resistors, so that every leg is on something.
      const b = new CircuitBuilder(type);
      const v = b.part('battery', 0, 40);
      const id = b.part(type, 0, 0);
      legsOf(type).forEach((leg, i) => {
        const r = b.part('resistor', 0, 60 + 4 * i, { ohms: 1000 });
        b.connect(id, leg.name, r, 'a').connect(r, 'b', v, i % 2 ? '-' : '+');
      });
      draw(b.circuit, null);
      draw(b.circuit, 0.02);
    }
  });

  it('can draw circuits nobody would build, from near and from far away', () => {
    let k = 0;
    for (const circuit of randomCircuits(60, 7)) {
      if (!terrainOf(compileNetlist(circuit)).stands.length) continue;
      draw(circuit, k % 3 ? 0.002 : null, k++ % 4 ? 16 : 4);
    }
  });

  it('knows which part is where', () => {
    const { terrain, relief, pieces, nl } = land(firstCircuit());
    for (const c of pieces) {
      const r = outline(c!);
      expect(pickLand(terrain, relief, pieces, c!.s.cx, r.y + r.h / 2)).toEqual({ part: c!.s.unit.id });
      // Their names underneath count as well.
      expect(pickLand(terrain, relief, pieces, c!.s.cx, relief.h + 2)).toEqual({ part: c!.s.unit.id });
    }
    const l = terrain.levels.find((q) => nl.nets[q.net] && q.x1 - q.x0 > 8)!;
    const y = relief.y[terrain.levelOf.get(l.net)!]!;
    expect(pickLand(terrain, relief, pieces, l.tag, y + 0.2)).toEqual({ net: l.net });
    expect(pickLand(terrain, relief, pieces, -3, 2)).toBeNull();
  });
});

describe('what the charges do, in words', () => {
  const say = (circuit: Circuit, id: string, seconds: number | null = 0.05) =>
    taleOf(land(circuit, seconds).piece(id));

  it('says what a battery and a resistor do', () => {
    const c = firstCircuit();
    const by = (type: string) => c.parts.find((p) => p.type === type)!.id;
    expect(say(c, by('battery'))).toBe('It lifts 15.1 mA up by 8.97 V.');
    expect(say(c, by('resistor'))).toBe('15.1 mA bump their way down 7.11 V and leave that behind as heat.');
    expect(say(c, by('led'))).toMatch(/^Charges fall 1\.87 V here/);
    expect(say(c, by('resistor'), null)).toMatch(/^A slope full of pegs/);
  });

  it('knows a capacitor that fills from one that empties', () => {
    const b = new CircuitBuilder('rc');
    b.part('supply', 0, 0, { volts: 9 }, { id: 'v' });
    b.part('resistor', 10, 0, { ohms: 1000 }, { id: 'r' });
    b.part('electrolytic', 20, 0, { farads: 1e-4 }, { id: 'c' });
    b.connect('v', '+', 'r', 'a').connect('r', 'b', 'c', '+').connect('c', '-', 'v', '-');
    const filling = land(b.circuit);
    const at = () => {
      const frame = liveFrame(filling.sim.frame(), filling.nl);
      const live = { frame, flow: new Flow(), style: STYLE };
      const all = piecesOf(filling.terrain, filling.relief, filling.scene, filling.nl, live);
      return taleOf(all.find((c) => c?.s.unit.id === 'c')!);
    };
    expect(at()).toMatch(/^Charges are gathering on its plates/);
    filling.sim.setProps('v', { volts: 0 });
    filling.sim.run(0.02);
    expect(at()).toMatch(/^Charges are leaving its plates/);
  });

  it('says why an LED stays dark', () => {
    const make = (a: string, k: string, volts: number) => {
      const b = new CircuitBuilder('led');
      const v = b.part('supply', 0, 0, { volts });
      const r = b.part('resistor', 10, 0, { ohms: 1000 });
      const l = b.part('led', 20, 0, {}, { id: 'l' });
      b.connect(v, '+', r, 'a').connect(r, 'b', l, a).connect(l, k, v, '-');
      return say(b.circuit, 'l');
    };
    expect(make('a', 'k', 5)).toMatch(/comes out as light/);
    expect(make('k', 'a', 5)).toMatch(/wrong way round/);
    expect(make('a', 'k', 0.8)).toMatch(/not enough/);
  });

  it('says what holds a transistor open', () => {
    const make = (type: string, on: boolean) => {
      const b = new CircuitBuilder(type);
      const v = b.part('supply', 0, 0, { volts: 5 });
      const r = b.part('resistor', 10, 0, { ohms: 1000 });
      const rb = b.part('resistor', 10, 10, { ohms: 10_000 });
      const q = b.part(type, 20, 0, {}, { id: 'q' });
      const [d, g, s] = type === 'nmos' ? ['D', 'G', 'S'] : ['C', 'B', 'E'];
      b.connect(v, '+', r, 'a').connect(r, 'b', q, d!).connect(q, s!, v, '-');
      b.connect(rb, 'a', q, g!).connect(rb, 'b', v, on ? '+' : '-');
      return say(b.circuit, 'q');
    };
    expect(make('npn', true)).toMatch(/^The sluice is wide open: \d+ µA at its base hold it open\.$/);
    expect(make('npn', false)).toMatch(/^The sluice is shut/);
    expect(make('nmos', true)).toMatch(/^The sluice is wide open: its gate is 5 V above its source\.$/);
    expect(make('nmos', false)).toMatch(/^The sluice is shut: its gate is 0 V above its source\.$/);
  });
});
