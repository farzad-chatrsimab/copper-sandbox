import { describe, expect, it } from 'vitest';
import { CircuitBuilder, compileNetlist, type Diagnostic } from '../../../src/engine';
import { changedParts } from '../../../src/ui/bench/edits';
import { keepUnits, timeText } from '../../../src/ui/describe';
import { badgesOf, canFix, problemList, type Findings } from '../../../src/ui/problems';

const note = (code: string, severity: Diagnostic['severity'], parts: string[] = []): Diagnostic => ({
  code,
  severity,
  title: code,
  detail: '',
  parts,
});

/** Two resistors and an LED that may be broken, with what checking the wiring says about them. */
function findings(dead = ''): Findings & { r1: string; r2: string; led: string } {
  const b = new CircuitBuilder();
  const r1 = b.part('resistor', 0, 0);
  const r2 = b.part('resistor', 10, 0);
  const led = b.part('led', 20, 0, { dead });
  const wiring = compileNetlist(b.circuit).diagnostics;
  return { parts: b.circuit.parts, broken: new Map(), running: [], wiring, r1, r2, led };
}

describe('the list of problems', () => {
  it('has the worst first and leaves what is equally bad in the order it came', () => {
    const f = findings('burnt');
    const list = problemList({
      ...f,
      wiring: [note('loose', 'info', [f.r1]), note('short', 'error')],
      running: [note('hot', 'warning', [f.r1]), note('hot', 'warning', [f.r2])],
      broken: new Map([[f.led, note('burned', 'error', [f.led])]]),
    });
    expect(list.map((d) => [d.code, d.parts?.[0]])).toEqual([
      ['burned', f.led],
      ['short', undefined],
      ['hot', f.r1],
      ['hot', f.r2],
      ['loose', f.r1],
    ]);
  });

  it('explains why a part broke for as long as it is broken', () => {
    const why = (f: Findings & { led: string }) => ({
      ...f,
      broken: new Map([[f.led, note('burned', 'error', [f.led])]]),
    });
    const about = (f: Findings & { led: string }) =>
      problemList(f).filter((d) => d.severity !== 'info' && d.parts?.includes(f.led));

    // Knowing why it burned, there is no need to add that it is broken.
    const burnt = why(findings('burnt'));
    expect(about(burnt)).toMatchObject([{ code: 'burned', broken: burnt.led }]);
    // Replaced (or rewound to before it happened): nothing left to say.
    expect(about(why(findings()))).toEqual([]);
    // After a reload nobody remembers why, but it is still broken and can be replaced.
    const forgotten = findings('burnt');
    expect(about(forgotten)).toMatchObject([{ code: 'broken-part', broken: forgotten.led }]);
  });

  it('does not wait for the wiring check to notice that a part was replaced', () => {
    const before = findings('burnt');
    const list = problemList({ ...findings(), wiring: before.wiring });
    expect(list.some((d) => d.code === 'broken-part')).toBe(false);
  });

  it('drops what was said about a part that is gone', () => {
    const f = findings();
    const running = [note('hot', 'warning', ['p99']), note('hot', 'warning', [f.r1])];
    expect(problemList({ ...f, wiring: [], running }).map((d) => d.parts)).toEqual([[f.r1]]);
  });

  it('gives every problem a key of its own that stays the same', () => {
    const f = findings();
    const running = [note('hot', 'warning', [f.r1]), note('hot', 'warning', [f.r1]), note('drain', 'error')];
    const keys = (g: Findings) => problemList(g).map((d) => d.key);
    const now = keys({ ...f, running });
    expect(new Set(now).size).toBe(now.length);
    // Another problem on top doesn't make the others look new.
    const more = keys({ ...f, running: [...running, note('hot', 'error', [f.r2])] });
    expect(more).toEqual(expect.arrayContaining(now));
  });

  it('puts the worst of a part on its badge, and none for a friendly note', () => {
    const f = findings();
    const list = problemList({
      ...f,
      wiring: [note('loose', 'info', [f.r2])],
      running: [note('hot', 'warning', [f.r1, f.led]), note('drain', 'error', [f.r1])],
    });
    expect(Object.fromEntries(badgesOf(list))).toEqual({ [f.r1]: 'error', [f.led]: 'warning' });
  });
});

describe('carrying out a fix', () => {
  it('changes the value and replaces what is broken in one go', () => {
    const b = new CircuitBuilder();
    const r = b.part('resistor', 0, 0, { ohms: 10 });
    const led = b.part('led', 10, 0, { dead: 'burnt' });
    const fuse = b.part('fuse', 20, 0, { amps: 0.5, blown: true });
    const { before, after } = changedParts(b.circuit, [
      { part: r, props: { ohms: 390 } },
      { part: led },
      { part: fuse, props: { amps: 1 } },
    ])!;
    expect(before.parts.map((p) => p.id)).toEqual([r, led, fuse]);
    expect(after.parts[0]!.props.ohms).toBe(390);
    expect(after.parts[1]!.props.dead).toBe('');
    expect(after.parts[2]!.props).toMatchObject({ amps: 1, blown: false });
    // The circuit itself is left to the command that carries it out.
    expect(b.circuit.parts[0]!.props.ohms).toBe(10);
  });

  it('turns a part round so that its legs trade places', () => {
    const b = new CircuitBuilder();
    const led = b.part('led', 5, 7);
    const { after } = changedParts(b.circuit, [{ part: led, flip: true }])!;
    expect(after.parts[0]).toMatchObject({ x: 6, y: 7, rot: 2 });
  });

  it('notices when there is nothing left to do, or nothing left to do it to', () => {
    const b = new CircuitBuilder();
    const r = b.part('resistor', 0, 0, { ohms: 390 });
    expect(changedParts(b.circuit, [{ part: r, props: { ohms: 390 } }])).toBeNull();
    expect(changedParts(b.circuit, [{ part: 'p99', props: { ohms: 390 } }])).toBeNull();

    const change = (part: string) => ({ kind: 'change' as const, label: 'Fix', changes: [{ part }] });
    expect(canFix(change(r), b.circuit.parts)).toBe(true);
    expect(canFix(change('p99'), b.circuit.parts)).toBe(false);
    expect(canFix({ kind: 'place', label: 'Get one', type: 'resistor', props: {} }, [])).toBe(true);
  });
});

describe('wording', () => {
  it('tells moments apart, from microseconds to minutes', () => {
    expect(timeText(0.0402)).toBe('40.2 ms');
    expect(timeText(5.4)).toBe('5.4 s');
    expect(timeText(123.5)).toBe('2 min 3.5 s');
    // Rounding carries over instead of counting to sixty.
    expect(timeText(59.99)).toBe('1 min 0.0 s');
    expect(timeText(119.97)).toBe('2 min 0.0 s');
  });

  it('keeps a number and its unit on one line', () => {
    const show = (s: string) => keepUnits(s).replaceAll('\u00a0', '_');
    expect(show('Change R1 to 390 Ω, and 20 mA is fine')).toBe('Change R1 to 390_Ω, and 20_mA is fine');
    expect(show('7.1 V ÷ 20 mA = 355 Ω at 85 °C or ½ W')).toBe('7.1_V ÷ 20_mA = 355_Ω at 85_°C or ½_W');
    // Not every word that starts like a unit is one.
    expect(show('1 Volt, 3 seconds, 2 Zeners, 5 ways')).toBe('1 Volt, 3 seconds, 2 Zeners, 5 ways');
  });
});
