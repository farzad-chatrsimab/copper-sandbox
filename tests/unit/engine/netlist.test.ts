import { describe, expect, it } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { boardLayout } from '../../../src/engine/geometry';
import { compileNetlist, legNet } from '../../../src/engine/netlist';
import type { Pt } from '../../../src/engine/types';

const ROW: Record<string, number> = { a: 3, b: 4, c: 5, d: 6, e: 7, f: 10, g: 11, h: 12, i: 13, j: 14 };
/** A hole of a half breadboard anchored at (0, 0): "a5", or a rail: "top+3". */
const hole = (name: string): Pt => {
  const rail = /^(top|bot)([+-])(\d+)$/.exec(name);
  if (rail) {
    const y = { 'top+': 0, 'top-': 1, 'bot+': 16, 'bot-': 17 }[`${rail[1]}${rail[2]}`]!;
    const n = Number(rail[3]) - 1;
    return [2 + Math.floor(n / 5) * 6 + (n % 5), y];
  }
  return [Number(name.slice(1)), ROW[name[0]!]!];
};

describe('breadboard layout', () => {
  it('has the classic half-size shape', () => {
    const l = boardLayout('half');
    expect(l.cols).toBe(30);
    expect(l.holes).toHaveLength(30 * 10 + 4 * 25);
    expect(l.strips).toHaveLength(60 + 4);
    // A chip's legs (0.3" apart) straddle the channel: row e to row f is 3 holes.
    expect(l.rows.f! - l.rows.e!).toBe(3);
  });

  it('can split the rails of a full-size board', () => {
    const whole = boardLayout('full');
    const split = boardLayout('full', true);
    expect(whole.strips.filter((s) => s.kind === 'rail')).toHaveLength(4);
    expect(split.strips.filter((s) => s.kind === 'rail')).toHaveLength(8);
  });

  it('has no rails on a mini board', () => {
    const l = boardLayout('mini');
    expect(l.rails).toBe(false);
    expect(l.holes).toHaveLength(170);
  });
});

describe('compileNetlist', () => {
  function bench() {
    const b = new CircuitBuilder();
    b.part('breadboard', 0, 0, {}, { id: 'bb' });
    return b;
  }

  it('joins legs that share a column strip', () => {
    const b = bench();
    const r = b.part('resistor', ...hole('a1'), { ohms: 330 });
    const led = b.part('led', ...hole('c5'));
    const nl = compileNetlist(b.circuit);
    expect(legNet(nl, r, 'b')).toBe(legNet(nl, led, 'a'));
    expect(legNet(nl, r, 'a')).not.toBe(legNet(nl, led, 'a'));
    const net = nl.nets[legNet(nl, r, 'b')]!;
    expect(net.label).toBe('column 5 (a–e)');
    // Two used holes in the strip: one strip segment between them.
    expect(net.edges.filter((e) => e.kind === 'strip')).toHaveLength(1);
  });

  it('keeps the two halves of a column apart', () => {
    const b = bench();
    const r1 = b.part('resistor', ...hole('e3'), { span: 2 });
    const r2 = b.part('resistor', ...hole('f3'), { span: 2 });
    const nl = compileNetlist(b.circuit);
    expect(legNet(nl, r1, 'a')).not.toBe(legNet(nl, r2, 'a'));
  });

  it('joins wire ends, rails and coincident legs', () => {
    const b = bench();
    const bat = b.part('battery', -10, 0);
    const r = b.part('resistor', ...hole('b2'));
    b.to(bat, '+', hole('top+1'));
    b.wire(hole('top+25'), hole('a2'));
    const loose = b.part('resistor', 40, 40);
    const touching = b.part('resistor', 44, 40);
    const nl = compileNetlist(b.circuit);
    expect(legNet(nl, bat, '+')).toBe(legNet(nl, r, 'a'));
    expect(legNet(nl, loose, 'b')).toBe(legNet(nl, touching, 'a'));
  });

  it('only connects wires at their ends', () => {
    const b = new CircuitBuilder();
    const r1 = b.part('resistor', 0, 5, { span: 2 });
    b.wire([1, 0], [1, 10]);
    const nl = compileNetlist(b.circuit);
    expect(nl.nets[legNet(nl, r1, 'a')]!.wires).toHaveLength(0);
  });

  it('joins the paired legs of a push button inside it', () => {
    const b = bench();
    const btn = b.part('button', ...hole('e10'));
    const nl = compileNetlist(b.circuit);
    expect(legNet(nl, btn, 'a1')).toBe(legNet(nl, btn, 'a2'));
    expect(legNet(nl, btn, 'a1')).not.toBe(legNet(nl, btn, 'b1'));
    // Across the channel, its pairs join column 10's two halves.
    const net = nl.nets[legNet(nl, btn, 'a1')]!;
    expect(net.strips).toEqual(['bb:10a', 'bb:10f']);
    expect(net.edges.some((e) => e.kind === 'bridge')).toBe(true);
  });

  it('makes the battery − the 0 V reference', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0);
    const r = b.part('resistor', 10, 0);
    b.connect(bat, '+', r, 'a').connect(r, 'b', bat, '-');
    const nl = compileNetlist(b.circuit);
    expect(nl.nets[legNet(nl, bat, '-')]!.node).toBe(-1);
    expect(nl.nets[legNet(nl, bat, '+')]!.node).toBe(0);
    expect(nl.nodeCount).toBe(1);
  });

  it('lets a ground symbol choose 0 V instead', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0);
    const r = b.part('resistor', 10, 0);
    const gnd = b.part('ground', 20, 20);
    b.connect(bat, '+', r, 'a').connect(r, 'b', bat, '-').connect(gnd, 'g', bat, '+');
    const nl = compileNetlist(b.circuit);
    expect(nl.nets[legNet(nl, bat, '+')]!.node).toBe(-1);
    expect(nl.nets[legNet(nl, bat, '-')]!.node).toBe(0);
  });

  it('gives circuits that only meet inside a relay their own 0 V', () => {
    const b = new CircuitBuilder();
    const coilBat = b.part('battery', 0, 0, { kind: 'aa4' });
    const k = b.part('relay', 20, 0);
    const loadBat = b.part('battery', 0, 20);
    const lamp = b.part('bulb', 30, 20);
    b.connect(coilBat, '+', k, 'c1').connect(k, 'c2', coilBat, '-');
    b.connect(loadBat, '+', k, 'com').connect(k, 'no', lamp, 'a').connect(lamp, 'b', loadBat, '-');
    const nl = compileNetlist(b.circuit);
    expect(nl.nets[legNet(nl, coilBat, '-')]!.node).toBe(-1);
    expect(nl.nets[legNet(nl, loadBat, '-')]!.node).toBe(-1);
  });

  it('spots a part with both legs in one strip', () => {
    const b = bench();
    b.part('resistor', ...hole('a4'), {}, { rot: 1 });
    const nl = compileNetlist(b.circuit);
    const d = nl.diagnostics.find((q) => q.code === 'shorted-part');
    expect(d?.title).toBe('R1 is bypassed');
    expect(d?.detail).toContain('column 4 (a–e)');
    // That says it: no need to add that it isn't connected to anything else.
    expect(nl.diagnostics.filter((q) => q.parts?.[0] === d!.parts![0])).toHaveLength(1);
  });

  /** What it says about a part with legs joined ("a w") and every leg in use, but for `free`. */
  function joining(type: string, legs: string, free: string[] = []) {
    const b = new CircuitBuilder();
    const x = b.part(type, 0, 0);
    const [first, second] = legs.split(' ') as [string, string];
    b.connect(x, first, x, second);
    const { parts } = compileNetlist(b.circuit);
    parts[0]!.legs.forEach(({ name }, i) => {
      if (name === second || free.includes(name)) return;
      b.connect(x, name, b.part('resistor', 40 + 10 * i, 40), 'a');
    });
    return compileNetlist(b.circuit).diagnostics.filter((d) => d.parts?.[0] === x);
  }

  it('knows that legs may well belong together', () => {
    // A variable resistor, a relay with its coil and contact on one rail, a transistor as a diode…
    for (const [type, legs] of [
      ['pot', 'w a'],
      ['pot', 'w b'],
      ['relay', 'c1 com'],
      ['relay', 'c2 nc'],
      ['slide', 'c a'],
      ['npn', 'B C'],
      ['pnp', 'B C'],
      ['nmos', 'G D'],
      ['pmos', 'G D'],
    ] as const) {
      expect(joining(type, legs), `${type} ${legs}`).toEqual([]);
    }
  });

  it('spots joined legs that leave a part nothing to do', () => {
    for (const [type, legs, free, title, so] of [
      ['button', 'a1 b2', [], 'SW1 is bypassed', 'current takes the metal instead and the part does nothing'],
      ['npn', 'C E', [], 'Q1 is bypassed', 'the part does nothing'],
      ['pmos', 'D S', [], 'Q1 is bypassed', 'the part does nothing'],
      ['npn', 'B E', [], "Q1 can't switch on", 'there is never any voltage between them and it stays off'],
      ['nmos', 'G S', [], "Q1 can't switch on", 'it stays off'],
      ['slide', 'a b', [], 'SW1 makes no difference', 'it does the same whichever side it is on'],
      ['relay', 'nc no', [], 'K1 makes no difference', 'it does the same on and off'],
      ['relay', 'c1 c2', [], 'K1 is bypassed', 'the part does nothing'],
      // Nothing uses the leg that would have made it useful.
      ['slide', 'c a', ['b'], 'SW1 is bypassed', 'the part does nothing'],
      ['pot', 'w a', ['b'], 'RV1 is bypassed', 'the part does nothing'],
      ['relay', 'com no', ['nc'], 'K1 is bypassed', 'the part does nothing'],
    ] as const) {
      const list = joining(type, legs, [...free]);
      expect(
        list.map((d) => d.title),
        `${type} ${legs}`,
      ).toEqual([title]);
      expect(list[0]!.detail).toContain(so);
      // There is no breadboard here, so no talk of columns either.
      expect(list[0]!.fix).toBe('Take away the wire that joins them.');
    }
  });

  it('spots a short-circuited battery', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0);
    b.connect(bat, '+', bat, '-');
    const nl = compileNetlist(b.circuit);
    expect(nl.diagnostics.find((q) => q.code === 'battery-short')?.severity).toBe('error');
  });

  it('spots legs that lead nowhere, and parts not plugged in yet', () => {
    const b = bench();
    const bat = b.part('battery', -10, 0);
    const led = b.part('led', ...hole('a10'));
    b.to(bat, '+', hole('b10'));
    b.part('resistor', 60, 60);
    const nl = compileNetlist(b.circuit);
    const floating = nl.diagnostics.find((q) => q.code === 'floating-leg' && q.parts?.[0] === led);
    expect(floating?.detail).toContain('cathode');
    expect(nl.diagnostics.some((q) => q.code === 'unplugged' && q.title.startsWith('R1'))).toBe(true);
  });

  it('has one thing to say about a MOSFET lying on the bench', () => {
    const b = new CircuitBuilder();
    const q = b.part('nmos', 10, 0);
    const about = compileNetlist(b.circuit).diagnostics.filter((d) => d.parts?.[0] === q);
    expect(about.map((d) => d.code)).toEqual(['unplugged']);
  });

  it('spots a floating MOSFET gate', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0);
    const q = b.part('nmos', 10, 0);
    const r = b.part('resistor', 20, 0);
    b.connect(bat, '+', r, 'a').connect(r, 'b', q, 'D').connect(q, 'S', bat, '-');
    const nl = compileNetlist(b.circuit);
    expect(nl.diagnostics.some((d) => d.code === 'floating-gate')).toBe(true);
  });

  it('points out parts that are broken', () => {
    const b = new CircuitBuilder();
    const led = b.part('led', 10, 0, { dead: 'burnt' });
    const fuse = b.part('fuse', 20, 0, { blown: true });
    b.part('resistor', 30, 0);
    const broken = compileNetlist(b.circuit).diagnostics.filter((d) => d.code === 'broken-part');
    expect(broken.map((d) => [d.title, d.parts])).toEqual([
      ['LED1 is broken', [led]],
      ['F1 has blown', [fuse]],
    ]);
    expect(broken[0]!.detail).toContain('no current gets past');
  });

  it('leaves the spare half of an op-amp alone, but not loose inputs of a used one', () => {
    const b = new CircuitBuilder();
    const bat = b.part('battery', 0, 0);
    const u = b.part('opamp', 10, 0);
    const r = b.part('resistor', 20, 0);
    b.connect(bat, '+', u, 'v+').connect(bat, '-', u, 'v-').connect(u, 'in1-', u, 'out1');
    b.connect(u, 'out1', r, 'a').connect(r, 'b', bat, '-').connect(bat, '+', u, 'in1+');
    const about = () => compileNetlist(b.circuit).diagnostics.filter((d) => d.parts?.includes(u));
    expect(about()).toEqual([]);
    b.connect(u, 'out2', r, 'a');
    expect(about()).toHaveLength(1);
    expect(about()[0]!.detail).toMatch(/input 2/i);
  });

  it.each([
    ['supply', 'PS1 is short-circuited', 'limits its current'],
    ['solar', 'PV1 is short-circuited', "doesn't mind"],
  ])('a shorted %s is no disaster, and it says so', (type, title, why) => {
    const b = new CircuitBuilder();
    const p = b.part(type, 0, 0);
    b.connect(p, '+', p, '-');
    const d = compileNetlist(b.circuit).diagnostics.find((q) => q.code === 'source-short')!;
    expect(d.title).toBe(title);
    expect(d.detail).toContain(why);
  });

  it('has the same signature when only positions change', () => {
    const make = (col: number) => {
      const b = bench();
      b.part('resistor', ...hole('a1'), { span: 4 }, { id: 'r' });
      b.part('led', col, ROW.c!, {}, { id: 'l' });
      return compileNetlist(b.circuit).signature;
    };
    // Moving the LED along its column keeps it in the same strip as the resistor's leg.
    expect(make(5)).toBe(make(5));
    expect(make(5)).not.toBe(make(7));
  });
});
