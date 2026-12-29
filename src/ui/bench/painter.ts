/**
 * A tiny pixel painter: the tools all the art on the bench is made with. Everything is in
 * "art pixels", 8 to a grid cell, and in the 16 colours of the active palette.
 */
import { drawText, textWidth } from '../../assets/font3x5';
import { SLOT } from '../../styles/palette';
import type { Props } from '../../engine';
import { color } from '../../styles/tokens';
import type { Camera } from './camera';

/** Art pixels per grid cell. */
export const AP = 8;

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface Sprite {
  canvas: SpriteCanvas;
  /** Where the part's anchor (its first leg) is inside the sprite, in art pixels. */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

const {
  VOID,
  INK,
  SLATE,
  STEEL,
  FOG,
  BONE,
  MAT,
  GRID,
  LIME,
  AMBER,
  COPPER,
  BRICK,
  SKY,
  BROWN,
  VIOLET,
  PATINA,
} = SLOT;

/** A lighter and a darker neighbour for each colour, for edges and shading. */
const LIGHT: Record<number, number> = {
  [VOID]: SLATE,
  [INK]: SLATE,
  [SLATE]: STEEL,
  [STEEL]: FOG,
  [FOG]: BONE,
  [BONE]: BONE,
  [MAT]: GRID,
  [GRID]: PATINA,
  [LIME]: BONE,
  [AMBER]: BONE,
  [COPPER]: AMBER,
  [BRICK]: COPPER,
  [SKY]: BONE,
  [BROWN]: COPPER,
  [VIOLET]: BONE,
  [PATINA]: BONE,
};
const DARK: Record<number, number> = {
  [VOID]: VOID,
  [INK]: VOID,
  [SLATE]: INK,
  [STEEL]: SLATE,
  [FOG]: STEEL,
  [BONE]: FOG,
  [MAT]: VOID,
  [GRID]: MAT,
  [LIME]: GRID,
  [AMBER]: COPPER,
  [COPPER]: BROWN,
  [BRICK]: BROWN,
  [SKY]: GRID,
  [BROWN]: SLATE,
  [VIOLET]: SLATE,
  [PATINA]: GRID,
};

export const lighter = (c: number) => LIGHT[c] ?? BONE;
export const darker = (c: number) => DARK[c] ?? VOID;

export function makeCanvas(w: number, h: number): { canvas: SpriteCanvas; ctx: Ctx2D } {
  const W = Math.max(1, Math.ceil(w));
  const H = Math.max(1, Math.ceil(h));
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(W, H);
    return { canvas, ctx: canvas.getContext('2d')! };
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return { canvas, ctx: canvas.getContext('2d')! };
}

export type Inside = (x: number, y: number) => boolean;

/** A tiny pixel painter: everything is in whole art pixels. */
export class Painter {
  constructor(readonly ctx: Ctx2D) {}

  rect(x: number, y: number, w: number, h: number, c: number): void {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = color(c);
    this.ctx.fillRect(x, y, w, h);
  }

  px(x: number, y: number, c: number): void {
    this.rect(x, y, 1, 1, c);
  }

  /** A 2-pixel metal leg running down from y0 to y1, centred on the grid line x. */
  vlead(x: number, y0: number, y1: number): void {
    this.rect(x - 1, y0, 1, y1 - y0, FOG);
    this.rect(x, y0, 1, y1 - y0, STEEL);
  }

  /** A 2-pixel metal lead running across from x0 to x1, centred on the grid line y. */
  hlead(x0: number, x1: number, y: number): void {
    this.rect(x0, y - 1, x1 - x0, 1, FOG);
    this.rect(x0, y, x1 - x0, 1, STEEL);
  }

  /**
   * Fill a shape given by a predicate: a dark outline, a light first row, a shaded last
   * row and `fill` in between. The look of almost every part body.
   */
  blob(
    x0: number,
    y0: number,
    w: number,
    h: number,
    inside: Inside,
    fill: number,
    outline: number = VOID,
  ): void {
    const light = lighter(fill);
    const dark = darker(fill);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!inside(x, y)) continue;
        const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
        let c = fill;
        if (edge) c = outline;
        else if (!inside(x, y - 2)) c = light;
        else if (!inside(x, y + 2)) c = dark;
        this.px(x0 + x, y0 + y, c);
      }
    }
  }

  /** Paint `c` over the inner pixels (not the outline) of a shape, where `where` says so. */
  inner(x0: number, y0: number, w: number, h: number, inside: Inside, c: number, where: Inside): void {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!where(x, y) || !inside(x, y)) continue;
        if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) continue;
        this.px(x0 + x, y0 + y, c);
      }
    }
  }

  box(x: number, y: number, w: number, h: number, fill: number, round = 1, outline: number = VOID): void {
    this.blob(x, y, w, h, roundRect(w, h, round), fill, outline);
  }

  text(s: string, x: number, y: number, c: number): void {
    drawText(this.ctx, s, x, y, color(c));
  }

  /** Text centred on x. */
  ctext(s: string, cx: number, y: number, c: number): void {
    this.text(s, Math.round(cx - textWidth(s) / 2), y, c);
  }
}

/** A rectangle `w`×`h` with its corners cut diagonally by `r` pixels. */
export function roundRect(w: number, h: number, r = 1, rBottom = r): Inside {
  return (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const rx = Math.min(x, w - 1 - x);
    if (y < r && rx + y < r) return false;
    const by = h - 1 - y;
    if (by < rBottom && rx + by < rBottom) return false;
    return true;
  };
}

export function ellipse(w: number, h: number): Inside {
  const rx = w / 2;
  const ry = h / 2;
  return (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const dx = (x + 0.5 - rx) / rx;
    const dy = (y + 0.5 - ry) / ry;
    return dx * dx + dy * dy <= 1;
  };
}

/** Deterministic speckle for soot, rust and dither (no randomness: sprites are cached). */
export const speckle = (x: number, y: number, n = 3) => ((x * 73856093) ^ (y * 19349663)) % n === 0;

/** Where a grid line is in a sprite (art pixels). */
export type Axis = (c: number) => number;
/** Paints the look of a kind of part. */
export type DrawFn = (p: Painter, X: Axis, Y: Axis, props: Props) => void;

export const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Put a sprite on the bench with its anchor at (x, y), turned by `rot` quarter turns. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  sprite: Sprite,
  x: number,
  y: number,
  rot: number,
): void {
  const k = cam.zoom / AP;
  const s = cam.toScreen(x, y);
  ctx.save();
  ctx.translate(Math.round(s.x), Math.round(s.y));
  if (rot) ctx.rotate((rot * Math.PI) / 2);
  ctx.imageSmoothingEnabled = k < 1;
  ctx.drawImage(sprite.canvas, -sprite.ox * k, -sprite.oy * k, sprite.w * k, sprite.h * k);
  ctx.restore();
}
