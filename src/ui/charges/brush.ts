/**
 * Pixel art that never stands still: the landscape of the charges is drawn anew for every frame, in
 * whole art pixels (8 to a cell) and palette colours, straight onto the screen.
 */
import { drawText, textWidth } from '../../assets/font3x5';
import type { Pt } from '../../engine';
import { color } from '../../styles/tokens';
import type { Camera } from '../bench/camera';
import { AP } from '../bench/painter';

/** Cells to art pixels. */
export const px = (cells: number): number => Math.round(cells * AP);

export class Brush {
  /** Screen pixels per art pixel. */
  readonly k: number;
  private readonly ox: number;
  private readonly oy: number;

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly cam: Camera,
  ) {
    this.k = cam.zoom / AP;
    this.ox = -cam.x * cam.zoom;
    this.oy = -cam.y * cam.zoom;
  }

  rect(x: number, y: number, w: number, h: number, slot: number, alpha = 1): void {
    if (w <= 0 || h <= 0 || alpha <= 0) return;
    const { ctx, k } = this;
    const x0 = Math.round(this.ox + x * k);
    const y0 = Math.round(this.oy + y * k);
    ctx.fillStyle = color(slot);
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.fillRect(
      x0,
      y0,
      Math.max(1, Math.round(this.ox + (x + w) * k) - x0),
      Math.max(1, Math.round(this.oy + (y + h) * k) - y0),
    );
    if (alpha < 1) ctx.globalAlpha = 1;
  }

  /** A line of whole pixels, `nib` of them high. */
  line(x0: number, y0: number, x1: number, y1: number, slot: number, nib = 1, alpha = 1): void {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    // Pixels in one row are drawn in one go.
    let from = Math.round(x0);
    let row = Math.round(y0);
    let last = from;
    const flush = (): void => {
      const a = Math.min(from, last);
      this.rect(a, row, Math.abs(last - from) + (nib > 1 ? nib : 1), nib, slot, alpha);
    };
    for (let i = 1; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n);
      const y = Math.round(y0 + ((y1 - y0) * i) / n);
      if (y !== row) {
        flush();
        from = x;
        row = y;
      }
      last = x;
    }
    flush();
  }

  /** A ring of pixels (or a disc, when it is as thick as its radius). */
  ring(cx: number, cy: number, r: number, thick: number, slot: number, alpha = 1): void {
    const outer = (r + 0.3) ** 2;
    const inner = Math.max(0, r - thick + 0.3) ** 2;
    for (let y = -Math.ceil(r); y <= r; y++) {
      let from: number | null = null;
      for (let x = -Math.ceil(r); x <= Math.ceil(r) + 1; x++) {
        const d = x * x + y * y;
        const on = d <= outer && (d >= inner || thick >= r) && x <= r;
        if (on && from === null) from = x;
        if (!on && from !== null) {
          this.rect(cx + from, cy + y, x - from, 1, slot, alpha);
          from = null;
        }
      }
    }
  }

  text(
    s: string,
    x: number,
    y: number,
    slot: number,
    align: 'left' | 'center' | 'right' = 'left',
    size = 1,
  ): void {
    const w = textWidth(s) * size;
    const at = align === 'left' ? x : align === 'right' ? x - w : x - Math.floor(w / 2);
    drawText(
      this.ctx,
      s,
      Math.round(this.ox + at * this.k),
      Math.round(this.oy + y * this.k),
      color(slot),
      this.k * size,
    );
  }
}

/** Points every cell along a path, starting `phase` (0 to 1) of a cell into it. */
export function beads(pts: readonly Pt[], phase: number): Pt[] {
  const out: Pt[] = [];
  let left = phase;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!;
    const [bx, by] = pts[i]!;
    const len = Math.hypot(bx - ax, by - ay);
    for (; left < len; left++) out.push([ax + ((bx - ax) * left) / len, ay + ((by - ay) * left) / len]);
    left -= len;
  }
  return out;
}
