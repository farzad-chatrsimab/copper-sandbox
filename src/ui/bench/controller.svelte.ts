/**
 * Turns pointer and keyboard input on the bench into edits: placing parts from the drawer,
 * selecting, moving and turning things, drawing jumper wires with bends, re-plugging wire
 * ends, panning and zooming (mouse, trackpad, touch and keys).
 *
 * Drags preview live (the circuit changes as you drag) and record a single undo step when
 * they end; Esc puts everything back.
 */
import { sfx } from '../../audio/sfx';
import {
  bodyOf,
  damageOf,
  legName,
  legsOf,
  PART_DEFS,
  pointKey,
  resolveProps,
  type FixAction,
  type NoteInstance,
  type PartChange,
  type PartInstance,
  type Props,
  type Pt,
  type Rect,
  type Rot,
  type WireInstance,
} from '../../engine';
import { SLOT } from '../../styles/palette';
import { SIGNAL } from '../../styles/tokens';
import { partTitle } from '../describe';
import {
  AddItems,
  ChangeItems,
  RemoveItems,
  cloneNote,
  cloneWire,
  itemCount,
  type Items,
} from '../state/commands';
import { doc } from '../state/doc.svelte';
import { nameNet, pointed } from '../state/pointed.svelte';
import { sim } from '../state/sim.svelte';
import {
  NO_SELECTION,
  selectionIds,
  selectionOf,
  selectionSize,
  toggled,
  union,
  type Selection,
} from '../state/selection';
import { Camera, DEFAULT_ZOOM, nearestStep, ZOOM_STEPS, type XY } from './camera';
import {
  changedParts,
  itemsBounds,
  moveSet,
  newNote,
  newPart,
  newWire,
  pasteItems,
  pickItems,
  pivotOf,
  simplifyPath,
  transformItems,
  translate,
  turnAbout,
  type MoveSet,
} from './edits';
import { flip, HANDS_ON, HANDS_ON_HINT, turn, turnTo } from './hands';
import { knobAt } from './instruments';
import { emptyOverlay, minimapFrame, minimapNeeded, minimapRect, type Overlay, type Tone } from './render';
import { around, describePoint, type Pick, type Scene } from './scene';
import { wireColorName } from './sprites';

/** This far, and it is a drag: with a mouse, and with a finger (CSS pixels). */
const DRAG_THRESHOLD = 4;
const FINGER_THRESHOLD = 8;
/** Holes nearer to each other than this are too small for a finger (CSS pixels). */
const FINGER_CELL = 14;

export interface ControllerHooks {
  /** Double-click on a part or a wire: show its settings. */
  inspect?: (id: string) => void;
  /** Double-click on a note: edit its text. */
  editNote?: (id: string) => void;
}

type Mode =
  | { kind: 'idle' }
  | { kind: 'press'; screen: XY; world: XY; pick: Pick; shift: boolean; touch: boolean }
  | { kind: 'pan'; last: XY }
  | { kind: 'pinch' }
  | { kind: 'minimap' }
  | { kind: 'band'; start: XY; end: XY; base: Selection }
  | { kind: 'move'; start: Pt; delta: Pt; set: MoveSet; before: Items; after: Items | null }
  | { kind: 'wire'; pts: Pt[]; cursor: Pt; sticky: boolean }
  | { kind: 'end'; wire: string; end: 'a' | 'b'; before: WireInstance; at: Pt }
  | { kind: 'bend'; wire: string; index: number; before: WireInstance; at: Pt }
  | { kind: 'place'; type: string; props: Props; rot: Rot; at: Pt | null; dragging: boolean; moved: boolean }
  | { kind: 'paste'; items: Items; at: Pt | null }
  | { kind: 'resize'; note: string; before: NoteInstance }
  /** While the circuit runs: holding a push button down. */
  | { kind: 'hold'; part: string }
  /** While the circuit runs: turning a knob by dragging up and down. */
  | { kind: 'knob'; part: string; y: number; start: number }
  /** While the circuit runs: a click flips a switch (a drag still moves it). */
  | { kind: 'flip'; part: string; press: PressMode };

type PressMode = { kind: 'press'; screen: XY; world: XY; pick: Pick; shift: boolean; touch: boolean };

/** Instruments with a display that says it all. */
const SHOWS = new Set(['meter', 'scope']);

/** Colours of the leads that come with an instrument. */
const LEADS: Record<string, number> = {
  'meter.v': SLOT.BRICK,
  'meter.a': SLOT.BRICK,
  'meter.com': SLOT.INK,
  'scope.1': SIGNAL.ch1,
  'scope.2': SIGNAL.ch2,
  'scope.gnd': SLOT.INK,
};

/** What the pointer can do on the bench besides working a part. */
const BENCH_HINT: Record<string, string> = {
  button: '(Shift-drag to move it.)',
  switch: '(Drag to move it.)',
  slide: '(Drag to move it.)',
  pot: '(Shift-drag to move it.)',
  tilt: '(Drag to move it.)',
  reed: '(Drag to move it.)',
  meter: 'Click its dial, or scroll, to choose what it measures.',
  scope: 'Scroll over it for more or less time per square, or over a knob. Its Auto button finds the signal.',
  generator: 'Scroll over it to make it faster or slower; its small knob sets how high the wave is.',
};

interface PointerInfo {
  x: number;
  y: number;
  type: string;
}

/** Wire colour: a palette slot, or 'auto' (red to +, blue to −, yellow otherwise). */
export type WireColor = number | 'auto';

let clipboard: Items | null = null;

export class BenchController {
  readonly camera = new Camera();
  width = 0;
  height = 0;
  /** Fit the circuit to the view as soon as the canvas knows its size. */
  pendingFit = true;
  overlay: Overlay = emptyOverlay();
  /** Set by the canvas: draw a new frame soon. */
  onFrame: (() => void) | null = null;

  cursor = $state('default');
  /** Tooltip for the thing under the pointer. */
  tip = $state.raw<{ x: number; y: number; text: string; pick: Pick } | null>(null);
  /** One line about what the pointer is over or what is going on. */
  status = $state('');
  /** A part from the drawer is following the pointer. */
  placing = $state(false);
  /** A wire is being drawn. */
  wiring = $state(false);
  zoomLevel = $state(DEFAULT_ZOOM);
  wireColor = $state<WireColor>('auto');

  /** It was a finger that touched the bench last: it needs more room than a mouse, and other words. */
  touch = false;

  private mode: Mode = { kind: 'idle' };
  /** A finger is on what is about to be put down. That happens when it is lifted. */
  private holding = false;
  /** What was about to be put down when two fingers took over. */
  private waiting: Mode | null = null;
  private pointers = new Map<number, PointerInfo>();
  private pinch: { dist: number; mid: XY; zoom: number; cam: XY } | null = null;
  private lastPointer: XY | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private space = false;
  private canvas: HTMLElement | null = null;
  private wheelAcc = 0;
  private lastClick = { time: 0, x: 0, y: 0 };
  /** What the second of two taps opens as soon as it is over. */
  private opens: Pick | null = null;

  constructor(private hooks: ControllerHooks = {}) {}

  attach(el: HTMLElement): void {
    this.canvas = el;
  }

  get scene(): Scene {
    return doc.scene;
  }

  private local(e: { clientX: number; clientY: number }): XY {
    const r = this.canvas?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  }

  private world(p: XY): XY {
    return this.camera.toWorld(p.x, p.y);
  }

  private grid(p: XY): Pt {
    const w = this.world(p);
    return [Math.round(w.x), Math.round(w.y)];
  }

  /**
   * Pick radius in cells: about 9 CSS pixels, never less than 0.3 or more than 0.45 cells. For a
   * finger it is about 20 pixels, and so much that there is nothing to miss between two holes.
   */
  private get tolerance(): number {
    const [px, most] = this.touch ? [20, 0.75] : [9, 0.45];
    return Math.min(most, Math.max(0.3, px / this.camera.zoom));
  }

  /** What to do next, in words for the mouse or for a finger. (A phone has room for about eight.) */
  private say(mouse: string, finger: string): void {
    this.status = this.touch ? finger : mouse;
  }

  private inside(p: XY): boolean {
    return p.x >= 0 && p.y >= 0 && p.x <= this.width && p.y <= this.height;
  }

  redraw(): void {
    if (this.zoomLevel !== this.camera.zoom) this.zoomLevel = this.camera.zoom;
    this.onFrame?.();
  }

  private setOverlay(patch: Partial<Overlay>): void {
    this.overlay = { ...this.overlay, ...patch };
    this.redraw();
  }

  // ---------------------------------------------------------------- pointer

  pointerDown(e: PointerEvent): void {
    const p = this.local(e);
    this.pointers.set(e.pointerId, { x: p.x, y: p.y, type: e.pointerType });
    this.lastPointer = p;
    this.touch = e.pointerType === 'touch';
    this.opens = null;
    this.hideTip();
    if (this.pointers.size === 2) {
      this.startPinch();
      return;
    }
    if (this.pointers.size > 2) return;

    if (this.miniVisible() && within(minimapRect(this.width, this.height), p)) {
      this.mode = { kind: 'minimap' };
      this.minimapJump(p);
      return;
    }
    const m = this.mode;
    if (e.button === 1 || (e.button === 0 && this.space)) {
      this.mode = { kind: 'pan', last: p };
      this.cursor = 'grabbing';
      return;
    }
    if (e.button === 2) {
      if (m.kind === 'wire' || m.kind === 'place' || m.kind === 'paste') this.cancel();
      else this.mode = { kind: 'pan', last: p };
      return;
    }
    if (e.button !== 0) return;

    if (this.pending) {
      // Nobody can see where it goes before a finger is there. So it only shows that for now.
      this.holding = this.touch;
      if (this.holding) this.follow(p);
      else this.putDown(p, e);
      return;
    }
    const w = this.world(p);
    const pick = this.scene.pick(w.x, w.y, this.tolerance);
    const press: PressMode = {
      kind: 'press',
      screen: p,
      world: w,
      pick,
      shift: e.shiftKey,
      touch: e.pointerType === 'touch',
    };
    // A running circuit's buttons, switches and knobs work by hand (Shift or Alt: edit instead).
    if (sim.powered && pick.kind === 'part' && !e.shiftKey && !e.altKey && this.handsOn(pick.part, p, press))
      return;
    this.mode = press;
  }

  /** Something is waiting for the next click: a part, some copies or the end of a wire. */
  private get pending(): boolean {
    const m = this.mode;
    return m.kind === 'place' || m.kind === 'paste' || (m.kind === 'wire' && m.sticky);
  }

  /** Until then it goes where the pointer goes. */
  private follow(p: XY): void {
    const m = this.mode;
    if (m.kind === 'place') this.updateGhost(p);
    else if (m.kind === 'paste') this.updatePaste(p);
    else if (m.kind === 'wire') {
      m.cursor = this.grid(p);
      this.updateWire(m);
    }
  }

  private putDown(p: XY, e: PointerEvent): void {
    const m = this.mode;
    if (m.kind === 'wire') return this.stickyClick(p, e);
    this.follow(p);
    if (m.kind === 'place') this.finishPlace(e.shiftKey);
    else this.finishPaste();
  }

  /** Start working a part by hand; false when it is not that kind of part. */
  private handsOn(id: string, p: XY, press: PressMode): boolean {
    const part = this.scene.byId.get(id)?.part;
    if (!part || part.props.dead) return false;
    const knob = knobAt(part, press.world);
    // (The knobs of an oscilloscope only turn: by scrolling.)
    if (knob ? part.type === 'scope' && knob !== 'auto' : !HANDS_ON.has(part.type)) return false;
    switch (part.type) {
      case 'button':
        sim.press(id, true);
        this.mode = { kind: 'hold', part: id };
        this.status = `Holding ${this.scene.labels.get(id) ?? 'the button'} down.`;
        return true;
      case 'pot':
        this.mode = { kind: 'knob', part: id, y: p.y, start: Number(part.props.turn ?? 0.5) };
        this.status = 'Drag up or down to turn the knob.';
        return true;
      default:
        this.mode = { kind: 'flip', part: id, press };
        return true;
    }
  }

  /** Flip a switch, or work an instrument, where it was clicked while running. */
  private flip(id: string, w: XY): void {
    const part = this.scene.byId.get(id)?.part;
    if (part) this.status = flip(part, this.scene.labels.get(id) ?? 'The switch', knobAt(part, w));
  }

  /** Turn a knob, shine more light, warm up a thermistor (mouse wheel over it while running). */
  private wheelPart(e: WheelEvent, p: XY): boolean {
    if (!sim.powered || e.ctrlKey || e.metaKey) return false;
    const w = this.world(p);
    const pick = this.scene.pick(w.x, w.y, this.tolerance);
    if (pick.kind !== 'part') return false;
    const part = this.scene.byId.get(pick.part)?.part;
    if (!part || part.props.dead) return false;
    const up = (e.deltaY || -e.deltaX) < 0;
    const said = turn(part, this.scene.labels.get(part.id) ?? part.type, up, knobAt(part, w));
    if (said !== null) this.status = said;
    return said !== null;
  }

  pointerMove(e: PointerEvent): void {
    const p = this.local(e);
    const info = this.pointers.get(e.pointerId);
    if (info) {
      info.x = p.x;
      info.y = p.y;
    }
    this.lastPointer = p;
    this.touch = e.pointerType === 'touch';
    const m = this.mode;
    // (One of two fingers may stay a little longer. It has nothing to do any more.)
    if (this.touch && (m.kind === 'idle' || (this.pending && !this.holding))) return;
    switch (m.kind) {
      case 'pinch':
        this.movePinch();
        return;
      case 'idle':
        this.hover(p);
        return;
      case 'minimap':
        this.minimapJump(p);
        return;
      case 'pan':
        this.camera.panBy(p.x - m.last.x, p.y - m.last.y);
        m.last = p;
        this.redraw();
        return;
      case 'press':
        if (this.dragged(m, p)) this.beginDrag(m, p);
        return;
      case 'band':
        m.end = this.world(p);
        this.updateBand(m);
        return;
      case 'move':
        this.updateMove(m, p);
        return;
      case 'wire':
        this.follow(p);
        return;
      case 'end':
        this.updateEnd(m, p);
        return;
      case 'bend':
        this.updateBend(m, p);
        return;
      case 'place':
        m.moved = true;
        this.follow(p);
        return;
      case 'paste':
        this.follow(p);
        return;
      case 'resize':
        this.updateResize(m, p);
        return;
      case 'knob': {
        const part = this.scene.byId.get(m.part)?.part;
        if (part)
          this.status = turnTo(part, this.scene.labels.get(m.part) ?? 'The', m.start + (m.y - p.y) / 150);
        return;
      }
      case 'flip':
        if (this.dragged(m.press, p)) {
          this.mode = m.press;
          this.beginDrag(m.press, p);
        }
        return;
      case 'hold':
        return;
    }
  }

  /** Whether the pointer has gone so far that it is more than a click. */
  private dragged(m: PressMode, p: XY): boolean {
    const far = Math.hypot(p.x - m.screen.x, p.y - m.screen.y);
    return far >= (m.touch ? FINGER_THRESHOLD : DRAG_THRESHOLD);
  }

  pointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    const p = this.local(e);
    const m = this.mode;
    if (this.holding) {
      this.holding = false;
      // Off the bench: then it was not meant to be.
      if (this.inside(p)) this.putDown(p, e);
      else this.cancel();
      return;
    }
    switch (m.kind) {
      case 'pinch':
        if (this.pointers.size < 2) {
          this.pinch = null;
          this.mode = this.waiting ?? { kind: 'idle' };
          this.waiting = null;
          // Settle on the nearest zoom step so the pixel art stays crisp.
          const z = ZOOM_STEPS[nearestStep(this.camera.zoom)]!;
          this.camera.zoomAt(z, this.width / 2, this.height / 2);
          this.redraw();
        }
        return;
      case 'minimap':
        this.mode = { kind: 'idle' };
        return;
      case 'pan':
        this.mode = { kind: 'idle' };
        this.cursor = this.space ? 'grab' : 'default';
        return;
      case 'press':
        this.mode = { kind: 'idle' };
        this.click(m, p);
        return;
      case 'band':
        this.mode = { kind: 'idle' };
        this.setOverlay({ band: null });
        return;
      case 'move':
        this.endMove(m);
        return;
      case 'wire':
        if (!m.sticky) this.releaseWire(m, p);
        return;
      case 'end':
        this.endEnd(m);
        return;
      case 'bend':
        this.endBend(m);
        return;
      case 'place':
        if (m.dragging) {
          if (m.moved && this.inside(p)) this.finishPlace(false);
          else if (!m.moved) m.dragging = false;
          else this.cancel();
        }
        return;
      case 'resize':
        this.endResize(m);
        return;
      case 'hold':
        this.mode = { kind: 'idle' };
        sim.press(m.part, false);
        this.status = `Let go of ${this.scene.labels.get(m.part) ?? 'the button'}.`;
        return;
      case 'knob':
        this.mode = { kind: 'idle' };
        sfx.play('tick');
        return;
      case 'flip':
        this.mode = { kind: 'idle' };
        this.flip(m.part, m.press.world);
        return;
    }
  }

  pointerLeave(): void {
    // (A finger always leaves when it is lifted, and what came of it can still be read.)
    if (this.mode.kind === 'idle' && !this.touch) {
      this.setOverlay({ hoverPart: null, hoverWire: null, strips: [], rings: [] });
      this.hideTip();
      this.status = '';
      pointed.clear('bench');
    }
  }

  pointerCancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    this.holding = false;
    const m = this.mode;
    if (m.kind === 'hold') sim.press(m.part, false);
    if (m.kind === 'hold' || m.kind === 'knob' || m.kind === 'flip') this.mode = { kind: 'idle' };
    this.abortDrag();
    if (this.mode.kind !== 'place' && this.mode.kind !== 'wire' && this.mode.kind !== 'paste')
      this.mode = this.waiting ?? { kind: 'idle' };
    this.waiting = null;
    this.setOverlay({ band: null });
  }

  /** Double-click: settings for a part or a wire, edit a note, remove a bend, finish a wire. */
  doubleClick(e: MouseEvent): void {
    const p = this.local(e);
    const w = this.world(p);
    const m = this.mode;
    if (m.kind === 'wire') {
      this.finishWire(m, this.grid(p));
      return;
    }
    // (With a finger, `click` finds out by itself: not every phone says so.)
    if (m.kind !== 'idle' || this.touch) return;
    this.open(this.scene.pick(w.x, w.y, this.tolerance));
  }

  /**
   * The browser is done with a click or a tap. Only now is it time to open what two taps open: any
   * sooner, and the end of the second one would press a button in there.
   */
  clicked(): void {
    const pick = this.opens;
    this.opens = null;
    if (pick) this.open(pick);
  }

  /** What two clicks do: the settings of a part or a wire, the text of a note, or a bend that goes. */
  private open(pick: Pick): void {
    if (pick.kind === 'part' || pick.kind === 'board') this.hooks.inspect?.(pick.part);
    else if (pick.kind === 'wire' || pick.kind === 'end') this.hooks.inspect?.(pick.wire);
    else if (pick.kind === 'note') this.hooks.editNote?.(pick.note);
    else if (pick.kind === 'bend') this.removeBend(pick.wire, pick.index);
  }

  wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    if (this.mode.kind === 'idle' && this.wheelPart(e, p)) return;
    const mouseWheel =
      e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 40 && e.deltaX === 0 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      this.wheelAcc += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      const limit = e.ctrlKey && !mouseWheel ? 24 : 1;
      if (Math.abs(this.wheelAcc) >= limit) {
        this.camera.step(this.wheelAcc < 0 ? 1 : -1, p.x, p.y);
        this.wheelAcc = 0;
        this.redraw();
      }
    } else {
      this.camera.panBy(-e.deltaX, -e.deltaY);
      this.redraw();
    }
    const m = this.mode;
    if (m.kind === 'place') this.updateGhost(p);
    else if (m.kind === 'paste') this.updatePaste(p);
    else if (m.kind === 'wire') {
      m.cursor = this.grid(p);
      this.updateWire(m);
    }
  }

  // ---------------------------------------------------------------- pinch

  private startPinch(): void {
    const m = this.mode;
    this.holding = false;
    if (this.pending) {
      this.waiting = m;
      if (m.kind !== 'wire') this.setOverlay({ ghost: null, rings: [], strips: [] });
    } else if (m.kind === 'wire') this.cancel();
    else if (m.kind === 'hold') sim.press(m.part, false);
    this.abortDrag();
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return;
    this.mode = { kind: 'pinch' };
    this.pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      zoom: this.camera.zoom,
      cam: { x: this.camera.x, y: this.camera.y },
    };
  }

  private movePinch(): void {
    const s = this.pinch;
    const [a, b] = [...this.pointers.values()];
    if (!s || !a || !b) return;
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const zoom = Math.min(
      ZOOM_STEPS[ZOOM_STEPS.length - 1]!,
      Math.max(ZOOM_STEPS[0]!, (s.zoom * dist) / s.dist),
    );
    // Keep the bench point that was under the starting midpoint under the fingers.
    const wx = s.cam.x + s.mid.x / s.zoom;
    const wy = s.cam.y + s.mid.y / s.zoom;
    this.camera.zoom = zoom;
    this.camera.x = wx - mid.x / zoom;
    this.camera.y = wy - mid.y / zoom;
    this.redraw();
  }

  // ---------------------------------------------------------------- minimap

  private miniVisible(): boolean {
    return this.overlayMinimap && minimapNeeded(this.frameInput());
  }

  /** Mirrors the minimap setting (set by the canvas). */
  overlayMinimap = true;

  private frameInput() {
    return { scene: this.scene, camera: this.camera, width: this.width, height: this.height };
  }

  private minimapJump(p: XY): void {
    const f = minimapFrame(this.frameInput());
    if (!f) return;
    const ox = f.box.x + (f.box.w - f.world.w * f.scale) / 2;
    const oy = f.box.y + (f.box.h - f.world.h * f.scale) / 2;
    const wx = f.world.x + (p.x - ox) / f.scale;
    const wy = f.world.y + (p.y - oy) / f.scale;
    this.camera.centerOn(wx, wy, this.width, this.height);
    this.redraw();
  }

  // ---------------------------------------------------------------- hover

  private hover(p: XY): void {
    const w = this.world(p);
    const pick = this.scene.pick(w.x, w.y, this.tolerance);
    const hoverPart = pick.kind === 'part' || pick.kind === 'board' ? pick.part : null;
    const hoverWire = pick.kind === 'wire' || pick.kind === 'end' || pick.kind === 'bend' ? pick.wire : null;
    let strips: string[] = [];
    let rings: { at: Pt; tone: Tone }[] = [];
    if (pick.kind === 'hole') {
      strips = [pick.hole.strip];
      rings = [{ at: pick.at, tone: 'info' }];
    } else if (pick.kind === 'end' || pick.kind === 'leg') {
      const hole = this.scene.hole(pick.at[0], pick.at[1]);
      if (hole) strips = [hole.strip];
      rings = [{ at: pick.at, tone: 'info' }];
    }
    const o = this.overlay;
    const same =
      o.hoverPart === hoverPart &&
      o.hoverWire === hoverWire &&
      o.strips.join() === strips.join() &&
      o.rings.map((r) => r.at.join()).join() === rings.map((r) => r.at.join()).join();
    if (!same) {
      const nl = doc.netlist;
      const net = 'at' in pick ? nl?.pointNet.get(pick.at.join()) : undefined;
      const metal = hoverWire ? nl?.wireNet.get(hoverWire) : net;
      pointed.set('bench', hoverPart, nl && nameNet(nl, metal));
      this.setOverlay({ hoverPart, hoverWire, strips, rings });
      this.hideTip();
      const text = this.describe(pick);
      this.status = text;
      // (An instrument at work has a display of its own, which this would only cover up.)
      const busy = pick.kind === 'part' && sim.powered && SHOWS.has(this.partType(pick.part));
      if (text && !busy)
        this.tipTimer = setTimeout(
          () => (this.tip = { x: p.x, y: p.y, text, pick }),
          sim.powered ? 250 : 500,
        );
    }
    this.cursor = this.space
      ? 'grab'
      : pick.kind === 'hole' || pick.kind === 'leg' || pick.kind === 'end'
        ? 'crosshair'
        : pick.kind === 'bend' || pick.kind === 'wire'
          ? 'pointer'
          : pick.kind === 'note' && pick.resize
            ? 'nwse-resize'
            : pick.kind === 'part' && sim.powered && this.workable(pick.part, w)
              ? this.workable(pick.part, w) === 'turn'
                ? 'ns-resize'
                : 'pointer'
              : pick.kind === 'part' || pick.kind === 'board' || pick.kind === 'note'
                ? 'move'
                : 'default';
  }

  /** Whether a part can be worked by hand here while it runs: by clicking, or by turning. */
  private workable(id: string, w: XY): 'click' | 'turn' | null {
    const part = this.scene.byId.get(id)?.part;
    const knob = knobAt(part, w);
    if (knob) return ['time', 'volts1', 'volts2', 'vpp'].includes(knob) ? 'turn' : 'click';
    if (!part || !HANDS_ON.has(part.type)) return null;
    return part.type === 'pot' ? 'turn' : 'click';
  }

  private partType(id: string): string {
    return this.scene.byId.get(id)?.part.type ?? '';
  }

  private hideTip(): void {
    if (this.tipTimer) clearTimeout(this.tipTimer);
    this.tipTimer = null;
    this.tip = null;
  }

  /** Something else on the page was touched. What a tap has brought up here goes. */
  elsewhere(): void {
    this.hideTip();
    this.lastClick.time = 0;
    if (this.touch && this.mode.kind === 'idle') this.status = '';
  }

  /**
   * A mouse has read about a thing before it clicks. A finger is told now: what to do with it and,
   * while the power is on, what a meter would say.
   */
  private tapped(pick: Pick, p: XY): void {
    this.status = this.advise(pick);
    if (!sim.powered) return;
    const s = pick.kind === 'part' ? this.scene.byId.get(pick.part) : undefined;
    const text = s ? `${partTitle(s.part, s.label)}.` : 'wire' in pick ? this.wireTitle(pick.wire) : '';
    if (text && !SHOWS.has(s?.part.type ?? '')) this.tip = { x: p.x, y: p.y, text, pick };
  }

  /** What a finger can do next with what it has tapped. */
  private advise(pick: Pick): string {
    if (pick.kind === 'note') return 'Tap twice to write on the note.';
    if ('wire' in pick) return 'Tap twice to change the wire, drag it to bend it.';
    const s = 'part' in pick ? this.scene.byId.get(pick.part) : undefined;
    if (!s) return '';
    if (pick.kind === 'board') return `Drag ${s.label} to move it, with everything on it.`;
    if (damageOf(s.part.type, s.part.props)) return `Tap twice to see why ${s.label} is broken.`;
    return `Tap twice to change ${partTitle(s.part, s.label)}.`;
  }

  private wireTitle(id: string): string {
    const w = this.scene.wireById.get(id)?.wire;
    if (!w) return '';
    const from = describePoint(this.scene, w.a[0], w.a[1]);
    const to = describePoint(this.scene, w.b[0], w.b[1]);
    return `${wireColorName(w.color)} wire from ${from} to ${to}.`;
  }

  /** What the pointer is over, in a sentence. */
  describe(pick: Pick): string {
    const scene = this.scene;
    switch (pick.kind) {
      case 'hole': {
        const strip = pick.hole.strip.slice(pick.hole.board.length + 1);
        const board = scene.byId.get(pick.hole.board)?.label ?? 'the breadboard';
        if (strip.startsWith('top') || strip.startsWith('bot')) {
          const sign = strip.includes('+') ? '+' : '−';
          return `${board}, ${strip.startsWith('top') ? 'top' : 'bottom'} ${sign} rail: every hole along this line is joined. Drag from here to run a wire.`;
        }
        const col = strip.slice(0, -1);
        const rows = strip.endsWith('a') ? ['a', 'e'] : ['f', 'j'];
        return `${board}, hole ${pick.hole.name}: joined underneath to ${rows[0]}${col}–${rows[1]}${col}. Drag from here to run a wire.`;
      }
      case 'leg': {
        const s = scene.byId.get(pick.part);
        const leg = s?.legs[pick.leg];
        return s && leg
          ? `${s.label}, ${legName(leg.label)}: not in a hole. Drag from it to clip on a wire.`
          : '';
      }
      case 'end':
      case 'wire':
      case 'bend': {
        const what = this.wireTitle(pick.wire);
        if (!what) return '';
        if (pick.kind === 'end') return `${what} Drag the end to plug it in somewhere else.`;
        if (pick.kind === 'bend') return `${what} Drag the bend, or double-click it to straighten.`;
        return `${what} Drag it to add a bend, double-click it for its settings.`;
      }
      case 'part': {
        const s = scene.byId.get(pick.part);
        if (!s) return '';
        if (damageOf(s.part.type, s.part.props))
          return `${partTitle(s.part, s.label)}. It is broken: double-click it to see why.`;
        if (sim.powered) {
          const hint = [HANDS_ON_HINT[s.part.type], BENCH_HINT[s.part.type]].filter(Boolean).join(' ');
          if (hint) return `${partTitle(s.part, s.label)}. ${hint}`;
        }
        return `${partTitle(s.part, s.label)}. Drag to move, R to turn, double-click for settings.`;
      }
      case 'board': {
        const s = scene.byId.get(pick.part);
        return s ? `${s.label}: breadboard. Drag it by its edge to move it with everything plugged in.` : '';
      }
      case 'note':
        return pick.resize ? 'Drag to resize the note.' : 'A note. Double-click to edit it.';
      case 'none':
        return '';
    }
  }

  // ---------------------------------------------------------------- clicks and drags

  private click(m: Extract<Mode, { kind: 'press' }>, p: XY): void {
    const pick = m.pick;
    // A quick second click on the same spot is a double-click: for a mouse, the browser tells us
    // separately. (A finger doesn't hit the very same spot.)
    const now = performance.now();
    const twice =
      now - this.lastClick.time < 350 &&
      Math.hypot(p.x - this.lastClick.x, p.y - this.lastClick.y) < (m.touch ? 24 : 6);
    this.lastClick = { time: now, x: p.x, y: p.y };
    switch (pick.kind) {
      case 'part':
      case 'board':
        this.selectItem('parts', pick.part, m.shift);
        break;
      case 'note':
        this.selectItem('notes', pick.note, m.shift);
        break;
      case 'wire':
      case 'bend':
      case 'end':
        this.selectItem('wires', pick.wire, m.shift);
        break;
      case 'hole':
      case 'leg':
        if (twice && !m.touch) return;
        if (pick.kind === 'hole' && this.tooSmall(m)) {
          this.selectItem('parts', pick.hole.board, m.shift);
          this.status = 'Spread two fingers to get at the holes.';
          return;
        }
        // Click-click wiring: the wire follows the pointer until you click where it goes.
        this.startWire(pick.at, true);
        return;
      case 'none':
        if (!m.shift) doc.clearSelection();
        break;
    }
    if (!m.touch) return;
    if (!twice) this.tapped(pick, p);
    else {
      this.opens = pick;
      this.lastClick.time = 0;
    }
  }

  /** A finger can't tell one hole from the next. */
  private tooSmall(m: PressMode): boolean {
    return m.touch && this.camera.zoom < FINGER_CELL;
  }

  private selectItem(kind: 'parts' | 'wires' | 'notes', id: string, shift: boolean): void {
    doc.select(shift ? toggled(doc.selection, kind, id) : selectionOf({ [kind]: [id] }));
    sfx.play('select');
  }

  private beginDrag(m: Extract<Mode, { kind: 'press' }>, p: XY): void {
    const pick = m.pick;
    // A finger that strokes over a breadboard wants to see what is next to it, and not to move it
    // with everything on it. (It does that once the board is selected, by a tap.)
    const board = pick.kind === 'board' ? pick.part : pick.kind === 'hole' ? pick.hole.board : null;
    if (board && m.touch && (pick.kind === 'board' || this.tooSmall(m))) {
      if (doc.selection.parts.has(board)) this.startMove([Math.round(m.world.x), Math.round(m.world.y)], p);
      else this.mode = { kind: 'pan', last: m.screen };
      return;
    }
    switch (pick.kind) {
      case 'part':
      case 'board':
      case 'note': {
        const kind = pick.kind === 'note' ? 'notes' : 'parts';
        const id = pick.kind === 'note' ? pick.note : pick.part;
        if (pick.kind === 'note' && pick.resize) {
          const note = doc.circuit.notes.find((n) => n.id === id);
          if (note) this.mode = { kind: 'resize', note: id, before: cloneNote(note) };
          return;
        }
        if (!doc.selection[kind].has(id)) {
          doc.select(m.shift ? toggled(doc.selection, kind, id) : selectionOf({ [kind]: [id] }));
        }
        this.startMove([Math.round(m.world.x), Math.round(m.world.y)], p);
        return;
      }
      case 'end': {
        const w = doc.circuit.wires.find((q) => q.id === pick.wire);
        if (!w) return;
        this.mode = { kind: 'end', wire: w.id, end: pick.end, before: cloneWire(w), at: pick.at };
        doc.selectIds({ wires: [w.id] });
        this.updateEnd(this.mode, p);
        return;
      }
      case 'bend': {
        const w = doc.circuit.wires.find((q) => q.id === pick.wire);
        if (!w) return;
        this.mode = { kind: 'bend', wire: w.id, index: pick.index, before: cloneWire(w), at: pick.at };
        doc.selectIds({ wires: [w.id] });
        return;
      }
      case 'wire': {
        // Grabbing a wire in the middle pulls out a new bend.
        const w = doc.circuit.wires.find((q) => q.id === pick.wire);
        if (!w) return;
        const before = cloneWire(w);
        const path = [...(w.path ?? [])];
        path.splice(pick.segment, 0, pick.at);
        const next = cloneWire(w);
        next.path = path;
        doc.preview({ parts: [], wires: [next], notes: [] });
        this.mode = { kind: 'bend', wire: w.id, index: pick.segment, before, at: pick.at };
        doc.selectIds({ wires: [w.id] });
        this.updateBend(this.mode, p);
        return;
      }
      case 'hole':
      case 'leg': {
        this.startWire(pick.at, false);
        const w = this.mode;
        if (w.kind === 'wire') {
          w.cursor = this.grid(p);
          this.updateWire(w);
        }
        return;
      }
      case 'none':
        if (m.touch) {
          this.mode = { kind: 'pan', last: p };
          return;
        }
        this.mode = {
          kind: 'band',
          start: m.world,
          end: this.world(p),
          base: m.shift ? doc.selection : NO_SELECTION,
        };
        this.updateBand(this.mode);
        return;
    }
  }

  private abortDrag(): void {
    const m = this.mode;
    if (m.kind === 'move' && m.after) doc.preview(m.before);
    else if (m.kind === 'end' || m.kind === 'bend') doc.preview({ parts: [], wires: [m.before], notes: [] });
    else if (m.kind === 'resize') doc.preview({ parts: [], wires: [], notes: [m.before] });
    else return;
    this.mode = { kind: 'idle' };
    this.setOverlay({ strips: [], rings: [] });
  }

  // ---------------------------------------------------------------- moving

  private startMove(start: Pt, p: XY): void {
    const ids = selectionIds(doc.selection);
    const set = moveSet(doc.circuit, ids);
    const before = pickItems(doc.circuit, {
      parts: [...set.parts],
      notes: [...set.notes],
      wires: [...set.ends.keys()],
    });
    this.mode = { kind: 'move', start, delta: [0, 0], set, before, after: null };
    this.cursor = 'grabbing';
    this.updateMove(this.mode, p);
  }

  private updateMove(m: Extract<Mode, { kind: 'move' }>, p: XY): void {
    const [gx, gy] = this.grid(p);
    const [dx, dy] = this.settle(m.before, gx - m.start[0], gy - m.start[1]);
    if (dx === m.delta[0] && dy === m.delta[1] && m.after) return;
    m.delta = [dx, dy];
    m.after = transformItems(m.before, m.set, translate(dx, dy));
    doc.preview(m.after);
    this.showLanding(m.after.parts);
  }

  /** How far some items really go when they are moved so far: one part alone finds its holes. */
  private settle(items: Items, dx: number, dy: number): Pt {
    const [part] = items.parts;
    if (!part || items.parts.length > 1 || items.notes.length) return [Math.round(dx), Math.round(dy)];
    const [x, y] = this.scene.landing(part, part.x + dx, part.y + dy);
    return [x - part.x, y - part.y];
  }

  /** Ring where moved legs land: green in a hole or on something, amber when loose. */
  private showLanding(parts: PartInstance[]): void {
    const scene = this.scene;
    const rings: { at: Pt; tone: Tone }[] = [];
    const strips = new Set<string>();
    for (const part of parts) {
      if (part.type === 'breadboard') continue;
      for (const l of legsOf(part)) {
        const hole = scene.hole(l.x, l.y);
        if (hole) strips.add(hole.strip);
        const other =
          scene.endsAt.has(pointKey(l.x, l.y)) ||
          (scene.legsAt.get(pointKey(l.x, l.y)) ?? []).some((q) => q.part !== part.id);
        rings.push({ at: [l.x, l.y], tone: hole || other ? 'target' : 'warn' });
      }
    }
    this.setOverlay({ rings, strips: [...strips], hoverPart: null, hoverWire: null });
  }

  private endMove(m: Extract<Mode, { kind: 'move' }>): void {
    this.mode = { kind: 'idle' };
    this.cursor = 'default';
    this.setOverlay({ rings: [], strips: [] });
    if (!m.after || (m.delta[0] === 0 && m.delta[1] === 0)) return;
    const n = m.before.parts.length + m.before.notes.length;
    const label =
      n === 1 && m.before.parts[0] ? `Move ${this.scene.labels.get(m.before.parts[0].id) ?? 'part'}` : 'Move';
    doc.record(new ChangeItems(label, m.before, m.after));
    sfx.play('place');
  }

  // ---------------------------------------------------------------- wires

  private startWire(at: Pt, sticky: boolean): void {
    this.mode = { kind: 'wire', pts: [at], cursor: at, sticky };
    this.wiring = true;
    if (sticky) this.sayWiring();
    else this.status = 'Drop the wire on a hole or a leg.';
    sfx.play('select');
    this.updateWire(this.mode);
  }

  private sayWiring(): void {
    this.say(
      'Drawing a wire: click a hole or a leg to finish, click the bench to add a bend, Esc to cancel.',
      'Tap where it goes, or its start to give up.',
    );
  }

  private wireColorFor(a: Pt, b: Pt): number {
    if (this.wireColor !== 'auto') return this.wireColor;
    const sign = (p: Pt): '+' | '-' | null => {
      const scene = this.scene;
      const hole = scene.hole(p[0], p[1]);
      if (hole) {
        const strip = hole.strip.slice(hole.board.length + 1);
        if (strip.startsWith('top+') || strip.startsWith('bot+')) return '+';
        if (strip.startsWith('top-') || strip.startsWith('bot-')) return '-';
        return null;
      }
      for (const l of scene.legsAt.get(pointKey(p[0], p[1])) ?? []) {
        const s = scene.byId.get(l.part);
        const leg = s?.legs[l.leg];
        if (!s || !leg) continue;
        if (['battery', 'supply', 'solar', 'generator'].includes(s.part.type))
          return leg.name === '+' ? '+' : '-';
        if (s.part.type === 'ground') return '-';
      }
      return null;
    };
    // The leads of an instrument keep their own colours.
    for (const [x, y] of [a, b])
      for (const l of this.scene.legsAt.get(pointKey(x, y)) ?? []) {
        const s = this.scene.byId.get(l.part);
        const lead = LEADS[`${s?.part.type}.${s?.legs[l.leg]?.name}`];
        if (lead !== undefined) return lead;
      }
    const sa = sign(a);
    const sb = sign(b);
    if (sa === '+' || sb === '+') return SLOT.BRICK;
    if (sa === '-' || sb === '-') return SLOT.SKY;
    return SLOT.AMBER;
  }

  private updateWire(m: Extract<Mode, { kind: 'wire' }>): void {
    const scene = this.scene;
    const pts = [...m.pts, m.cursor];
    const strips = new Set<string>();
    for (const p of [m.pts[0]!, m.cursor]) {
      const hole = scene.hole(p[0], p[1]);
      if (hole) strips.add(hole.strip);
    }
    const target = this.connectable(m.cursor);
    this.setOverlay({
      wire: { pts, color: this.wireColorFor(m.pts[0]!, m.cursor) },
      strips: [...strips],
      rings: [{ at: m.cursor, tone: target ? 'target' : 'info' }],
    });
  }

  /** A point a wire end can plug into: a hole, a leg or another wire's end. */
  private connectable(p: Pt): boolean {
    const k = pointKey(p[0], p[1]);
    const scene = this.scene;
    return scene.holes.has(k) || scene.legsAt.has(k) || scene.endsAt.has(k);
  }

  private stickyClick(p: XY, e: PointerEvent): void {
    const m = this.mode;
    if (m.kind !== 'wire') return;
    const at = this.grid(p);
    const start = m.pts[0]!;
    const last = m.pts[m.pts.length - 1]!;
    if (at[0] === start[0] && at[1] === start[1] && m.pts.length === 1) {
      this.cancel();
      return;
    }
    if (this.connectable(at) || e.detail >= 2) {
      this.finishWire(m, at);
      return;
    }
    if (at[0] !== last[0] || at[1] !== last[1]) {
      m.pts.push(at);
      sfx.play('tick');
    }
    m.cursor = at;
    this.updateWire(m);
  }

  private releaseWire(m: Extract<Mode, { kind: 'wire' }>, p: XY): void {
    const at = this.grid(p);
    const start = m.pts[0]!;
    if (at[0] === start[0] && at[1] === start[1]) {
      // Let go where it started: keep drawing with clicks instead.
      m.sticky = true;
      this.sayWiring();
      return;
    }
    this.finishWire(m, at);
  }

  private finishWire(m: Extract<Mode, { kind: 'wire' }>, at: Pt): void {
    const start = m.pts[0]!;
    this.mode = { kind: 'idle' };
    this.wiring = false;
    this.setOverlay({ wire: null, strips: [], rings: [] });
    this.status = '';
    if (at[0] === start[0] && at[1] === start[1]) return;
    const wire = newWire(doc.circuit, start, at, this.wireColorFor(start, at), m.pts.slice(1));
    doc.run(new AddItems('Add wire', { parts: [], wires: [wire], notes: [] }));
    doc.selectIds({ wires: [wire.id] });
    sfx.play('connect');
    const loose = !this.connectable(at);
    this.status = loose
      ? 'The wire end is loose: drag it onto a hole or a leg to connect it.'
      : `Wired ${describePoint(this.scene, start[0], start[1])} to ${describePoint(this.scene, at[0], at[1])}.`;
  }

  private updateEnd(m: Extract<Mode, { kind: 'end' }>, p: XY): void {
    const at = this.grid(p);
    m.at = at;
    const next = cloneWire(m.before);
    next[m.end] = at;
    doc.preview({ parts: [], wires: [next], notes: [] });
    const hole = this.scene.hole(at[0], at[1]);
    this.setOverlay({
      strips: hole ? [hole.strip] : [],
      rings: [{ at, tone: this.connectableExcept(at, m.wire) ? 'target' : 'warn' }],
    });
  }

  private connectableExcept(p: Pt, wire: string): boolean {
    const k = pointKey(p[0], p[1]);
    const scene = this.scene;
    return (
      scene.holes.has(k) || scene.legsAt.has(k) || (scene.endsAt.get(k) ?? []).some((e) => e.wire !== wire)
    );
  }

  private endEnd(m: Extract<Mode, { kind: 'end' }>): void {
    this.mode = { kind: 'idle' };
    this.setOverlay({ strips: [], rings: [] });
    const other = m.end === 'a' ? m.before.b : m.before.a;
    const same = m.at[0] === m.before[m.end][0] && m.at[1] === m.before[m.end][1];
    if (same || (m.at[0] === other[0] && m.at[1] === other[1])) {
      doc.preview({ parts: [], wires: [m.before], notes: [] });
      return;
    }
    const after = doc.circuit.wires.find((w) => w.id === m.wire);
    if (!after) return;
    doc.record(
      new ChangeItems(
        'Re-plug wire',
        { parts: [], wires: [m.before], notes: [] },
        { parts: [], wires: [after], notes: [] },
      ),
    );
    sfx.play('connect');
  }

  private updateBend(m: Extract<Mode, { kind: 'bend' }>, p: XY): void {
    const at = this.grid(p);
    m.at = at;
    const w = doc.circuit.wires.find((q) => q.id === m.wire);
    if (!w?.path) return;
    const next = cloneWire(w);
    next.path = w.path.map((q, i) => (i === m.index ? at : q));
    doc.preview({ parts: [], wires: [next], notes: [] });
  }

  private endBend(m: Extract<Mode, { kind: 'bend' }>): void {
    this.mode = { kind: 'idle' };
    const w = doc.circuit.wires.find((q) => q.id === m.wire);
    if (!w) return;
    const next = cloneWire(w);
    const path = simplifyPath(w.a, w.path ?? [], w.b);
    if (path.length) next.path = path;
    else delete next.path;
    const changed = JSON.stringify(next.path ?? []) !== JSON.stringify(m.before.path ?? []);
    if (!changed) {
      doc.preview({ parts: [], wires: [m.before], notes: [] });
      return;
    }
    doc.preview({ parts: [], wires: [next], notes: [] });
    doc.record(
      new ChangeItems(
        'Bend wire',
        { parts: [], wires: [m.before], notes: [] },
        { parts: [], wires: [next], notes: [] },
      ),
    );
    sfx.play('tick');
  }

  private removeBend(id: string, index: number): void {
    const w = doc.circuit.wires.find((q) => q.id === id);
    if (!w?.path) return;
    const next = cloneWire(w);
    const path = w.path.filter((_, i) => i !== index);
    if (path.length) next.path = path;
    else delete next.path;
    doc.run(
      new ChangeItems(
        'Straighten wire',
        { parts: [], wires: [w], notes: [] },
        { parts: [], wires: [next], notes: [] },
      ),
    );
    sfx.play('tick');
  }

  // ---------------------------------------------------------------- notes

  private updateResize(m: Extract<Mode, { kind: 'resize' }>, p: XY): void {
    const w = this.world(p);
    const note = doc.circuit.notes.find((n) => n.id === m.note);
    if (!note) return;
    const nw = Math.max(6, Math.round(w.x - note.x));
    const nh = Math.max(3, Math.round(w.y - note.y));
    if (nw === note.w && nh === note.h) return;
    doc.preview({ parts: [], wires: [], notes: [{ ...note, w: nw, h: nh }] });
  }

  private endResize(m: Extract<Mode, { kind: 'resize' }>): void {
    this.mode = { kind: 'idle' };
    const note = doc.circuit.notes.find((n) => n.id === m.note);
    if (!note || (note.w === m.before.w && note.h === m.before.h)) return;
    doc.record(
      new ChangeItems(
        'Resize note',
        { parts: [], wires: [], notes: [m.before] },
        { parts: [], wires: [], notes: [note] },
      ),
    );
  }

  addNoteAtCenter(): void {
    const c = this.camera.toWorld(this.width / 2, this.height / 2);
    const note = newNote(doc.circuit, c.x - 6, c.y - 2);
    doc.run(new AddItems('Add note', { parts: [], wires: [], notes: [note] }));
    doc.selectIds({ notes: [note.id] });
    sfx.play('place');
    this.hooks.editNote?.(note.id);
  }

  // ---------------------------------------------------------------- rubber band

  private updateBand(m: Extract<Mode, { kind: 'band' }>): void {
    const r = rectFrom(m.start, m.end);
    const inside = this.scene.inRect(r);
    doc.select(union(m.base, selectionOf(inside)));
    this.setOverlay({ band: r });
  }

  // ---------------------------------------------------------------- placing from the drawer

  /** Start placing a new part: it follows the pointer until a click (or a drop) puts it down. */
  beginPlace(type: string, props: Props = {}, dragging = false): void {
    this.cancel();
    this.mode = { kind: 'place', type, props, rot: 0, at: null, dragging, moved: false };
    this.placing = true;
    this.say(
      'Click the bench to put it down (Shift to place several, R to turn). Esc cancels.',
      'Tap the bench to put it down, or hold it there to see how it fits.',
    );
    this.cursor = 'copy';
  }

  /** Pointer moves while dragging a card from the drawer (the card has the capture). */
  placeMove(e: PointerEvent): void {
    const m = this.mode;
    if (m.kind !== 'place') return;
    m.moved = true;
    const p = this.local(e);
    if (this.inside(p)) this.updateGhost(p);
    else this.setOverlay({ ghost: null, rings: [], strips: [] });
  }

  placeUp(e: PointerEvent): void {
    this.pointerUp(e);
  }

  /** A new part, held by the middle of its body. */
  private ghostPart(type: string, props: Props, rot: Rot, p: XY): PartInstance {
    const def = PART_DEFS[type];
    const probe: PartInstance = {
      ...{ id: 'ghost', type, x: 0, y: 0, rot },
      props: def ? resolveProps(def, props) : { ...props },
    };
    const body = bodyOf(probe);
    const w = this.world(p);
    [probe.x, probe.y] = this.scene.landing(probe, w.x - (body.x + body.w / 2), w.y - (body.y + body.h / 2));
    return probe;
  }

  private updateGhost(p: XY): void {
    const m = this.mode;
    if (m.kind !== 'place') return;
    const ghost = this.ghostPart(m.type, m.props, m.rot, p);
    m.at = [ghost.x, ghost.y];
    this.overlay = { ...this.overlay, ghost: { parts: [ghost], wires: [] } };
    this.showLanding([ghost]);
  }

  private finishPlace(keep: boolean): void {
    const m = this.mode;
    if (m.kind !== 'place' || !m.at) return;
    const part = newPart(doc.circuit, m.type, m.at[0], m.at[1], m.props, m.rot);
    doc.run(
      new AddItems(`Place ${PART_DEFS[m.type]?.name.toLowerCase() ?? 'part'}`, {
        parts: [part],
        wires: [],
        notes: [],
      }),
    );
    doc.selectIds({ parts: [part.id] });
    sfx.play('place');
    if (keep) {
      m.dragging = false;
      return;
    }
    this.endPlacing();
    const what = partTitle(part, part.label ?? part.id);
    this.say(`${what}. Drag it to move it, R turns it.`, `${what}. Drag it to move it.`);
  }

  private endPlacing(): void {
    this.mode = { kind: 'idle' };
    this.placing = false;
    this.cursor = 'default';
    this.setOverlay({ ghost: null, rings: [], strips: [] });
  }

  /** Place a part in the middle of the view (keyboard users, the drawer's Enter key). */
  placeAtCenter(type: string, props: Props = {}): string | null {
    this.cancel();
    const { x, y } = this.ghostPart(type, props, 0, { x: this.width / 2, y: this.height / 2 });
    const part = newPart(doc.circuit, type, x, y, props);
    doc.run(
      new AddItems(`Place ${PART_DEFS[type]?.name.toLowerCase() ?? 'part'}`, {
        parts: [part],
        wires: [],
        notes: [],
      }),
    );
    doc.selectIds({ parts: [part.id] });
    sfx.play('place');
    this.redraw();
    return part.id;
  }

  // ---------------------------------------------------------------- clipboard

  copy(): boolean {
    const ids = selectionIds(doc.selection);
    if (!selectionSize(doc.selection)) return false;
    clipboard = pickItems(doc.circuit, ids);
    this.status = `Copied ${itemCount(clipboard)} item${itemCount(clipboard) === 1 ? '' : 's'}.`;
    return true;
  }

  cut(): void {
    if (this.copy()) this.deleteSelection('Cut');
  }

  /** Paste: the copies follow the pointer until a click puts them down. */
  paste(): void {
    if (!clipboard || !itemCount(clipboard)) {
      this.status = 'Nothing to paste: copy something first (Ctrl+C).';
      return;
    }
    this.cancel();
    this.mode = { kind: 'paste', items: clipboard, at: null };
    this.placing = true;
    this.say('Click the bench to put the copies down. Esc cancels.', 'Tap the bench to put the copies down.');
    if (this.lastPointer && this.inside(this.lastPointer)) this.updatePaste(this.lastPointer);
    else this.updatePaste({ x: this.width / 2, y: this.height / 2 });
  }

  private updatePaste(p: XY): void {
    const m = this.mode;
    if (m.kind !== 'paste') return;
    const r = itemsBounds(m.items);
    if (!r) return;
    const w = this.world(p);
    const [dx, dy] = this.settle(m.items, w.x - (r.x + r.w / 2), w.y - (r.y + r.h / 2));
    m.at = [dx, dy];
    const moved = pasteItems(doc.circuit, m.items, dx, dy);
    this.setOverlay({ ghost: { parts: moved.parts, wires: moved.wires } });
  }

  private finishPaste(): void {
    const m = this.mode;
    if (m.kind !== 'paste' || !m.at) return;
    const items = pasteItems(doc.circuit, m.items, m.at[0], m.at[1]);
    doc.run(new AddItems('Paste', items));
    doc.selectIds({
      parts: items.parts.map((p) => p.id),
      wires: items.wires.map((w) => w.id),
      notes: items.notes.map((n) => n.id),
    });
    sfx.play('place');
    this.endPlacing();
  }

  /** Copies of the selection, two holes down and to the right. */
  duplicate(): void {
    const ids = selectionIds(doc.selection);
    if (!selectionSize(doc.selection)) return;
    const items = pasteItems(doc.circuit, pickItems(doc.circuit, ids), 2, 2);
    doc.run(new AddItems('Duplicate', items));
    doc.selectIds({
      parts: items.parts.map((p) => p.id),
      wires: items.wires.map((w) => w.id),
      notes: items.notes.map((n) => n.id),
    });
    sfx.play('place');
  }

  // ---------------------------------------------------------------- fixing things

  /** Carry out a fix that was suggested: get a part out of the drawer, or change what is there. */
  fix(action: FixAction): void {
    if (action.kind === 'change') return this.change(action.label, action.changes);
    this.beginPlace(action.type, action.props);
    sfx.play('select');
  }

  /** Put new parts in the place of broken ones. */
  replace(ids: string[]): void {
    const one = ids.length === 1 ? (this.scene.labels.get(ids[0]!) ?? 'part') : `${ids.length} parts`;
    this.change(
      `Replace ${one}`,
      ids.map((part) => ({ part })),
    );
  }

  private change(label: string, changes: PartChange[]): void {
    this.cancel();
    const edit = changedParts(doc.circuit, changes);
    if (!edit) return;
    doc.run(new ChangeItems(label, edit.before, edit.after));
    sfx.play('place');
    this.status = `Done: ${label.charAt(0).toLowerCase()}${label.slice(1)}. Ctrl+Z takes it back.`;
  }

  // ---------------------------------------------------------------- selection edits

  deleteSelection(label = 'Delete'): void {
    const s = doc.selection;
    if (!selectionSize(s)) return;
    const one = s.parts.size === 1 && selectionSize(s) === 1 ? this.scene.labels.get([...s.parts][0]!) : null;
    const cmd = new RemoveItems(one ? `${label} ${one}` : label, doc.circuit, selectionIds(s));
    if (!cmd.count) return;
    doc.run(cmd);
    doc.clearSelection();
    sfx.play('remove');
  }

  /** Turn the selection a quarter turn (a lone part turns about its first leg). */
  rotateSelection(dir: 1 | -1 = 1): void {
    const m = this.mode;
    if (m.kind === 'place') {
      m.rot = ((m.rot + (dir > 0 ? 1 : 3)) % 4) as Rot;
      if (this.lastPointer) this.updateGhost(this.lastPointer);
      sfx.play('tick');
      return;
    }
    const ids = selectionIds(doc.selection);
    if (!ids.parts.length && !ids.wires.length) return;
    const set = moveSet(doc.circuit, ids);
    const pivot = pivotOf(doc.circuit, set, ids);
    if (!pivot) return;
    const before = pickItems(doc.circuit, {
      parts: [...set.parts],
      notes: [...set.notes],
      wires: [...set.ends.keys()],
    });
    const after = transformItems(before, set, turnAbout(pivot[0], pivot[1], dir));
    doc.run(new ChangeItems('Turn', before, after));
    sfx.play('tick');
  }

  /** Move the selection by whole holes (arrow keys). Successive nudges are one undo step. */
  nudge(dx: number, dy: number): boolean {
    const ids = selectionIds(doc.selection);
    if (!selectionSize(doc.selection)) return false;
    const set = moveSet(doc.circuit, ids);
    const before = pickItems(doc.circuit, {
      parts: [...set.parts],
      notes: [...set.notes],
      wires: [...set.ends.keys()],
    });
    const after = transformItems(before, set, translate(dx, dy));
    const key = `nudge:${ids.parts.join()}|${ids.wires.join()}|${ids.notes.join()}`;
    doc.run(new ChangeItems('Nudge', before, after, key));
    return true;
  }

  selectAll(): void {
    const c = doc.circuit;
    doc.selectIds({
      parts: c.parts.map((p) => p.id),
      wires: c.wires.map((w) => w.id),
      notes: c.notes.map((n) => n.id),
    });
  }

  /** Visit the parts one by one ([ and ]), for keyboard users. */
  cycle(dir: 1 | -1): void {
    const parts = doc.circuit.parts;
    if (!parts.length) return;
    const current = doc.selectedPart;
    const i = current ? parts.findIndex((p) => p.id === current) : -1;
    const next = parts[(i + dir + parts.length) % parts.length]!;
    doc.selectIds({ parts: [next.id] });
    this.focusParts([next.id], false);
    const s = this.scene.byId.get(next.id);
    if (s) this.status = partTitle(s.part, s.label);
  }

  // ---------------------------------------------------------------- keys

  keyDown(e: KeyboardEvent): boolean {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (k === ' ') {
      if (!this.space) {
        this.space = true;
        this.cursor = 'grab';
      }
      return true;
    }
    if (k === 'Escape') {
      if (this.mode.kind !== 'idle') this.cancel();
      else doc.clearSelection();
      return true;
    }
    if (mod) {
      switch (k.toLowerCase()) {
        case 'a':
          this.selectAll();
          return true;
        case 'c':
          return this.copy();
        case 'x':
          this.cut();
          return true;
        case 'v':
          this.paste();
          return true;
        case 'd':
          this.duplicate();
          return true;
        default:
          return false;
      }
    }
    if (e.altKey) return false;
    const m = this.mode;
    if (k === 'Enter') {
      if (m.kind === 'wire') {
        this.finishWire(m, m.cursor);
        return true;
      }
      const id = doc.selectedPart;
      if (id) {
        this.hooks.inspect?.(id);
        return true;
      }
      return false;
    }
    if (k === 'Delete' || k === 'Backspace') {
      this.deleteSelection();
      return true;
    }
    if (k === 'r' || k === 'R') {
      this.rotateSelection(e.shiftKey ? -1 : 1);
      return true;
    }
    if (k === '[' || k === ']') {
      this.cycle(k === ']' ? 1 : -1);
      return true;
    }
    if (k === '+' || k === '=') {
      this.zoom(1);
      return true;
    }
    if (k === '-' || k === '_') {
      this.zoom(-1);
      return true;
    }
    if (k === '0') {
      this.fit();
      return true;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = arrows[k];
    if (dir) {
      const step = e.shiftKey ? 5 : 1;
      if (m.kind === 'idle' && this.nudge(dir[0] * step, dir[1] * step)) return true;
      this.camera.panBy(-dir[0] * 40 * step, -dir[1] * 40 * step);
      this.redraw();
      return true;
    }
    return false;
  }

  keyUp(e: KeyboardEvent): void {
    if (e.key === ' ') {
      this.space = false;
      if (this.mode.kind !== 'pan') this.cursor = 'default';
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      doc.seal();
  }

  /** Stop whatever is going on (placing, wiring, dragging) and put things back. */
  cancel(): void {
    this.holding = false;
    this.waiting = null;
    this.abortDrag();
    const m = this.mode;
    if (m.kind === 'place' || m.kind === 'paste') this.endPlacing();
    if (m.kind === 'wire') {
      this.mode = { kind: 'idle' };
      this.wiring = false;
      this.setOverlay({ wire: null, rings: [], strips: [] });
    }
    if (m.kind === 'band') this.setOverlay({ band: null });
    this.mode = { kind: 'idle' };
    this.placing = false;
    this.wiring = false;
    this.status = '';
  }

  // ---------------------------------------------------------------- view

  zoom(dir: 1 | -1): void {
    this.camera.step(dir, this.width / 2, this.height / 2);
    this.redraw();
  }

  fit(): void {
    this.camera.fit(this.scene.bounds(), this.width, this.height);
    this.redraw();
  }

  /** More or less room for the bench: its middle stays in the middle, and selected parts in view. */
  resize(width: number, height: number): void {
    const ids = [...doc.selection.parts];
    const seen = this.inView(this.around(ids));
    if (this.width && this.height) this.camera.panBy((width - this.width) / 2, (height - this.height) / 2);
    this.width = width;
    this.height = height;
    if (seen && width && height) this.focusParts(ids, false);
  }

  /** Bring some parts into view (and zoom in on them when `zoom` is set). */
  focusParts(ids: string[], zoom = true): void {
    const r = this.around(ids);
    if (!r) return;
    if (zoom) this.camera.fit(r, this.width, this.height, 6, 40);
    else if (!this.inView(r)) this.camera.centerOn(r.x + r.w / 2, r.y + r.h / 2, this.width, this.height);
    this.redraw();
  }

  /** The room some parts take on the bench. */
  private around(ids: string[]): Rect | null {
    return around(ids.flatMap((id) => this.scene.byId.get(id)?.body ?? []));
  }

  private inView(r: Rect | null): boolean {
    const view = this.camera.viewRect(this.width, this.height);
    return (
      !!r && r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h
    );
  }
}

function rectFrom(a: XY, b: XY): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

function within(r: Rect, p: XY): boolean {
  return p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
}
