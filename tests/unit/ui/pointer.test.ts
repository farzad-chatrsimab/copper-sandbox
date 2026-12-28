import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyBench, firstCircuit } from '../../../src/circuits/starters';
import {
  CircuitBuilder,
  legsOf,
  PART_DEFS,
  PART_TYPES,
  resolveProps,
  type Circuit,
  type Pt,
} from '../../../src/engine';
import { BenchController, type ControllerHooks } from '../../../src/ui/bench/controller.svelte';
import { Scene } from '../../../src/ui/bench/scene';
import { doc } from '../../../src/ui/state/doc.svelte';
import { sim } from '../../../src/ui/state/sim.svelte';

let ctl: BenchController;

/** Where a point of the bench is on the screen, or a little next to it (cells). */
const at = (x: number, y: number): [number, number] => {
  const p = ctl.camera.toScreen(x, y);
  return [p.x, p.y];
};

/** A mouse, or one of the fingers of a hand. */
class Pointer {
  private spot: [number, number] = [0, 0];

  constructor(
    private readonly pointerType: 'mouse' | 'touch',
    private readonly pointerId = 1,
  ) {}

  private get event(): PointerEvent {
    const { pointerType, pointerId, spot } = this;
    const [clientX, clientY] = spot;
    return { pointerType, pointerId, clientX, clientY, button: 0, detail: 0 } as unknown as PointerEvent;
  }

  down(...spot: [number, number]): this {
    this.spot = spot;
    ctl.pointerDown(this.event);
    return this;
  }

  /** In small steps, as it is in life. */
  move(...to: [number, number]): this {
    const from = this.spot;
    for (let k = 1; k <= 8; k++) {
      this.spot = [from[0] + ((to[0] - from[0]) * k) / 8, from[1] + ((to[1] - from[1]) * k) / 8];
      ctl.pointerMove(this.event);
    }
    return this;
  }

  up(): this {
    ctl.pointerUp(this.event);
    // A finger that is lifted isn't over the bench any more.
    if (this.pointerType === 'touch') ctl.pointerLeave();
    return this;
  }

  tap(...spot: [number, number]): this {
    this.down(...spot).up();
    ctl.clicked();
    return this;
  }
}

const parts = () => doc.circuit.parts.filter((p) => p.type !== 'breadboard' && p.type !== 'battery');
const wires = () => doc.circuit.wires.map((w) => [w.a, w.b]);
const holeOf = (p: Pt) => doc.scene.hole(p[0], p[1])?.name;
/** The holes that the legs of the only part are in. */
const holes = () => legsOf(parts()[0]!).map((l) => holeOf([l.x, l.y]));
const board = () => doc.circuit.parts.find((p) => p.type === 'breadboard')!;
/** The hole of that name, on the bench. */
const spot = (name: string): Pt => {
  const h = [...doc.scene.holes.values()].find((q) => q.name === name)!;
  return [h.x, h.y];
};

function begin(circuit: Circuit, hooks?: ControllerHooks): void {
  doc.load(circuit);
  ctl = new BenchController(hooks);
  ctl.resize(800, 600);
  ctl.camera.zoom = 24;
  ctl.camera.centerOn(12, 8, 800, 600);
}

beforeEach(() => begin(emptyBench()));
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a finger on the bench', () => {
  const finger = new Pointer('touch');
  const [one, two] = [new Pointer('touch', 1), new Pointer('touch', 2)];

  /** Two fingers go apart, and are lifted one after the other. */
  function pinch(cx = 400, cy = 300): void {
    one.down(cx - 30, cy);
    two.down(cx + 30, cy);
    one.move(cx - 60, cy);
    two.move(cx + 60, cy);
    one.up();
    two.move(cx + 90, cy + 20).up();
  }

  it('shows where a part goes, and puts it down when it is lifted', () => {
    ctl.beginPlace('resistor');
    finger.down(...at(10, 4));
    expect(parts()).toHaveLength(0);
    expect(ctl.overlay.ghost?.parts).toHaveLength(1);
    finger.move(...at(12, 5)).up();
    expect(holes()).toEqual(['c10', 'c14']);
    expect(ctl.overlay.ghost).toBeNull();
    expect(ctl.placing).toBe(false);
    // What it says stays there, though the finger is gone.
    expect(ctl.status).toMatch(/^R1.*Drag it to move it\.$/);
  });

  it('puts nothing down outside the bench', () => {
    ctl.beginPlace('resistor');
    finger
      .down(...at(12, 5))
      .move(400, -20)
      .up();
    expect(parts()).toHaveLength(0);
    expect(ctl.placing).toBe(false);
    expect(ctl.overlay.ghost).toBeNull();
  });

  it('leaves what waits to be put down alone while two of them pinch', () => {
    ctl.beginPlace('led');
    pinch();
    expect(ctl.camera.zoom).toBeGreaterThan(30);
    expect(parts()).toHaveLength(0);
    expect(ctl.placing).toBe(true);
    expect(ctl.overlay.ghost).toBeNull();
    finger.tap(...at(12, 5));
    expect(parts()).toHaveLength(1);
  });

  it('draws a wire in one go or with two taps, also with a pinch in between', () => {
    finger
      .down(...at(...spot('a3')))
      .move(...at(...spot('a8')))
      .up();
    expect(wires()).toEqual([[spot('a3'), spot('a8')]]);

    finger.tap(...at(...spot('b10')));
    expect(ctl.wiring).toBe(true);
    pinch();
    expect(ctl.wiring).toBe(true);
    expect(wires()).toHaveLength(1);
    finger.tap(...at(...spot('b14')));
    expect(wires()[1]).toEqual([spot('b10'), spot('b14')]);
    expect(ctl.wiring).toBe(false);
  });

  it('gives a wire up that only began because the second finger came late', () => {
    one.down(...at(...spot('a3'))).move(...at(...spot('a5')));
    expect(ctl.wiring).toBe(true);
    two.down(700, 500).move(720, 540).up();
    one.up();
    expect(ctl.wiring).toBe(false);
    expect(ctl.overlay.wire).toBeNull();
    expect(wires()).toHaveLength(0);
  });

  it('need not hit the very middle of a hole', () => {
    const [x, y] = spot('c12');
    for (const [dx, dy] of [
      [0.45, 0.45],
      [-0.45, 0.4],
      [0.4, -0.45],
    ] as const) {
      finger.tap(...at(x + dx, y + dy));
      expect(ctl.wiring, `${dx}, ${dy}`).toBe(true);
      expect(holeOf(ctl.overlay.wire!.pts[0]!)).toBe('c12');
      // (The same hole once more gives it up again.)
      finger.tap(...at(x, y));
      expect(ctl.wiring).toBe(false);
    }
  });

  it('moves the picture when it strokes over the board, and the board once that is selected', () => {
    const groove: [number, number] = [12, 8.5];
    const [x, y] = at(0, 0);
    finger
      .down(...at(...groove))
      .move(500, 400)
      .up();
    expect([board().x, board().y]).toEqual([0, 0]);
    expect(at(0, 0)).not.toEqual([x, y]);

    finger.tap(...at(...groove));
    expect([...doc.selection.parts]).toEqual([board().id]);
    finger
      .down(...at(...groove))
      .move(...at(groove[0] + 3, groove[1] + 2))
      .up();
    expect([board().x, board().y]).toEqual([3, 2]);
  });

  it('does not begin a wire at some hole or other when the holes are tiny', () => {
    ctl.camera.zoom = 8;
    ctl.camera.centerOn(12, 8, 800, 600);
    finger.tap(...at(...spot('c12')));
    expect(ctl.wiring).toBe(false);
    expect([...doc.selection.parts]).toEqual([board().id]);
    expect(ctl.status).toMatch(/two fingers/);
    doc.clearSelection();
    finger
      .down(...at(...spot('c12')))
      .move(500, 400)
      .up();
    expect(wires()).toHaveLength(0);
    expect([board().x, board().y]).toEqual([0, 0]);
  });

  it('lets go of a push button when a second one comes', () => {
    const b = new CircuitBuilder('Button');
    b.part('button', 6, 6, {}, { id: 's' });
    begin(b.circuit);
    const press = vi.spyOn(sim, 'press').mockImplementation(() => {});
    vi.spyOn(sim, 'powered', 'get').mockReturnValue(true);
    one.down(...at(7, 7.5));
    expect(press).toHaveBeenLastCalledWith('s', true);
    two.down(700, 500);
    expect(press).toHaveBeenLastCalledWith('s', false);
    two.up();
    one.up();
  });

  describe('that taps', () => {
    const hooks = { inspect: vi.fn(), editNote: vi.fn() };
    const led: [number, number] = [5.5, 5.6];
    /** In the middle of the wire from a6 up to the − rail, and on the note below the board. */
    const [wire, note]: [number, number][] = [
      [6, 2],
      [3, 22],
    ];
    const id = (type: string) => doc.circuit.parts.find((p) => p.type === type)!.id;

    beforeEach(() => {
      begin(firstCircuit(), hooks);
      hooks.inspect.mockClear();
      hooks.editNote.mockClear();
    });

    it('is told what it can do with the thing', () => {
      finger.tap(...at(...led));
      expect(ctl.status).toBe('Tap twice to change LED1: LED, red.');
      expect(ctl.tip).toBeNull();
      finger.tap(...at(...wire));
      expect(ctl.status).toMatch(/^Tap twice to change the wire/);
      finger.tap(...at(...note));
      expect(ctl.status).toMatch(/^Tap twice to write/);
      finger.tap(...at(40, -8));
      expect(ctl.status).toBe('');
      expect(hooks.inspect).not.toHaveBeenCalled();
    });

    it('opens the settings with a second tap, which need not hit the same spot', () => {
      finger.tap(...at(...led)).tap(...at(led[0] + 0.3, led[1] - 0.4));
      expect(hooks.inspect).toHaveBeenCalledExactlyOnceWith(id('led'));
      // (Some browsers notice it as well. And a third tap is not the second of another two.)
      const [clientX, clientY] = at(...led);
      ctl.doubleClick({ clientX, clientY } as MouseEvent);
      finger.tap(...at(...led));
      expect(hooks.inspect).toHaveBeenCalledTimes(1);

      finger.tap(...at(...wire)).tap(...at(...wire));
      expect(hooks.inspect).toHaveBeenCalledTimes(2);
      expect(doc.selection.wires.size).toBe(1);
      finger.tap(...at(...note)).tap(...at(...note));
      expect(hooks.editNote).toHaveBeenCalledTimes(1);
    });

    it('opens nothing before the second tap is over, which would press a button there', () => {
      finger.tap(...at(...led));
      finger.down(...at(...led)).up();
      expect(hooks.inspect).not.toHaveBeenCalled();
      ctl.clicked();
      expect(hooks.inspect).toHaveBeenCalledTimes(1);
    });

    it('takes its time, or does something else in between: then these are two taps', () => {
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
      finger.tap(...at(...led));
      clock.mockReturnValue(1400);
      finger.tap(...at(...led));
      ctl.elsewhere();
      clock.mockReturnValue(1500);
      finger.tap(...at(...led));
      expect(hooks.inspect).not.toHaveBeenCalled();
      expect(ctl.status).not.toBe('');
      ctl.elsewhere();
      expect(ctl.status).toBe('');
      // (What is still to be done stays there.)
      ctl.touch = true;
      ctl.beginPlace('led');
      ctl.elsewhere();
      expect(ctl.status).toMatch(/^Tap the bench/);
    });

    it('is shown what a meter would say while the power is on, until the next tap', () => {
      vi.spyOn(sim, 'powered', 'get').mockReturnValue(true);
      finger.tap(...at(...led));
      expect(ctl.tip).toMatchObject({ text: 'LED1: LED, red.', pick: { kind: 'part', part: id('led') } });
      finger.tap(...at(...wire));
      expect(ctl.tip?.text).toBe('Blue wire from hole a6 of BB1 to the top − rail of BB1.');
      finger.down(...at(40, -8));
      expect(ctl.tip).toBeNull();
      finger.up();
      expect(ctl.tip).toBeNull();
    });

    it('is told why something is broken when it asks', () => {
      Object.assign(doc.circuit.parts.find((p) => p.type === 'led')!.props, { dead: 'burnt' });
      finger.tap(...at(...led));
      expect(ctl.status).toBe('Tap twice to see why LED1 is broken.');
    });
  });
});

describe('a mouse on the bench', () => {
  const mouse = new Pointer('mouse');

  it('puts a part down with the click', () => {
    ctl.beginPlace('resistor');
    mouse.move(...at(12, 5));
    expect(ctl.overlay.ghost?.parts).toHaveLength(1);
    mouse.down(...at(12, 5));
    expect(holes()).toEqual(['c10', 'c14']);
  });

  it('moves the board by its edge, and draws a wire only from a hole it really is on', () => {
    mouse
      .down(...at(12, 8.5))
      .move(...at(14, 9.5))
      .up();
    expect([board().x, board().y]).toEqual([2, 1]);
    const [x, y] = spot('c12');
    mouse.tap(...at(x + 0.45, y + 0.45));
    expect(ctl.wiring).toBe(false);
    mouse.tap(...at(x + 0.2, y));
    expect(ctl.wiring).toBe(true);
  });

  it('opens the settings with a double-click, once', () => {
    const inspect = vi.fn();
    begin(firstCircuit(), { inspect });
    for (const [x, y] of [
      [5.5, 5.6],
      [6, 2],
    ] as const) {
      inspect.mockClear();
      const [clientX, clientY] = at(x, y);
      mouse.tap(clientX, clientY).tap(clientX, clientY);
      expect(inspect).not.toHaveBeenCalled();
      ctl.doubleClick({ clientX, clientY } as MouseEvent);
      expect(inspect).toHaveBeenCalledTimes(1);
    }
  });

  it('drags a part from hole to hole, over the groove', () => {
    begin(firstCircuit());
    const led = () => doc.circuit.parts.find((p) => p.type === 'led')!;
    const legs = () => legsOf(led()).map((l) => holeOf([l.x, l.y]));
    expect(legs()).toEqual(['e5', 'e6']);
    mouse.down(...at(5.5, 5.6));
    const seen = new Set<string>();
    for (let dy = 0; dy <= 5; dy += 0.25) {
      mouse.move(...at(5.5, 5.6 + dy));
      seen.add(legs().join(' '));
    }
    mouse.up();
    expect([...seen]).toEqual(['e5 e6', 'f5 f6', 'g5 g6', 'h5 h6']);
  });
});

describe('where a part lands', () => {
  const b = new CircuitBuilder('Board');
  b.part('breadboard', 0, 0, { size: 'half' });
  const scene = new Scene(b.circuit);
  const make = (type: string, props = {}) => ({
    ...{ id: 'x', type, x: 0, y: 0, rot: 0 as const },
    props: resolveProps(PART_DEFS[type]!, props),
  });
  const plugs = (type: string, [x, y]: Pt) =>
    legsOf({ ...make(type), x, y }).map((l) => scene.hole(l.x, l.y)?.name);
  const kinds = PART_TYPES.filter((t) => t !== 'breadboard' && legsOf(make(t)).length > 0);

  it('is where it is held, if that is all right', () => {
    const led = make('led');
    expect(scene.landing(led, 5.3, 6.8)).toEqual([5, 7]);
    // Next to the board there is nothing to fit into.
    expect(scene.landing(led, 40.4, 5.6)).toEqual([40, 6]);
    expect(scene.landing(make('battery'), -3.2, 4)).toEqual([-3, 4]);
  });

  it('is in the nearest holes otherwise', () => {
    // Over the groove, between the rails and the rows, and in a gap of a rail.
    expect(plugs('led', scene.landing(make('led'), 5, 8.1))).toEqual(['e5', 'e6']);
    expect(plugs('led', scene.landing(make('led'), 5, 8.9))).toEqual(['f5', 'f6']);
    expect(plugs('led', scene.landing(make('led'), 5, 2))).toEqual(['a5', 'a6']);
    expect(plugs('ground', scene.landing(make('ground'), 7, 1))).toEqual(['top-5']);
  });

  it('is astride the groove for a chip', () => {
    for (const type of ['timer', 'opamp'])
      for (const y of [8.6, 9.4, 10, 11.2, 11.9]) {
        const names = plugs(type, scene.landing(make(type), 9, y));
        expect(names, `${type} at ${y}`).toEqual(['f9', 'f10', 'f11', 'f12', 'e12', 'e11', 'e10', 'e9']);
      }
  });

  it.each(kinds)('is in holes with every leg, wherever a %s is held over the rows', (type) => {
    const legs = legsOf(make(type));
    const [left, right] = [Math.min(...legs.map((l) => l.x)), Math.max(...legs.map((l) => l.x))];
    const [top, low] = [Math.min(...legs.map((l) => l.y)), Math.max(...legs.map((l) => l.y))];
    // (A big display has room for its two rows of legs in only a few places.)
    if (low - top > 5) return;
    for (let y = 3 - top; y <= 14 - low; y += 0.5)
      for (let x = 1 - left; x <= 30 - right; x += 0.5) {
        const names = plugs(type, scene.landing(make(type), x, y));
        expect(names, `${type} at ${x}, ${y}`).not.toContain(undefined);
      }
  });
});
