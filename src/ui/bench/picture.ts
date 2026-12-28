/** Pictures of a whole circuit on a canvas of their own: to look at, not to work on. */
import { Lab } from '../../content/lab';
import type { Circuit, Rect } from '../../engine';
import { NO_SELECTION } from '../state/selection';
import { Camera, ZOOM_STEPS } from './camera';
import { Flow, liveFrame, segments, type LiveFrame, type LiveStyle } from './live';
import { AP } from './painter';
import { emptyOverlay, render } from './render';
import { around, Scene } from './scene';
import { pace, Smoke, smoking } from './smoke';

/** The circuit half a second after power on, or at a moment of its own. */
export function atMoment(
  circuit: Circuit,
  moment?: (lab: Lab) => void,
): { circuit: Circuit; live: LiveFrame } {
  const lab = new Lab(circuit);
  if (moment) moment(lab);
  else lab.run(0.5);
  // (Readings are about the time since the last one: a short one is a moment.)
  lab.run(1 / 60);
  return { circuit: lab.circuit, live: liveFrame(lab.frame, lab.netlist) };
}

/** The room that everything but breadboards, batteries and notes takes. */
const gist = (scene: Scene): Rect | null =>
  around(
    scene.items.filter((s) => !['battery', 'supply', 'ground'].includes(s.part.type)).map((s) => s.body),
  );

export interface PictureInput {
  /** In pixels of the canvas. */
  width: number;
  height: number;
  live?: LiveFrame | null;
  /** Pixels to a cell; as big as it gets when left out. */
  zoom?: number;
  style?: Partial<LiveStyle>;
}

/** A circuit to be drawn again and again while it runs: its dots, its smoke and its motors go on. */
export class Picture {
  private scene: Scene;
  private readonly bounds: Rect | null;
  private readonly flow = new Flow();
  private readonly smoke = new Smoke();
  /** How long it has been moving (s). */
  private clock = 0;

  constructor(
    private readonly circuit: Circuit,
    /** Go as near as the parts allow: what is left over of the breadboard and the battery may be cut off. */
    closeUp = false,
    /** Cells left free on every side. */
    private readonly pad = 1,
  ) {
    this.scene = new Scene(circuit);
    this.bounds = (closeUp && gist(this.scene)) || this.scene.bounds();
  }

  /** A part has other settings now, or broke. */
  refresh(): void {
    this.scene = new Scene(this.circuit);
  }

  /** Something broke with a flash. */
  pop(part: string): void {
    this.smoke.pop(part);
  }

  /** Let dots and smoke go on for so many seconds, or hold them still (`null`). */
  advance(live: LiveFrame, dt: number | null, electrons: boolean, speed = 1): void {
    const sources = smoking(this.scene, live);
    if (dt === null) return this.smoke.still(sources, false);
    this.clock += dt;
    this.flow.advance(segments(this.scene, live), dt, electrons);
    this.smoke.advance(sources, dt * pace(speed));
  }

  /**
   * How a picture of this width comes out: pixels to a cell, and its height. Pixels of the art are
   * always as big as each other, unless there is no room for that.
   */
  size(width: number, most: number): [zoom: number, height: number] {
    const [w, h] = [(this.bounds?.w ?? 1) + 2 * this.pad, (this.bounds?.h ?? 1) + 2 * this.pad];
    const zoom = Math.min(most, width / w);
    const even = zoom < 2 * AP ? Math.max(2, Math.floor(zoom)) : Math.floor(zoom / AP) * AP;
    return [even, Math.round(h * even)];
  }

  draw(ctx: CanvasRenderingContext2D, input: PictureInput): void {
    const { width, height, live = null, style } = input;
    const camera = new Camera();
    const { bounds, pad, scene } = this;
    camera.fit(bounds, width, height, pad);
    if (bounds) {
      // Not bound to the bench's zoom steps: as big as it gets with whole pixels. (Two parts
      // alone don't fill a picture, though: at least 20 cells of the bench are in it.)
      const cells = Math.max((bounds.w + 2 * pad) / width, (bounds.h + 2 * pad) / height, 20 / width);
      camera.zoom = input.zoom ?? Math.min(ZOOM_STEPS.at(-1)!, Math.max(2, Math.floor(1 / cells)));
      camera.centerOn(bounds.x + bounds.w / 2, bounds.y + bounds.h / 2, width, height);
    }
    render(ctx, {
      scene,
      camera,
      width,
      height,
      dpr: 1,
      selection: NO_SELECTION,
      overlay: emptyOverlay(),
      lit: null,
      badges: new Map(),
      labels: false,
      minimap: false,
      live: live && {
        frame: live,
        segments: segments(scene, live),
        flow: this.flow,
        smoke: this.smoke,
        style: { volts: true, dots: false, electrons: false, clock: this.clock, speed: 1, ...style },
      },
    });
  }
}
