/**
 * Draws the bench on a 2D canvas: the cutting mat, notes, breadboards, parts, jumper wires,
 * the selection, problem badges and the editing overlays (strip highlights, the wire being
 * drawn, a part being placed, the rubber band), plus a minimap.
 *
 * Everything is drawn from plain data each frame; the canvas component decides when a
 * frame is needed.
 */
import { drawText, textWidth } from '../../assets/font3x5';
import type { NoteInstance, PartInstance, Pt, Rect, WireInstance } from '../../engine';
import { SLOT } from '../../styles/palette';
import { color } from '../../styles/tokens';
import type { Selection } from '../state/selection';
import { LOD_BLOCKS, LOD_DETAIL, type Camera } from './camera';
import {
  drawDots,
  drawLiveParts,
  drawStripVoltages,
  drawWireVoltages,
  type Flow,
  type LiveFrame,
  type LiveStyle,
  type Segment,
} from './live';
import type { PartShape, Scene } from './scene';
import { drawSmoke, type Smoke } from './smoke';
import { AP, drawSprite, lighter } from './painter';
import { blockColor, partSprite } from './sprites';

const { VOID, INK, SLATE, STEEL, FOG, BONE, MAT, GRID, LIME, AMBER, COPPER, BRICK } = SLOT;

export type Tone = 'ok' | 'warn' | 'target' | 'info';

export interface Overlay {
  /** Parts and wires following the pointer (placing from the drawer, pasting). */
  ghost: { parts: PartInstance[]; wires: WireInstance[] } | null;
  /** A wire being drawn: its points so far, ending at the pointer. */
  wire: { pts: Pt[]; color: number } | null;
  /** Rubber-band selection (bench cells). */
  band: Rect | null;
  /** Breadboard strips to light up (the metal under the holes). */
  strips: string[];
  /** Points to ring: where legs will land, the hole under the pointer. */
  rings: { at: Pt; tone: Tone }[];
  hoverPart: string | null;
  hoverWire: string | null;
}

export const emptyOverlay = (): Overlay => ({
  ghost: null,
  wire: null,
  band: null,
  strips: [],
  rings: [],
  hoverPart: null,
  hoverWire: null,
});

export interface RenderInput {
  scene: Scene;
  camera: Camera;
  width: number;
  height: number;
  dpr: number;
  selection: Selection;
  overlay: Overlay;
  /** What the pointer is on in another view: light it up here as well. */
  lit: { part: string | null; strips: string[]; wires: ReadonlySet<string> } | null;
  /** Problems by part id. */
  badges: ReadonlyMap<string, 'error' | 'warning'>;
  labels: boolean;
  minimap: boolean;
  /** The running circuit, when the bench is switched on. */
  live: LiveDraw | null;
}

export interface LiveDraw {
  frame: LiveFrame;
  segments: Segment[];
  flow: Flow;
  smoke: Smoke;
  style: LiveStyle;
}

export function render(ctx: CanvasRenderingContext2D, input: RenderInput): void {
  const { camera: cam, width, height, dpr, scene, overlay } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color(MAT);
  ctx.fillRect(0, 0, width, height);
  drawMat(ctx, cam, width, height);

  const view = cam.viewRect(width, height);
  const visible = (r: Rect) =>
    r.x + r.w >= view.x && r.y + r.h >= view.y && r.x <= view.x + view.w && r.y <= view.y + view.h;
  const blocks = cam.zoom < LOD_BLOCKS;

  for (const n of scene.notes) {
    if (visible(n)) drawNote(ctx, cam, n, input.selection.notes.has(n.id));
  }

  for (const s of scene.boards) {
    if (!visible(s.body)) continue;
    if (blocks) drawBlock(ctx, cam, s.body, BONE);
    else drawPart(ctx, cam, s.part);
    if (input.selection.parts.has(s.part.id)) outline(ctx, cam, s.body, AMBER, 3);
    else if (overlay.hoverPart === s.part.id) outline(ctx, cam, s.body, FOG, 2);
  }

  const live = input.live;
  if (live?.style.volts && !blocks) drawStripVoltages(ctx, cam, live.frame);
  const { lit } = input;
  for (const id of [...overlay.strips, ...(lit?.strips ?? [])]) drawStrip(ctx, cam, scene, id);

  const angle = (part: PartInstance) => live?.frame.frame.readouts[part.id]?.angle ?? 0;
  for (const s of scene.items) {
    if (!visible(s.body)) continue;
    const selected = input.selection.parts.has(s.part.id);
    if (blocks) drawBlock(ctx, cam, s.body, blockColor(s.part.type));
    else drawPart(ctx, cam, s.part, angle(s.part));
    if (selected) outline(ctx, cam, s.body, AMBER, 2);
    else if (overlay.hoverPart === s.part.id) outline(ctx, cam, s.body, FOG, 1);
    else if (lit?.part === s.part.id) outline(ctx, cam, s.body, LIME, 3);
    if (!blocks && (selected || overlay.hoverPart === s.part.id)) {
      for (const l of s.legs) {
        const touching = scene.occupied(l.x, l.y) && touches(scene, s.part.id, l.x, l.y);
        ring(ctx, cam, [l.x, l.y], touching ? 'ok' : 'warn');
      }
    }
  }

  if (live?.style.volts) drawWireVoltages(ctx, cam, scene, live.frame);
  for (const w of scene.wires) {
    const sel = input.selection.wires.has(w.wire.id);
    drawWire(
      ctx,
      cam,
      w.pts,
      w.wire.color,
      sel ? 'selected' : overlay.hoverWire === w.wire.id || lit?.wires.has(w.wire.id) ? 'hover' : null,
    );
  }

  if (live) {
    if (live.style.dots) drawDots(ctx, cam, live.segments, live.flow, live.style.electrons);
    drawLiveParts(ctx, cam, scene, live.frame, live.style);
    drawSmoke(ctx, cam, scene, live.smoke);
  }

  if (!blocks) {
    for (const s of scene.items) {
      if (!visible(s.body)) continue;
      const badge = input.badges.get(s.part.id);
      if (badge) drawBadge(ctx, cam, s.body, badge);
      if (input.labels && (s.named || cam.zoom >= LOD_DETAIL)) drawLabel(ctx, cam, s);
    }
  }

  // ---------------------------------------------------------------- overlays
  if (overlay.ghost) {
    ctx.globalAlpha = 0.6;
    for (const p of overlay.ghost.parts) drawPart(ctx, cam, p);
    for (const w of overlay.ghost.wires) drawWire(ctx, cam, [w.a, ...(w.path ?? []), w.b], w.color, null);
    ctx.globalAlpha = 1;
  }
  if (overlay.wire && overlay.wire.pts.length > 1) {
    ctx.globalAlpha = 0.85;
    drawWire(ctx, cam, overlay.wire.pts, overlay.wire.color, null);
    ctx.globalAlpha = 1;
  }
  for (const r of overlay.rings) ring(ctx, cam, r.at, r.tone);
  if (overlay.band) {
    const a = cam.toScreen(overlay.band.x, overlay.band.y);
    const w = overlay.band.w * cam.zoom;
    const h = overlay.band.h * cam.zoom;
    ctx.fillStyle = color(AMBER);
    ctx.globalAlpha = 0.12;
    ctx.fillRect(a.x, a.y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color(AMBER);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.round(w), Math.round(h));
    ctx.setLineDash([]);
  }
  if (input.minimap) drawMinimap(ctx, input);
}

/** True when something other than this part's own leg is at the point. */
function touches(scene: Scene, partId: string, x: number, y: number): boolean {
  const k = `${x},${y}`;
  if (scene.holes.has(k) || scene.endsAt.has(k)) return true;
  return (scene.legsAt.get(k) ?? []).some((l) => l.part !== partId);
}

// ------------------------------------------------------------------ the mat

/** A cutting mat: a line every inch (10 holes), dots at every hole position up close. */
function drawMat(ctx: CanvasRenderingContext2D, cam: Camera, width: number, height: number): void {
  const z = cam.zoom;
  const x0 = Math.floor(cam.x);
  const y0 = Math.floor(cam.y);
  const x1 = Math.ceil(cam.x + width / z);
  const y1 = Math.ceil(cam.y + height / z);
  ctx.fillStyle = color(GRID);
  if (z >= 16) {
    const d = z >= 32 ? 2 : 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const s = cam.toScreen(x, y);
        ctx.fillRect(Math.round(s.x) - (d >> 1), Math.round(s.y) - (d >> 1), d, d);
      }
    }
  }
  const step = 10;
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
    const s = cam.toScreen(x + 0.5, 0);
    ctx.fillRect(Math.round(s.x), 0, 1, height);
  }
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    const s = cam.toScreen(0, y + 0.5);
    ctx.fillRect(0, Math.round(s.y), width, 1);
  }
}

// ------------------------------------------------------------------ parts

function drawPart(ctx: CanvasRenderingContext2D, cam: Camera, part: PartInstance, angle = 0): void {
  const sprite = partSprite(part);
  if (sprite) drawSprite(ctx, cam, sprite, part.x, part.y, part.rot);
  if (part.type === 'motor') drawPropeller(ctx, cam, part, angle);
}

/** The motor's shaft flag (it spins once the circuit runs). */
export function drawPropeller(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  part: PartInstance,
  angle: number,
): void {
  const k = cam.zoom / AP;
  const s = cam.toScreen(part.x, part.y);
  ctx.save();
  ctx.translate(Math.round(s.x), Math.round(s.y));
  ctx.rotate((part.rot * Math.PI) / 2);
  // The shaft sits in the middle of the can, one cell right of the first leg.
  ctx.translate(AP * k, -24 * k);
  ctx.rotate(angle);
  ctx.fillStyle = color(VOID);
  ctx.fillRect(-15 * k, -3 * k, 30 * k, 6 * k);
  ctx.fillStyle = color(BRICK);
  ctx.fillRect(-14 * k, -2 * k, 28 * k, 4 * k);
  ctx.fillStyle = color(lighter(BRICK));
  ctx.fillRect(-14 * k, -2 * k, 28 * k, 1 * k);
  ctx.fillStyle = color(BONE);
  ctx.fillRect(-2 * k, -2 * k, 4 * k, 4 * k);
  ctx.restore();
}

function drawBlock(ctx: CanvasRenderingContext2D, cam: Camera, r: Rect, c: number): void {
  const a = cam.toScreen(r.x, r.y);
  ctx.fillStyle = color(c);
  ctx.fillRect(a.x, a.y, Math.max(1, r.w * cam.zoom), Math.max(1, r.h * cam.zoom));
}

function outline(ctx: CanvasRenderingContext2D, cam: Camera, r: Rect, c: number, width: number): void {
  const a = cam.toScreen(r.x, r.y);
  const pad = 2;
  ctx.strokeStyle = color(c);
  ctx.lineWidth = width;
  ctx.setLineDash(width > 1 ? [6, 4] : []);
  ctx.strokeRect(
    Math.round(a.x) - pad,
    Math.round(a.y) - pad,
    Math.round(r.w * cam.zoom) + pad * 2,
    Math.round(r.h * cam.zoom) + pad * 2,
  );
  ctx.setLineDash([]);
}

const TONE: Record<Tone, number> = { ok: LIME, warn: AMBER, target: LIME, info: COPPER };

function ring(ctx: CanvasRenderingContext2D, cam: Camera, at: Pt, tone: Tone): void {
  const s = cam.toScreen(at[0], at[1]);
  const r = Math.max(3, cam.zoom * 0.42);
  ctx.strokeStyle = color(VOID);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color(TONE[tone]);
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Something is wrong with this part: an exclamation mark at its corner. */
export function drawBadge(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  body: Rect,
  kind: 'error' | 'warning',
): void {
  const a = cam.toScreen(body.x + body.w, body.y);
  const size = 14;
  const x = Math.round(a.x - size / 2);
  const y = Math.round(a.y - size / 2);
  ctx.fillStyle = color(VOID);
  ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
  ctx.fillStyle = color(kind === 'error' ? BRICK : AMBER);
  ctx.fillRect(x, y, size, size);
  drawText(ctx, '!', x + 6, y + 2, color(VOID), 2);
}

/** Labels stay in the background, except for names that somebody chose: those are for reading. */
function drawLabel(ctx: CanvasRenderingContext2D, cam: Camera, { body, label, named }: PartShape): void {
  const scale = cam.zoom >= 40 ? 3 : 2;
  const w = textWidth(label) * scale;
  const a = cam.toScreen(body.x + body.w / 2, body.y);
  const x = Math.round(a.x - w / 2);
  const y = Math.round(a.y - 6 * scale - 3);
  ctx.fillStyle = color(VOID);
  ctx.globalAlpha = named ? 1 : 0.6;
  ctx.fillRect(x - 2, y - 2, w + 4, 5 * scale + 4);
  ctx.globalAlpha = 1;
  drawText(ctx, label, x, y, color(named ? BONE : FOG), scale);
}

// ------------------------------------------------------------------ breadboard strips

/** Light up the metal strip under a row of holes, so you can see what is joined. */
function drawStrip(ctx: CanvasRenderingContext2D, cam: Camera, scene: Scene, id: string): void {
  const holes = scene.strips.get(id);
  if (!holes?.length) return;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const h of holes) {
    x0 = Math.min(x0, h.x);
    y0 = Math.min(y0, h.y);
    x1 = Math.max(x1, h.x);
    y1 = Math.max(y1, h.y);
  }
  const pad = 0.38;
  const a = cam.toScreen(x0 - pad, y0 - pad);
  const b = cam.toScreen(x1 + pad, y1 + pad);
  ctx.fillStyle = color(COPPER);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color(COPPER);
  ctx.lineWidth = 2;
  ctx.strokeRect(
    Math.round(a.x) + 1,
    Math.round(a.y) + 1,
    Math.round(b.x - a.x) - 2,
    Math.round(b.y - a.y) - 2,
  );
}

// ------------------------------------------------------------------ wires

type WireState = 'selected' | 'hover' | null;

function strokePath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
  ctx.stroke();
}

/** A jumper wire: insulation between two bare metal ends that go into the holes. */
export function drawWire(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  pts: Pt[],
  slot: number,
  state: WireState,
): void {
  if (pts.length < 2) return;
  const z = cam.zoom;
  const s = pts.map(([x, y]) => cam.toScreen(x, y));
  const w = Math.max(2, z * 0.32);
  // Shorten the insulation at both ends to show the bare metal tips.
  const tip = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    const t = len ? Math.min(0.45, (z * 0.3) / len) : 0;
    return { x: from.x + dx * t, y: from.y + dy * t };
  };
  const ins = s.slice();
  ins[0] = tip(s[0]!, s[1]!);
  ins[ins.length - 1] = tip(s[s.length - 1]!, s[s.length - 2]!);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (state) {
    ctx.strokeStyle = color(state === 'selected' ? AMBER : FOG);
    ctx.lineWidth = w + (state === 'selected' ? 7 : 5);
    strokePath(ctx, s);
  }
  // Bare metal ends.
  ctx.strokeStyle = color(VOID);
  ctx.lineWidth = Math.max(2, w * 0.5) + 2;
  strokePath(ctx, [s[0]!, ins[0]!]);
  strokePath(ctx, [s[s.length - 1]!, ins[ins.length - 1]!]);
  ctx.strokeStyle = color(FOG);
  ctx.lineWidth = Math.max(1, w * 0.5);
  strokePath(ctx, [s[0]!, ins[0]!]);
  strokePath(ctx, [s[s.length - 1]!, ins[ins.length - 1]!]);
  // Insulation.
  const dark = slot === INK || slot === VOID || slot === SLATE;
  ctx.strokeStyle = color(dark ? STEEL : VOID);
  ctx.lineWidth = w + 2;
  strokePath(ctx, ins);
  ctx.strokeStyle = color(slot);
  ctx.lineWidth = w;
  strokePath(ctx, ins);
  if (z >= 12) {
    ctx.strokeStyle = color(lighter(slot));
    ctx.lineWidth = Math.max(1, Math.round(w * 0.22));
    ctx.save();
    ctx.translate(0, -w * 0.22);
    strokePath(ctx, ins);
    ctx.restore();
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

// ------------------------------------------------------------------ notes

type NoteBox = Pick<NoteInstance, 'x' | 'y' | 'w' | 'h' | 'text' | 'color'>;

/** Room between a note's text and its edge (screen pixels). */
const NOTE_PAD = 6;

/** How big a note's text is meant to be at this zoom. */
export const noteScale = (zoom: number): number => (zoom >= 32 ? 3 : zoom >= 12 ? 2 : 1);

/** The lines of a note, and how big they are: smaller than usual before anything is cut off. */
export function layNote(
  n: Pick<NoteBox, 'w' | 'h' | 'text'>,
  zoom: number,
): { scale: number; lines: string[] } {
  for (let scale = noteScale(zoom); ; scale--) {
    const lines = wrap(n.text || 'Double-click to write a note', (n.w * zoom - 2 * NOTE_PAD) / scale);
    const bottom = NOTE_PAD + 2 + (lines.length * 7 - 2) * scale;
    if (scale === 1 || bottom <= n.h * zoom - NOTE_PAD) return { scale, lines };
  }
}

function drawNote(ctx: CanvasRenderingContext2D, cam: Camera, n: NoteBox, selected: boolean): void {
  const a = cam.toScreen(n.x, n.y);
  const w = n.w * cam.zoom;
  const h = n.h * cam.zoom;
  ctx.fillStyle = color(VOID);
  ctx.fillRect(a.x + 3, a.y + 3, w, h);
  ctx.fillStyle = color(n.color);
  ctx.fillRect(a.x, a.y, w, h);
  ctx.fillStyle = color(lighter(n.color));
  ctx.fillRect(a.x, a.y, w, Math.max(2, cam.zoom * 0.25));
  // The text, wrapped to the note's width in the pixel font.
  const { scale, lines } = layNote(n, cam.zoom);
  let y = a.y + NOTE_PAD + 2;
  for (const line of lines) {
    if (y + 5 * scale > a.y + h - NOTE_PAD) break;
    drawText(ctx, line, Math.round(a.x + NOTE_PAD), Math.round(y), color(n.text ? VOID : SLATE), scale);
    y += 7 * scale;
  }
  // The resize grip.
  ctx.fillStyle = color(VOID);
  ctx.globalAlpha = 0.4;
  ctx.fillRect(a.x + w - 8, a.y + h - 3, 6, 1);
  ctx.fillRect(a.x + w - 5, a.y + h - 6, 3, 1);
  ctx.globalAlpha = 1;
  if (selected) {
    ctx.strokeStyle = color(AMBER);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(Math.round(a.x) - 2, Math.round(a.y) - 2, Math.round(w) + 4, Math.round(h) + 4);
    ctx.setLineDash([]);
  }
}

/** Break text into lines no wider than `width` font pixels. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next) <= width || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

// ------------------------------------------------------------------ minimap

export const MINIMAP = { w: 168, h: 104, margin: 10 };

export function minimapRect(width: number, height: number): Rect {
  return {
    x: width - MINIMAP.w - MINIMAP.margin,
    y: height - MINIMAP.h - MINIMAP.margin,
    w: MINIMAP.w,
    h: MINIMAP.h,
  };
}

/** How the minimap maps the bench: the circuit and the view, together. */
export function minimapFrame(input: Pick<RenderInput, 'scene' | 'camera' | 'width' | 'height'>): {
  box: Rect;
  world: Rect;
  scale: number;
} | null {
  const bounds = input.scene.bounds();
  if (!bounds) return null;
  const view = input.camera.viewRect(input.width, input.height);
  const x0 = Math.min(bounds.x, view.x);
  const y0 = Math.min(bounds.y, view.y);
  const x1 = Math.max(bounds.x + bounds.w, view.x + view.w);
  const y1 = Math.max(bounds.y + bounds.h, view.y + view.h);
  const world = { x: x0 - 2, y: y0 - 2, w: x1 - x0 + 4, h: y1 - y0 + 4 };
  const box = minimapRect(input.width, input.height);
  const scale = Math.min((box.w - 8) / world.w, (box.h - 8) / world.h);
  return { box, world, scale };
}

/** Only worth showing when part of the circuit is off screen. */
export function minimapNeeded(input: Pick<RenderInput, 'scene' | 'camera' | 'width' | 'height'>): boolean {
  const b = input.scene.bounds();
  if (!b || input.width < 480 || input.height < 320) return false;
  const v = input.camera.viewRect(input.width, input.height);
  return b.x < v.x || b.y < v.y || b.x + b.w > v.x + v.w || b.y + b.h > v.y + v.h;
}

function drawMinimap(ctx: CanvasRenderingContext2D, input: RenderInput): void {
  if (!minimapNeeded(input)) return;
  const f = minimapFrame(input);
  if (!f) return;
  const { box, world, scale } = f;
  ctx.fillStyle = color(VOID);
  ctx.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);
  ctx.fillStyle = color(INK);
  ctx.fillRect(box.x, box.y, box.w, box.h);
  const ox = box.x + (box.w - world.w * scale) / 2;
  const oy = box.y + (box.h - world.h * scale) / 2;
  const tx = (x: number) => ox + (x - world.x) * scale;
  const ty = (y: number) => oy + (y - world.y) * scale;
  for (const s of input.scene.parts) {
    ctx.fillStyle = color(s.board ? FOG : blockColor(s.part.type));
    ctx.fillRect(tx(s.body.x), ty(s.body.y), Math.max(1, s.body.w * scale), Math.max(1, s.body.h * scale));
  }
  ctx.lineWidth = 1;
  for (const w of input.scene.wires) {
    ctx.strokeStyle = color(w.wire.color);
    ctx.beginPath();
    w.pts.forEach(([x, y], i) => (i ? ctx.lineTo(tx(x), ty(y)) : ctx.moveTo(tx(x), ty(y))));
    ctx.stroke();
  }
  const v = input.camera.viewRect(input.width, input.height);
  ctx.strokeStyle = color(AMBER);
  ctx.strokeRect(
    Math.round(tx(v.x)) + 0.5,
    Math.round(ty(v.y)) + 0.5,
    Math.round(v.w * scale),
    Math.round(v.h * scale),
  );
}
