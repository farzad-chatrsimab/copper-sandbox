/**
 * The bench camera: which part of the (endless) bench is on screen, and how many CSS
 * pixels one grid cell (one 0.1" hole pitch) takes. Zoom snaps to a ladder of sizes so the
 * pixel art stays crisp.
 */
import type { Rect } from '../../engine';

export interface XY {
  x: number;
  y: number;
}

/** CSS pixels per grid cell. Multiples of 8 keep every art pixel whole. */
export const ZOOM_STEPS = [4, 6, 8, 12, 16, 24, 32, 40, 48, 64, 80];
export const DEFAULT_ZOOM = 24;
/** Below this zoom parts are drawn as plain blocks. */
export const LOD_BLOCKS = 7;
/** At or above this zoom hole letters appear, and the labels of all parts (not only names that were chosen). */
export const LOD_DETAIL = 16;

export class Camera {
  /** Bench (cell) coordinates of the screen's top-left corner. */
  x = 0;
  y = 0;
  zoom = DEFAULT_ZOOM;

  toScreen(x: number, y: number): XY {
    return { x: (x - this.x) * this.zoom, y: (y - this.y) * this.zoom };
  }

  toWorld(sx: number, sy: number): XY {
    return { x: sx / this.zoom + this.x, y: sy / this.zoom + this.y };
  }

  /** Move the view by a screen distance (dragging the bench). */
  panBy(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  /** Change zoom, keeping the bench point under (sx, sy) where it is. */
  zoomAt(zoom: number, sx: number, sy: number): void {
    const z = Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1]!, Math.max(ZOOM_STEPS[0]!, zoom));
    const before = this.toWorld(sx, sy);
    this.zoom = z;
    this.x = before.x - sx / z;
    this.y = before.y - sy / z;
  }

  /** One step up (+1) or down (−1) the zoom ladder. */
  step(dir: 1 | -1, sx: number, sy: number): void {
    const i = nearestStep(this.zoom);
    this.zoomAt(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, i + dir))]!, sx, sy);
  }

  /** Show `bounds` in a `w`×`h` viewport, as big as fits (never above `max` px per cell). */
  fit(bounds: Rect | null, w: number, h: number, pad = 2, max = 40): void {
    if (!bounds || w <= 0 || h <= 0) {
      this.zoom = DEFAULT_ZOOM;
      this.x = -w / 2 / this.zoom;
      this.y = -h / 2 / this.zoom;
      return;
    }
    const ideal = Math.min(w / (bounds.w + pad * 2), h / (bounds.h + pad * 2), max);
    let zoom = ZOOM_STEPS[0]!;
    for (const z of ZOOM_STEPS) if (z <= ideal) zoom = z;
    this.zoom = zoom;
    this.x = bounds.x + bounds.w / 2 - w / 2 / zoom;
    this.y = bounds.y + bounds.h / 2 - h / 2 / zoom;
  }

  centerOn(x: number, y: number, w: number, h: number): void {
    this.x = x - w / 2 / this.zoom;
    this.y = y - h / 2 / this.zoom;
  }

  /** The bench area visible in a `w`×`h` viewport. */
  viewRect(w: number, h: number): Rect {
    return { x: this.x, y: this.y, w: w / this.zoom, h: h / this.zoom };
  }
}

export function nearestStep(zoom: number): number {
  let best = 0;
  for (let i = 0; i < ZOOM_STEPS.length; i++) {
    if (Math.abs(ZOOM_STEPS[i]! - zoom) < Math.abs(ZOOM_STEPS[best]! - zoom)) best = i;
  }
  return best;
}
