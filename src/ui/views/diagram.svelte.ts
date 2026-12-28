/**
 * Pointer and keys on a drawing of the circuit (the schematic, the charges): moving and zooming
 * the picture, selecting, tooltips, and working switches and knobs while the circuit runs. The
 * circuit itself is only edited on the bench.
 */
import { sfx } from '../../audio/sfx';
import { damageOf, type Netlist, type Rect } from '../../engine';
import { Camera, DEFAULT_ZOOM, nearestStep, ZOOM_STEPS, type XY } from '../bench/camera';
import { flip, HANDS_ON, HANDS_ON_HINT, turn, turnTo } from '../bench/hands';
import { netText } from '../bench/readings';
import { partTitle } from '../describe';
import { doc } from '../state/doc.svelte';
import { nameNet, pointed } from '../state/pointed.svelte';
import { selectionOf, toggled } from '../state/selection';
import { sim } from '../state/sim.svelte';

const DRAG_THRESHOLD = 4;
/** Small circuits are not blown up any further than this (px per cell). */
export const LARGEST = 48;

/** What is at a point of a drawing. */
export type Spot = { part: string } | { net: number } | null;

export interface Diagram {
  netlist: Netlist | null;
  /** Everything there is to see (cells). */
  bounds: Rect | null;
  /** What lies over the window at the top and at the bottom (px). */
  inset?: { top: number; bottom: number };
  /** The parts in the order they are drawn in. */
  parts: string[];
  /** Where a part is. */
  find(part: string): Rect | null;
  pick(x: number, y: number): Spot;
  /** What this drawing has to say about a part. */
  tell?(part: string): string;
}

const NOTHING: Diagram = { netlist: null, bounds: null, parts: [], find: () => null, pick: () => null };

type Mode =
  | { kind: 'idle' }
  | { kind: 'press'; at: XY; spot: Spot; shift: boolean }
  | { kind: 'pan'; last: XY }
  | { kind: 'pinch'; dist: number; mid: XY; zoom: number; cam: XY }
  /** Holding a push button down, turning a knob, about to flip a switch. */
  | { kind: 'hold'; part: string }
  | { kind: 'knob'; part: string; y: number; start: number }
  | { kind: 'flip'; part: string; at: XY };

export class DiagramController {
  readonly camera = new Camera();
  width = 0;
  height = 0;
  zoomLevel = $state(DEFAULT_ZOOM);
  /** The size of the window, for drawings that depend on it (px). */
  size = $state.raw({ w: 0, h: 0 });
  cursor = $state('default');
  tip = $state.raw<{ x: number; y: number; text: string; spot: Spot } | null>(null);
  status = $state('');
  /** Set by the canvas: draw a new frame soon. */
  onFrame: (() => void) | null = null;

  private diagram = NOTHING;
  /** Everything is kept in view until somebody moves the picture. */
  private following = true;
  private mode: Mode = { kind: 'idle' };
  private pointers = new Map<number, XY>();
  /** It was a finger that touched the picture last, and not a mouse. */
  private touch = false;
  private lastTap = { time: 0, x: 0, y: 0 };
  /** The part whose settings the second of two taps opens as soon as it is over. */
  private opens: string | null = null;
  private spot: Spot = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private canvas: HTMLElement | null = null;
  private wheelAcc = 0;

  constructor(private readonly inspect: (id: string) => void) {}

  attach(el: HTMLElement): void {
    this.canvas = el;
  }

  /** The drawing changed. */
  show(diagram: Diagram): void {
    this.diagram = diagram;
    if (this.following) this.fit();
    else this.redraw();
  }

  resize(width: number, height: number): void {
    const before = { w: this.width, h: this.height };
    this.width = width;
    this.height = height;
    this.size = { w: width, h: height };
    if (this.following) this.fit();
    else {
      this.camera.panBy((width - before.w) / 2, (height - before.h) / 2);
      this.redraw();
    }
  }

  private redraw(): void {
    if (this.zoomLevel !== this.camera.zoom) this.zoomLevel = this.camera.zoom;
    this.onFrame?.();
  }

  // ---------------------------------------------------------------- the view

  fit(): void {
    this.following = true;
    if (this.width > 0 && this.height > 0) {
      const { top, bottom } = this.diagram.inset ?? { top: 0, bottom: 0 };
      this.camera.fit(this.diagram.bounds, this.width, this.height - top - bottom, 1, LARGEST);
      this.camera.panBy(0, top);
    }
    this.redraw();
  }

  zoom(dir: 1 | -1): void {
    this.following = false;
    this.camera.step(dir, this.width / 2, this.height / 2);
    this.redraw();
  }

  private pan(dx: number, dy: number): void {
    this.following = false;
    this.camera.panBy(dx, dy);
    this.redraw();
  }

  /** Bring a part into view if it isn't. */
  reveal(id: string): void {
    const r = this.diagram.find(id);
    if (!r) return;
    const v = this.camera.viewRect(this.width, this.height);
    if (r.x >= v.x && r.y >= v.y && r.x + r.w <= v.x + v.w && r.y + r.h <= v.y + v.h) return;
    this.following = false;
    this.camera.centerOn(r.x + r.w / 2, r.y + r.h / 2, this.width, this.height);
    this.redraw();
  }

  // ---------------------------------------------------------------- pointer

  private local(e: { clientX: number; clientY: number }): XY {
    const r = this.canvas?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  }

  private at(p: XY): Spot {
    const w = this.camera.toWorld(p.x, p.y);
    return this.diagram.pick(w.x, w.y);
  }

  private label(id: string): string {
    return doc.scene.labels.get(id) ?? 'it';
  }

  /** A part that can be worked by hand right now. */
  private workable(spot: Spot) {
    if (!sim.powered || !spot || !('part' in spot)) return null;
    const part = doc.scene.byId.get(spot.part)?.part;
    return part && !part.props.dead && HANDS_ON.has(part.type) ? part : null;
  }

  pointerDown(e: PointerEvent): void {
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.touch = e.pointerType === 'touch';
    this.opens = null;
    this.hideTip();
    if (this.pointers.size > 1) {
      this.letGo();
      const [a, b] = [...this.pointers.values()] as [XY, XY];
      this.mode = {
        kind: 'pinch',
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        zoom: this.camera.zoom,
        cam: { x: this.camera.x, y: this.camera.y },
      };
      return;
    }
    if (e.button !== 0) {
      this.mode = { kind: 'pan', last: p };
      return;
    }
    const spot = this.at(p);
    const part = e.shiftKey || e.altKey ? null : this.workable(spot);
    if (part?.type === 'button') {
      sim.press(part.id, true);
      this.status = `Holding ${this.label(part.id)} down.`;
      this.mode = { kind: 'hold', part: part.id };
    } else if (part?.type === 'pot')
      this.mode = { kind: 'knob', part: part.id, y: p.y, start: Number(part.props.turn ?? 0.5) };
    else if (part) this.mode = { kind: 'flip', part: part.id, at: p };
    else this.mode = { kind: 'press', at: p, spot, shift: e.shiftKey };
  }

  pointerMove(e: PointerEvent): void {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    this.touch = e.pointerType === 'touch';
    const m = this.mode;
    switch (m.kind) {
      case 'idle':
        // (A finger that does nothing is what is left of two.)
        if (!this.touch) this.hover(p);
        return;
      case 'press':
      case 'flip':
        if (Math.hypot(p.x - m.at.x, p.y - m.at.y) < DRAG_THRESHOLD) return;
        this.mode = { kind: 'pan', last: m.at };
        this.pointerMove(e);
        return;
      case 'pan':
        this.cursor = 'grabbing';
        this.pan(p.x - m.last.x, p.y - m.last.y);
        m.last = p;
        return;
      case 'pinch': {
        const [a, b] = [...this.pointers.values()];
        if (!a || !b) return;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const wanted = (m.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / m.dist;
        const zoom = Math.min(ZOOM_STEPS.at(-1)!, Math.max(ZOOM_STEPS[0]!, wanted));
        // What was between the fingers stays between them.
        this.following = false;
        this.camera.zoom = zoom;
        this.camera.x = m.cam.x + m.mid.x / m.zoom - mid.x / zoom;
        this.camera.y = m.cam.y + m.mid.y / m.zoom - mid.y / zoom;
        this.redraw();
        return;
      }
      case 'knob': {
        const part = doc.scene.byId.get(m.part)?.part;
        if (part) this.status = turnTo(part, this.label(m.part), m.start + (m.y - p.y) / 150);
        return;
      }
      case 'hold':
        return;
    }
  }

  pointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    const m = this.mode;
    if (m.kind === 'pinch') {
      if (this.pointers.size > 1) return;
      // Settle on the nearest step, so that the pixels stay whole.
      this.camera.zoomAt(ZOOM_STEPS[nearestStep(this.camera.zoom)]!, this.width / 2, this.height / 2);
      this.redraw();
    }
    if (m.kind === 'flip') {
      const part = doc.scene.byId.get(m.part)?.part;
      if (part) this.status = flip(part, this.label(m.part), null);
    }
    if (m.kind === 'knob') sfx.play('tick');
    if (m.kind === 'press') {
      this.click(m.spot, m.shift);
      if (this.touch) this.tapped(m.spot, m.at);
    }
    this.letGo();
    this.cursor = 'default';
  }

  pointerCancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    this.letGo();
  }

  pointerLeave(): void {
    // (A finger always leaves when it is lifted, and what came of it can still be read.)
    if (this.mode.kind !== 'idle' || this.touch) return;
    this.spot = null;
    this.hideTip();
    this.status = '';
    pointed.clear('diagram');
  }

  /** Stop whatever is going on (and let go of a push button). */
  private letGo(): void {
    if (this.mode.kind === 'hold') {
      sim.press(this.mode.part, false);
      this.status = `Let go of ${this.label(this.mode.part)}.`;
    }
    this.mode = { kind: 'idle' };
  }

  private click(spot: Spot, shift: boolean): void {
    if (!spot) {
      if (!shift) doc.clearSelection();
      return;
    }
    if ('part' in spot) {
      const sel = shift ? toggled(doc.selection, 'parts', spot.part) : selectionOf({ parts: [spot.part] });
      doc.select(sel);
    } else {
      // One line stands for every wire that joins the same legs.
      const wires = [...(this.diagram.netlist?.wireNet ?? [])].flatMap(([id, net]) =>
        net === spot.net ? [id] : [],
      );
      doc.selectIds({ wires });
      this.status = wires.length
        ? `This line is ${wires.length === 1 ? 'one wire' : `${wires.length} wires`} on the bench.`
        : 'No wire on the bench for this one: these legs share a strip of the breadboard.';
    }
    sfx.play('select');
  }

  /**
   * A mouse has read about a thing before it clicks. A finger is told now and, while the power is
   * on, shown what a meter would say. A second tap opens the settings.
   */
  private tapped(spot: Spot, p: XY): void {
    const { time, x, y } = this.lastTap;
    this.lastTap = { time: performance.now(), x: p.x, y: p.y };
    const twice = this.lastTap.time - time < 350 && Math.hypot(p.x - x, p.y - y) < 24;
    if (twice && spot && 'part' in spot) {
      this.lastTap.time = 0;
      this.opens = spot.part;
      return;
    }
    let text = this.describe(spot);
    const shape = spot && 'part' in spot ? doc.scene.byId.get(spot.part) : undefined;
    // (Of a line, it has been said already which wires it is on the bench.)
    if (shape || !spot) this.status = text;
    if (shape) {
      if (!sim.powered) return;
      const tale = this.diagram.tell?.(shape.part.id) ?? '';
      text = `${partTitle(shape.part, shape.label)}. ${tale}`.trim();
    }
    if (text) this.tip = { x: p.x, y: p.y, text, spot };
  }

  /**
   * The browser is done with a click or a tap. Only now is it time to open what two taps open: any
   * sooner, and the end of the second one would press a button in there.
   */
  clicked(): void {
    const part = this.opens;
    this.opens = null;
    if (part) this.inspect(part);
  }

  doubleClick(e: MouseEvent): void {
    const spot = this.at(this.local(e));
    // (With a finger, `tapped` finds out by itself: not every phone says so.)
    if (spot && 'part' in spot && !this.touch) this.inspect(spot.part);
  }

  wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    const spot = this.at(p);
    if (sim.powered && spot && 'part' in spot && !e.ctrlKey && !e.metaKey && this.mode.kind === 'idle') {
      const part = doc.scene.byId.get(spot.part)?.part;
      const up = (e.deltaY || -e.deltaX) < 0;
      const said = part && !part.props.dead ? turn(part, this.label(part.id), up, null) : null;
      if (said !== null) {
        this.status = said;
        return;
      }
    }
    const mouse =
      e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 40 && e.deltaX === 0 && Number.isInteger(e.deltaY));
    if (!e.ctrlKey && !e.metaKey && !mouse) {
      this.pan(-e.deltaX, -e.deltaY);
      return;
    }
    this.wheelAcc += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    if (Math.abs(this.wheelAcc) < (e.ctrlKey && !mouse ? 24 : 1)) return;
    this.following = false;
    this.camera.step(this.wheelAcc < 0 ? 1 : -1, p.x, p.y);
    this.wheelAcc = 0;
    this.redraw();
  }

  // ---------------------------------------------------------------- what the pointer is on

  private hover(p: XY): void {
    const spot = this.at(p);
    if (JSON.stringify(spot) === JSON.stringify(this.spot)) return;
    this.spot = spot;
    this.hideTip();
    const nl = this.diagram.netlist;
    pointed.set(
      'diagram',
      spot && 'part' in spot ? spot.part : null,
      nl && spot && 'net' in spot ? nameNet(nl, spot.net) : null,
    );
    const work = this.workable(spot);
    this.cursor = !spot ? 'default' : work?.type === 'pot' ? 'ns-resize' : 'pointer';
    const text = this.describe(spot);
    this.status = text;
    if (text)
      this.tipTimer = setTimeout(() => (this.tip = { x: p.x, y: p.y, text, spot }), sim.powered ? 250 : 500);
  }

  private hideTip(): void {
    if (this.tipTimer) clearTimeout(this.tipTimer);
    this.tipTimer = null;
    this.tip = null;
  }

  /** Something else on the page was touched. What a tap has brought up here goes. */
  elsewhere(): void {
    this.hideTip();
    this.lastTap.time = 0;
    if (this.touch && this.mode.kind === 'idle') this.status = '';
  }

  private describe(spot: Spot): string {
    if (!spot) return '';
    if ('net' in spot) return this.diagram.netlist ? netText(this.diagram.netlist, spot.net) : '';
    const shape = doc.scene.byId.get(spot.part);
    if (!shape) return '';
    const title = partTitle(shape.part, shape.label);
    const broken = !!damageOf(shape.part.type, shape.part.props);
    if (this.touch)
      return broken ? `Tap twice to see why ${shape.label} is broken.` : `Tap twice to change ${title}.`;
    if (broken) return `${title}. It is broken: double-click it to see why.`;
    const hint = sim.powered ? HANDS_ON_HINT[shape.part.type] : undefined;
    const tale = this.diagram.tell?.(spot.part);
    if (tale) return `${title}. ${tale}${hint ? ` ${hint}` : ''}`;
    return `${title}. ${hint ?? 'Double-click it for its settings.'}`;
  }

  // ---------------------------------------------------------------- keys

  /** True when the key did something. */
  keyDown(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const by = e.shiftKey ? 200 : 40;
    switch (e.key) {
      case 'Escape':
        doc.clearSelection();
        return true;
      case 'Enter': {
        const id = doc.selectedPart;
        if (id) this.inspect(id);
        return !!id;
      }
      case '[':
      case ']':
        this.visit(e.key === ']' ? 1 : -1);
        return true;
      case '+':
      case '=':
        this.zoom(1);
        return true;
      case '-':
      case '_':
        this.zoom(-1);
        return true;
      case '0':
        this.fit();
        return true;
      case 'ArrowLeft':
        this.pan(by, 0);
        return true;
      case 'ArrowRight':
        this.pan(-by, 0);
        return true;
      case 'ArrowUp':
        this.pan(0, by);
        return true;
      case 'ArrowDown':
        this.pan(0, -by);
        return true;
      default:
        return false;
    }
  }

  /** Select the next part of the drawing. */
  private visit(by: 1 | -1): void {
    const { parts } = this.diagram;
    if (!parts.length) return;
    const now = parts.indexOf(doc.selectedPart ?? '');
    const id = parts[(now < 0 ? (by > 0 ? 0 : -1) : now + by + parts.length) % parts.length] ?? parts.at(-1)!;
    doc.selectIds({ parts: [id] });
    this.reveal(id);
    this.status = this.describe({ part: id });
  }
}
