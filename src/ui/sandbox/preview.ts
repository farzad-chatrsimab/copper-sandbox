/**
 * A Svelte action that paints a part's pixel-art sprite into a `<canvas>`, scaled to fit a
 * box. Used by the parts drawer and the inspector. Repaints when the theme changes.
 */
import { PART_DEFS, resolveProps, type Props } from '../../engine';
import { onPaletteChange } from '../../styles/tokens';
import { partSprite } from '../bench/sprites';

export interface PreviewOptions {
  type: string;
  props?: Props;
  /** Largest width/height in CSS pixels. */
  box?: number;
}

export function paintPreview(canvas: HTMLCanvasElement, opts: PreviewOptions): void {
  const def = PART_DEFS[opts.type];
  const props = def ? resolveProps(def, opts.props ?? {}) : { ...opts.props };
  const sprite = partSprite({ id: 'preview', type: opts.type, x: 0, y: 0, rot: 0, props });
  const ctx = canvas.getContext('2d');
  if (!ctx || !sprite) return;
  const box = opts.box ?? 48;
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const fit = Math.min((box * dpr) / sprite.w, (box * dpr) / sprite.h);
  // Whole-number scales keep the art crisp; shrinking needs smoothing to stay readable.
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  canvas.width = Math.max(1, Math.round(sprite.w * scale));
  canvas.height = Math.max(1, Math.round(sprite.h * scale));
  canvas.style.width = `${canvas.width / dpr}px`;
  canvas.style.height = `${canvas.height / dpr}px`;
  ctx.imageSmoothingEnabled = scale < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(sprite.canvas, 0, 0, canvas.width, canvas.height);
}

export function partPreview(canvas: HTMLCanvasElement, opts: PreviewOptions) {
  let current = opts;
  paintPreview(canvas, current);
  const off = onPaletteChange(() => paintPreview(canvas, current));
  return {
    update(next: PreviewOptions) {
      current = next;
      paintPreview(canvas, current);
    },
    destroy() {
      off();
    },
  };
}
