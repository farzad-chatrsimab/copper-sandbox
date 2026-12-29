import { describe, expect, it } from 'vitest';
import { emptyBench, firstCircuit } from '../../../src/circuits/starters';
import {
  CircuitBuilder,
  compileNetlist,
  legsOf,
  type Circuit,
  type PartInstance,
  type Props,
  type Pt,
} from '../../../src/engine';
import { Simulator } from '../../../src/engine/sim/simulator';
import { Camera, nearestStep, ZOOM_STEPS } from '../../../src/ui/bench/camera';
import {
  changedParts,
  moveSet,
  pasteItems,
  pickItems,
  simplifyPath,
  transformed,
  translate,
  turnAbout,
} from '../../../src/ui/bench/edits';
import { describePoint, Scene } from '../../../src/ui/bench/scene';
import {
  AddItems,
  ChangeItems,
  cloneItems,
  clonePart,
  History,
  placeItems,
  RemoveItems,
  RenameCircuit,
} from '../../../src/ui/state/commands';
import { decodeCircuit, encodeCircuit, shareLink } from '../../../src/ui/state/share';

const part = (c: Circuit, id: string) => c.parts.find((p) => p.id === id)!;

/** A board with a resistor in it, a resistor off the board, and a few wires. */
function bench() {
  const b = new CircuitBuilder('Test');
  const bb = b.part('breadboard', 0, 0, { size: 'half' });
  const inBoard = b.part('resistor', 10, 5, { span: 4 }); // c10–c14
  const loose = b.part('resistor', 40, 5, { span: 4 }); // on the bench: (40,5)–(44,5)
  const onBoard = b.wire([10, 3], [10, 0], 11); // a10 → top + rail
  const toLoose = b.wire([14, 4], [40, 5], 9); // b14 → the loose resistor's first leg
  const elsewhere = b.wire([50, 0], [50, 4], 9); // nowhere near anything
  return { c: b.circuit, bb, inBoard, loose, onBoard, toLoose, elsewhere };
}

describe('history', () => {
  it('undoes and redoes adding, changing and removing', () => {
    const { c, loose } = bench();
    const h = new History();
    const before = JSON.stringify(c);

    const moved = { ...clonePart(part(c, loose)), x: 41 };
    h.run(
      c,
      new ChangeItems('Move', pickItems(c, { parts: [loose] }), { parts: [moved], wires: [], notes: [] }),
    );
    expect(part(c, loose).x).toBe(41);
    h.run(c, new RemoveItems('Delete', c, { parts: [loose] }));
    expect(c.parts.some((p) => p.id === loose)).toBe(false);
    expect(h.undoLabel).toBe('Delete');

    h.undo(c);
    expect(part(c, loose).x).toBe(41);
    h.undo(c);
    expect(JSON.stringify(c)).toBe(before);
    expect(h.undoLabel).toBeNull();
    expect(h.redoLabel).toBe('Move');

    h.redo(c);
    h.redo(c);
    expect(c.parts.some((p) => p.id === loose)).toBe(false);
  });

  it('puts removed items back in their old drawing order', () => {
    const { c, inBoard } = bench();
    const order = c.parts.map((p) => p.id);
    const h = new History();
    h.run(c, new RemoveItems('Delete', c, { parts: [inBoard] }));
    h.undo(c);
    expect(c.parts.map((p) => p.id)).toEqual(order);
  });

  it('merges quick edits with the same key into one step, but not after a seal', () => {
    const { c, loose } = bench();
    const h = new History();
    const nudge = (x: number, t: number) => {
      const next = { ...clonePart(part(c, loose)), x };
      h.run(
        c,
        new ChangeItems(
          'Nudge',
          pickItems(c, { parts: [loose] }),
          { parts: [next], wires: [], notes: [] },
          'nudge',
        ),
        t,
      );
    };
    nudge(41, 0);
    nudge(42, 100);
    nudge(43, 200);
    h.undo(c);
    expect(part(c, loose).x).toBe(40);
    expect(h.undoLabel).toBeNull();

    h.redo(c);
    h.seal();
    nudge(44, 300);
    h.undo(c);
    expect(part(c, loose).x).toBe(43);
  });

  it('renames and adds', () => {
    const c = emptyBench();
    const h = new History();
    h.run(c, new RenameCircuit(c.name, 'Blinker'));
    expect(c.name).toBe('Blinker');
    const n = c.parts.length;
    const extra = { id: 'p99', type: 'resistor', x: 60, y: 60, rot: 0 as const, props: {} };
    h.run(c, new AddItems('Place resistor', { parts: [extra], wires: [], notes: [] }));
    expect(c.parts).toHaveLength(n + 1);
    h.undo(c);
    h.undo(c);
    expect(c.parts).toHaveLength(n);
    expect(c.name).toBe('My circuit');
  });
});

describe('editing a circuit that changes by itself', () => {
  /** What the simulation does behind the editor's back: a part burns out, a switch flips. */
  const happens = (c: Circuit, id: string, props: Props) => {
    part(c, id).props = { ...part(c, id).props, ...props };
  };
  const change = (c: Circuit, id: string, to: Partial<PartInstance>, key: string | null = null) =>
    new ChangeItems(
      'Change',
      pickItems(c, { parts: [id] }),
      { parts: [{ ...clonePart(part(c, id)), ...to }], wires: [], notes: [] },
      key,
    );
  const setOhms = (c: Circuit, id: string, ohms: number, key: string | null = null) =>
    change(c, id, { props: { ...part(c, id).props, ohms } }, key);

  it('undoing a move does not mend a part that burned out since', () => {
    const { c, loose } = bench();
    const h = new History();
    h.run(c, change(c, loose, { x: 41 }));
    happens(c, loose, { dead: 'burnt' });
    h.undo(c);
    expect(part(c, loose)).toMatchObject({ x: 40, props: { dead: 'burnt' } });
    h.redo(c);
    expect(part(c, loose)).toMatchObject({ x: 41, props: { dead: 'burnt' } });
  });

  it('undoing a new value does not burn a part again that was replaced since', () => {
    const { c, loose } = bench();
    const h = new History();
    happens(c, loose, { ohms: 100, dead: 'burnt' });
    h.run(c, setOhms(c, loose, 220));
    happens(c, loose, { dead: '' });
    h.undo(c);
    expect(part(c, loose).props).toMatchObject({ ohms: 100, dead: '' });
  });

  it('replacing a part can be undone and redone', () => {
    const { c, loose } = bench();
    const h = new History();
    happens(c, loose, { ohms: 10, dead: 'burnt' });
    const fix = changedParts(c, [{ part: loose, props: { ohms: 390 } }])!;
    h.run(c, new ChangeItems('Fix', fix.before, fix.after));
    expect(part(c, loose).props).toMatchObject({ ohms: 390, dead: '' });
    h.undo(c);
    expect(part(c, loose).props).toMatchObject({ ohms: 10, dead: 'burnt' });
    h.redo(c);
    expect(part(c, loose).props).toMatchObject({ ohms: 390, dead: '' });
  });

  it('a part that burns while its value is typed in stays burnt through undo', () => {
    const { c, loose } = bench();
    const h = new History();
    happens(c, loose, { ohms: 470 });
    h.run(c, setOhms(c, loose, 1, 'ohms'), 0);
    happens(c, loose, { dead: 'burnt' });
    h.run(c, setOhms(c, loose, 10, 'ohms'), 100);
    expect(part(c, loose).props).toMatchObject({ ohms: 10, dead: 'burnt' });
    h.undo(c);
    expect(h.undoLabel).toBeNull();
    expect(part(c, loose).props).toMatchObject({ ohms: 470, dead: 'burnt' });
    h.redo(c);
    expect(part(c, loose).props).toMatchObject({ ohms: 10, dead: 'burnt' });
  });

  it('dragging moves a part and nothing else, also when it burns in mid-drag', () => {
    const { c, loose } = bench();
    const start = cloneItems(pickItems(c, { parts: [loose] }));
    happens(c, loose, { dead: 'burnt' });
    placeItems(c, { ...start, parts: [{ ...start.parts[0]!, x: 45, rot: 1 }] });
    expect(part(c, loose)).toMatchObject({ x: 45, rot: 1, props: { dead: 'burnt' } });
    // Escape puts it back where it was, still burnt.
    placeItems(c, start);
    expect(part(c, loose)).toMatchObject({ x: 40, rot: 0, props: { dead: 'burnt' } });
  });

  it('parts that come back through undo or redo are the way they were when they left', () => {
    const { c, loose } = bench();
    const h = new History();
    const added = { ...clonePart(part(c, loose)), id: 'p99', x: 60 };
    h.run(c, new AddItems('Place resistor', { parts: [added], wires: [], notes: [] }));
    happens(c, 'p99', { dead: 'burnt' });
    h.undo(c);
    h.redo(c);
    expect(part(c, 'p99').props.dead).toBe('burnt');

    const remove = new RemoveItems('Delete', c, { parts: [loose] });
    happens(c, loose, { dead: 'burnt' });
    h.run(c, remove);
    h.undo(c);
    expect(part(c, loose).props.dead).toBe('burnt');
  });

  it('a copy of a broken part is a new part, and works', () => {
    const { c, loose, inBoard } = bench();
    happens(c, loose, { ohms: 33, dead: 'burnt' });
    const copy = pasteItems(c, pickItems(c, { parts: [loose, inBoard] }), 0, 10);
    expect(copy.parts.map((p) => p.props.dead || 'fine')).toEqual(['fine', 'fine']);
    expect(copy.parts.some((p) => p.props.ohms === 33)).toBe(true);
    expect(part(c, loose).props.dead).toBe('burnt');
  });
});

describe('moving things', () => {
  it('moving a breadboard carries its parts and the wire ends in its holes', () => {
    const { c, bb, inBoard, loose, onBoard, toLoose, elsewhere } = bench();
    const set = moveSet(c, { parts: [bb] });
    expect(set.parts).toEqual(new Set([bb, inBoard]));
    expect(set.ends.get(onBoard)).toEqual({ a: true, b: true });
    expect(set.ends.get(toLoose)).toEqual({ a: true, b: false });
    expect(set.ends.has(elsewhere)).toBe(false);
    expect(set.parts.has(loose)).toBe(false);
  });

  it('moving a part drags the wire ends clipped onto its free legs, not ends in board holes', () => {
    const { c, inBoard, loose, toLoose } = bench();
    const set = moveSet(c, { parts: [loose] });
    expect(set.ends.get(toLoose)).toEqual({ a: false, b: true });
    // The plugged-in resistor shares its strip with toLoose's end, but that end is in a hole.
    expect(moveSet(c, { parts: [inBoard] }).ends.size).toBe(0);
  });

  it('a wire with one end moving keeps its bends; one moving whole keeps its shape', () => {
    const b = new CircuitBuilder();
    const w = b.wire([0, 0], [4, 4], 9, [[0, 4]]);
    const c = b.circuit;
    const stretch = transformed(
      c,
      { parts: new Set(), notes: new Set(), ends: new Map([[w, { a: false, b: true }]]) },
      translate(2, 0),
    );
    expect(stretch.after.wires[0]!.b).toEqual([6, 4]);
    expect(stretch.after.wires[0]!.path).toEqual([[0, 4]]);
    const whole = transformed(c, moveSet(c, { wires: [w] }), translate(2, 0));
    expect(whole.after.wires[0]!.a).toEqual([2, 0]);
    expect(whole.after.wires[0]!.path).toEqual([[2, 4]]);
  });

  it('a quarter turn four times is no turn at all', () => {
    const t = turnAbout(3, 2, 1);
    let p: Pt = [7, -1];
    for (let i = 0; i < 4; i++) p = t.map(p);
    expect(p).toEqual([7, -1]);
    expect(turnAbout(3, 2, -1).map(t.map([7, -1]))).toEqual([7, -1]);
    // Clockwise on screen (y grows downwards): right of the pivot goes below it.
    expect(t.map([4, 2])).toEqual([3, 3]);
  });

  it('turning a part adds to its rotation and moves its legs with it', () => {
    const { c, loose } = bench();
    const { after } = transformed(c, moveSet(c, { parts: [loose] }), turnAbout(40, 5, 1));
    const p = after.parts.find((q) => q.id === loose)!;
    expect(p.rot).toBe(1);
    const legs = legsOf(p).map((l) => [l.x, l.y]);
    expect(legs).toEqual([
      [40, 5],
      [40, 9],
    ]);
  });
});

describe('wires and pasting', () => {
  it('drops repeated points and points on a straight run', () => {
    expect(
      simplifyPath(
        [0, 0],
        [
          [0, 2],
          [0, 2],
          [0, 4],
          [3, 4],
        ],
        [3, 4],
      ),
    ).toEqual([[0, 4]]);
    // Doubling back is a real bend.
    expect(simplifyPath([0, 0], [[0, 3]], [0, 1])).toEqual([[0, 3]]);
  });

  it('pastes with fresh ids and labels', () => {
    const { c, loose, toLoose } = bench();
    const copy = pasteItems(c, pickItems(c, { parts: [loose], wires: [toLoose] }), 2, 3);
    const ids = new Set([...c.parts.map((p) => p.id), ...c.wires.map((w) => w.id)]);
    expect(copy.parts[0]!.id).not.toBe(loose);
    expect(ids.has(copy.parts[0]!.id)).toBe(false);
    expect(ids.has(copy.wires[0]!.id)).toBe(false);
    expect(copy.parts[0]!.label).toBe('R3');
    expect([copy.parts[0]!.x, copy.parts[0]!.y]).toEqual([42, 8]);
    expect(copy.wires[0]!.b).toEqual([42, 8]);
  });
});

describe('the scene', () => {
  it('finds holes, strips and what a point is', () => {
    const { c } = bench();
    const scene = new Scene(c);
    const hole = scene.hole(10, 5)!;
    expect(hole).toBeDefined();
    expect(scene.strips.get(hole.strip)).toHaveLength(5);
    expect(describePoint(scene, 10, 5)).toContain('c10');
    expect(describePoint(scene, 10, 0)).toContain('+');
    expect(describePoint(scene, 70, 70)).toBe('the bench');
  });

  it('picks a wire end before the part or hole under it', () => {
    const { c, toLoose } = bench();
    const scene = new Scene(c);
    const pick = scene.pick(40, 5, 0.3);
    expect(pick).toMatchObject({ kind: 'end', wire: toLoose, end: 'b' });
    expect(scene.pick(12, 5, 0.3)).toMatchObject({ kind: 'part' });
    expect(scene.pick(20, 12, 0.3)).toMatchObject({ kind: 'hole' });
    expect(scene.pick(80, 80, 0.3)).toEqual({ kind: 'none' });
  });
});

describe('the camera', () => {
  it('converts between bench and screen both ways', () => {
    const cam = new Camera();
    cam.x = -3;
    cam.y = 7;
    const s = cam.toScreen(5, 9);
    const w = cam.toWorld(s.x, s.y);
    expect(w.x).toBeCloseTo(5);
    expect(w.y).toBeCloseTo(9);
  });

  it('keeps the point under the pointer still when zooming', () => {
    const cam = new Camera();
    const before = cam.toWorld(300, 200);
    cam.step(1, 300, 200);
    const after = cam.toWorld(300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(ZOOM_STEPS[nearestStep(cam.zoom)]).toBe(cam.zoom);
  });

  it('fits a rectangle in view', () => {
    const cam = new Camera();
    cam.fit({ x: 0, y: 0, w: 32, h: 18 }, 1000, 600);
    const view = cam.viewRect(1000, 600);
    expect(view.x).toBeLessThanOrEqual(0);
    expect(view.y).toBeLessThanOrEqual(0);
    expect(view.x + view.w).toBeGreaterThanOrEqual(32);
    expect(view.y + view.h).toBeGreaterThanOrEqual(18);
  });
});

describe('share links', () => {
  it('round-trips a circuit through a link', () => {
    const c = firstCircuit();
    const link = shareLink(c, 'https://example.com/copper-sandbox/');
    expect(link.startsWith('https://example.com/copper-sandbox/#/sandbox?build=')).toBe(true);
    const back = decodeCircuit(encodeCircuit(c))!;
    expect(back.problems).toEqual([]);
    expect(back.circuit.parts.map((p) => [p.type, p.x, p.y, p.rot])).toEqual(
      c.parts.map((p) => [p.type, p.x, p.y, p.rot]),
    );
    expect(back.circuit.wires).toHaveLength(c.wires.length);
  });

  it('turns away broken links', () => {
    expect(decodeCircuit('not a circuit at all')).toBeNull();
    expect(decodeCircuit('')).toBeNull();
  });
});

describe('starter circuits', () => {
  it('the first circuit is wired correctly and lights its LED', () => {
    const c = firstCircuit();
    const nl = compileNetlist(c);
    expect(nl.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const sim = new Simulator(nl);
    expect(sim.dcOp()).toBe(true);
    const led = c.parts.find((p) => p.type === 'led')!;
    const i = Math.abs(sim.legCurrent(led.id, 'a'));
    // (9 V − ~1.9 V) / 470 Ω ≈ 15 mA, a little less with the battery's own resistance.
    expect(i).toBeGreaterThan(0.012);
    expect(i).toBeLessThan(0.017);
  });

  it('the empty bench has a board and a battery and nothing wired', () => {
    const c = emptyBench();
    expect(c.parts.map((p) => p.type).sort()).toEqual(['battery', 'breadboard']);
    expect(c.wires).toEqual([]);
  });
});
