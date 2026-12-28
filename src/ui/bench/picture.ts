/** A picture of a whole circuit on a canvas of its own: for galleries, not for working on. */
import { Lab } from '../../content/lab';
import type { Circuit, Rect } from '../../engine';
import { NO_SELECTION } from '../state/selection';
import { Camera, ZOOM_STEPS } from './camera';
import { Flow, liveFrame, type LiveFrame } from './live';
import { emptyOverlay, render, type LiveDraw } from './render';
import { around, Scene } from './scene';
import { Smoke } from './smoke';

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

export interface PictureInput {
  circuit: Circuit;
  /** In pixels of the canvas. */
  width: number;
  height: number;
  live?: LiveFrame | null;
  /** Cells left free on every side. */
  pad?: number;
  /** Go as near as the parts allow: what is left over of the breadboard and the battery may be cut off. */
  closeUp?: boolean;
}

/** The room that everything but breadboards, batteries and notes takes. */
const gist = (scene: Scene): Rect | null =>
  around(
    scene.items.filter((s) => !['battery', 'supply', 'ground'].includes(s.part.type)).map((s) => s.body),
  );

export function drawPicture(ctx: CanvasRenderingContext2D, input: PictureInput): void {
  const { circuit, width, height, live = null, pad = 1, closeUp = false } = input;
  const scene = new Scene(circuit);
  const camera = new Camera();
  const bounds = (closeUp && gist(scene)) || scene.bounds();
  camera.fit(bounds, width, height, pad);
  if (bounds) {
    // Not bound to the bench's zoom steps: as big as it gets with whole pixels. (Two parts
    // alone don't fill a picture, though: at least 20 cells of the bench are in it.)
    const cells = Math.max((bounds.w + 2 * pad) / width, (bounds.h + 2 * pad) / height, 20 / width);
    camera.zoom = Math.min(ZOOM_STEPS.at(-1)!, Math.max(2, Math.floor(1 / cells)));
    camera.centerOn(bounds.x + bounds.w / 2, bounds.y + bounds.h / 2, width, height);
  }
  const draw: LiveDraw | null = live && {
    frame: live,
    segments: [],
    flow: new Flow(),
    smoke: new Smoke(),
    style: { volts: true, dots: false, electrons: false, clock: 0, speed: 1 },
  };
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
    live: draw,
  });
}
