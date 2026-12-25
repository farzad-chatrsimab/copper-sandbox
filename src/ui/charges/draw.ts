/**
 * Puts the landscape of the charges on the screen: a scale in volts, the ground under every
 * net at its height, the parts in between, and the charges that roll through all of it.
 */
import type { Netlist, PartInstance, Pt, Rect } from '../../engine';
import { SLOT } from '../../styles/palette';
import { color } from '../../styles/tokens';
import { LOD_BLOCKS, type Camera } from '../bench/camera';
import {
  ampsText,
  flagText,
  netVolts,
  swings,
  voltSlot,
  type Flow,
  type LiveFrame,
  type LiveStyle,
  type Segment,
} from '../bench/live';
import { AP } from '../bench/painter';
import { drawBadge } from '../bench/render';
import type { Scene } from '../bench/scene';
import { captionOf, small } from '../schematic/draw';
import type { Selection } from '../state/selection';
import { textWidth } from '../../assets/font3x5';
import { beads, Brush, px } from './brush';
import { boxOf, drawPiece, LIFT, waysOf, type Piece } from './pieces';
import { marks, type Relief } from './relief';
import type { Terrain } from './terrain';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, SKY, COPPER } = SLOT;

/** Less current than this and charges stand still (A). */
const QUIET = 2e-6;

/** How dense the ground is. */
const SOIL = 0.11;

/** Room left of the landscape for the scale, and under it for names (cells). */
const MARGIN = 4.5;
const NAMES = 5;
const SKY_ROOM = 2.5;

/** Room for all of that (cells): across, and up and down. */
export const ROOM: [number, number] = [MARGIN + 1, SKY_ROOM + NAMES];

export const boundsOf = (t: Terrain, r: Relief): Rect => ({
  x: -MARGIN,
  y: -SKY_ROOM,
  w: t.w + MARGIN + 1,
  h: r.h + SKY_ROOM + NAMES,
});

export interface LandInput {
  terrain: Terrain;
  relief: Relief;
  scene: Scene;
  netlist: Netlist;
  camera: Camera;
  width: number;
  height: number;
  dpr: number;
  selection: Selection;
  hover: { part: string | null; net: number | null };
  badges: ReadonlyMap<string, 'error' | 'warning'>;
  live: { frame: LiveFrame; flow: Flow; style: LiveStyle } | null;
}

/** The parts as they are at this moment. */
export function piecesOf(
  terrain: Terrain,
  relief: Relief,
  scene: Scene,
  nl: Netlist,
  live: LandInput['live'],
): (Piece | null)[] {
  return terrain.stands.map((s) => {
    const p = nl.parts[s.unit.part];
    const part: PartInstance | undefined = scene.byId.get(s.unit.id)?.part;
    if (!p || p.id !== s.unit.id || !part) return null;
    const frame = live?.frame.frame;
    const y = s.pins.map((pin) => {
      const k = terrain.levelOf.get(pin.net);
      return px(k === undefined ? relief.at(0) : relief.y[k]!);
    });
    return {
      s,
      part,
      p,
      x: s.pins.map((pin) => px(pin.x)),
      y,
      hue: s.pins.map((pin) => hueOf(live, pin.net)),
      swing: s.pins.map((pin) => {
        const range = live && swings(live.frame, pin.net);
        if (!range) return null;
        const [p, q] = range.map((v) => px(relief.at(v))) as [number, number];
        return [Math.min(p, q), Math.max(p, q)];
      }),
      volts: s.pins.map((pin) => (live ? netVolts(live.frame, pin.net) || 0 : 0)),
      amps: s.unit.pins.map((pin) =>
        frame ? pin.legs.reduce((sum, leg) => sum + (frame.i[p.legBase + leg] ?? 0), 0) : 0,
      ),
      on: !!live,
      span: relief.hi - relief.lo,
      r: frame?.readouts[p.id] ?? {},
      watts: frame ? Math.abs(frame.p[p.index] ?? 0) : 0,
      clock: live?.style.clock ?? 0,
      phase: (way) => live?.flow.offset(wayKey(s, way)) ?? 0,
    };
  });
}

const wayKey = (s: Terrain['stands'][number], way: number): string => `u:${s.unit.id}${s.unit.sub}:${way}`;

function hueOf(live: LandInput['live'], net: number): number {
  if (!live) return STEEL;
  if (!live.style.volts) return COPPER;
  return voltSlot(netVolts(live.frame, net), live.frame.vmax) ?? STEEL;
}

/** Every path charges take: along the stretches, and through the parts. */
export function landSegments(terrain: Terrain, relief: Relief, pieces: readonly (Piece | null)[]): Segment[] {
  const out: Segment[] = [];
  terrain.levels.forEach((l, k) => {
    const y = relief.y[k]! - LIFT;
    let amps = 0;
    l.pins.forEach((p, n) => {
      const next = l.pins[n + 1];
      // What went into a part before here has not come this far; what came out of it has.
      amps -= pieces[p.stand]?.amps[p.pin] ?? 0;
      if (!next || next.x - p.x < 1e-6) return;
      out.push({
        key: `n:${l.net}:${n}`,
        pts: [
          [p.x, y],
          [next.x, y],
        ],
        amps,
      });
    });
  });
  for (const c of pieces)
    if (c) waysOf(c).forEach((w, n) => out.push({ key: wayKey(c.s, n), pts: w.pts, amps: w.amps }));
  return out;
}

/** Where a part is, from its highest point to its lowest. */
export function outline(c: Piece): Rect {
  let top = Math.min(...c.y);
  let low = Math.max(...c.y);
  if (c.s.kind === 'box') [top, low] = boxOf(c.s, c.y);
  else {
    // (What there is on a slope is halfway down.)
    const half = c.s.kind === 'slope' ? (top + low) / 2 - 22 : c.s.kind === 'track' ? c.y[2]! - 14 : top;
    top = Math.min(half, top - ({ bridge: 16, lift: 8, post: 17, gauge: 8 }[c.s.kind as string] ?? 6));
    low += 5;
  }
  return { x: c.s.x - 0.25, y: top / AP, w: c.s.w + 0.5, h: (low - top) / AP };
}

export type LandPick = { part: string } | { net: number } | null;

export function pickLand(
  terrain: Terrain,
  relief: Relief,
  pieces: readonly (Piece | null)[],
  x: number,
  y: number,
): LandPick {
  let best: LandPick = null;
  let least = 0.45;
  terrain.levels.forEach((l, k) => {
    if (x < l.x0 - 0.2 || x > l.x1 + 0.2) return;
    const d = Math.abs(relief.y[k]! - y);
    if (d >= least) return;
    least = d;
    best = { net: l.net };
  });
  for (const c of pieces) {
    if (!c) continue;
    const r = outline(c);
    if (x < r.x || x > r.x + r.w) continue;
    // Its name under the landscape counts as well.
    const named = y > relief.h + 0.8 && y < relief.h + NAMES;
    // (A stretch that only passes by, or leads to it, is still a stretch.)
    if (named || (y >= r.y && y <= r.y + r.h && (!best || Math.abs(x - c.s.cx) < 1)))
      return { part: c.s.unit.id };
  }
  return best;
}

const scaleText = (v: number): string => {
  const a = Math.abs(v);
  const said =
    a > 0 && a < 0.9995 ? `${Number((v * 1000).toPrecision(3))} ₘV` : `${Number(v.toPrecision(3))} V`;
  return said.replace('-', '−');
};

export function drawLand(ctx: CanvasRenderingContext2D, input: LandInput): void {
  const { terrain, relief, scene, camera: cam, width, height, dpr, live, selection, hover, netlist } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color(INK);
  ctx.fillRect(0, 0, width, height);
  const b = new Brush(ctx, cam);
  const near = cam.zoom >= LOD_BLOCKS;
  const right = px(terrain.w) + 6;
  const base = px(relief.h);

  // ---------------------------------------------------------------- the scale
  if (live) {
    for (const v of marks(relief.lo, relief.hi, 6)) {
      const y = px(relief.at(v));
      const zero = Math.abs(v) < 1e-9;
      if (zero) b.rect(-8, y, right + 8, 1, STEEL, 0.8);
      else for (let x = -8; x < right; x += 6) b.rect(x, y, 2, 1, SLATE);
      b.rect(-9, y - 1, 3, 2, zero ? BONE : STEEL);
      if (near) b.text(scaleText(v), -11, y - 2, zero ? BONE : FOG, 'right');
    }
    b.rect(-8, px(relief.at(relief.upside ? relief.lo : relief.hi)), 1, base, STEEL);
  }

  const pieces = piecesOf(terrain, relief, scene, netlist, live);
  const segments = landSegments(terrain, relief, pieces);

  // ---------------------------------------------------------------- the ground
  const chosen = new Set<number>();
  for (const id of selection.wires) {
    const net = netlist.wireNet.get(id);
    if (net !== undefined) chosen.add(net);
  }
  const floor = base + 6;
  terrain.levels.forEach((l, k) => {
    const y = px(relief.y[k]!);
    b.rect(px(l.x0), y + 2, px(l.x1) - px(l.x0), floor - y - 2, live ? hueOf(live, l.net) : STEEL, SOIL);
  });
  if (near)
    for (const c of pieces) {
      if (!c || (c.s.kind !== 'slope' && c.s.kind !== 'track')) continue;
      const w = c.s.w * AP;
      for (let k = 0; k < w; k++) {
        const at = c.x[0]! < c.x[1]! ? k / w : 1 - k / w;
        const y = Math.round(c.y[0]! + (c.y[1]! - c.y[0]!) * at);
        b.rect(px(c.s.x) + k, y + 2, 1, floor - y - 2, live ? c.hue[at < 0.5 ? 0 : 1]! : STEEL, SOIL);
      }
    }
  terrain.levels.forEach((l, k) => {
    const y = px(relief.y[k]!);
    const [x0, w] = [px(l.x0), px(l.x1) - px(l.x0)];
    const range = live && swings(live.frame, l.net);
    if (range) {
      // Up and down too quickly to follow: everywhere it gets to.
      const [p, q] = range.map((v) => px(relief.at(v))) as [number, number];
      b.rect(x0, Math.min(p, q), w, Math.abs(q - p), hueOf(live, l.net), 0.22);
    }
    if (chosen.has(l.net) || hover.net === l.net)
      b.rect(x0 - 2, y - 3, w + 4, 7, chosen.has(l.net) ? AMBER : FOG);
    b.rect(x0, y - 1, w, 2, hueOf(live, l.net));
    b.rect(x0, y + 1, w, 1, VOID, 0.45);
  });

  // ---------------------------------------------------------------- the parts, and what goes through
  if (near) {
    for (const c of pieces) if (c) drawPiece(b, c);
    if (live?.style.dots) drawCharges(b, segments, live);
  } else {
    for (const c of pieces)
      if (c && c.y.length > 1) {
        const [top, low] = [Math.min(...c.y), Math.max(...c.y)];
        b.rect(px(c.s.x), top, px(c.s.w), low - top + 2, c.s.unit.source ? COPPER : FOG, 0.7);
      }
    // Names stay large enough to read, for as many as there is room for in two rows.
    const size = 2 / b.k;
    const ends = [-Infinity, -Infinity];
    for (const c of pieces) {
      if (!c) continue;
      const name = small(captionOf(c.s.unit, c.part, scene.labels.get(c.part.id) ?? '')[0]);
      const half = (textWidth(name) * size) / 2;
      const row = ends.findIndex((end) => px(c.s.cx) - half > end + 2 * size);
      if (row < 0) continue;
      ends[row] = px(c.s.cx) + half;
      b.text(name, px(c.s.cx), base + 11 + row * 7 * size, BONE, 'center', size);
    }
    return;
  }

  // ---------------------------------------------------------------- voltages and names
  if (live) {
    const taken: Rect[] = [];
    // From the top down: a text that would land on another one goes under its line instead.
    const turn = terrain.levels.map((_, k) => k).sort((p, q) => relief.y[p]! - relief.y[q]! || p - q);
    for (const k of turn) {
      const l = terrain.levels[k]!;
      const said = small(flagText(live.frame, l.net));
      if (!said) continue;
      const w = textWidth(said) + 3;
      const spot = { x: px(l.tag) - Math.floor(textWidth(said) / 2) - 2, y: px(relief.y[k]!) - 14, w, h: 7 };
      const covered = taken.some(
        (r) => spot.x < r.x + r.w && r.x < spot.x + w && spot.y < r.y + r.h && r.y < spot.y + 7,
      );
      if (covered) spot.y += 18;
      taken.push(spot);
      b.rect(spot.x, spot.y, w, 7, INK, 0.75);
      const hue = hueOf(live, l.net);
      b.text(said, spot.x + 2, spot.y + 1, hue === COPPER ? BONE : hue);
    }
  }
  for (const c of pieces) {
    if (!c) continue;
    const { s, part } = c;
    const at = px(s.cx);
    const flag = s.unit.shape === 'flag';
    if (flag) {
      // A pennant with the voltage on it.
      const said = live ? small(flagText(live.frame, s.pins[0]!.net)) : '';
      const w = Math.max(20, textWidth(said) + 4);
      b.rect(at - 12, c.y[0]! - 17, w + 1, 9, c.hue[0]!);
      b.rect(at - 11, c.y[0]! - 16, w - 1, 7, VOID);
      b.text(said, at - 9, c.y[0]! - 15, BONE);
    }
    const [name, value] = captionOf(s.unit, part, scene.labels.get(part.id) ?? '');
    let y = base + 11;
    b.text(small(name), at, y, BONE, 'center');
    if (value) b.text(small(value), at, (y += 7), FOG, 'center');
    // (A chip has a current at every pin: none of them is the one.)
    if (live && !flag && s.unit.shape !== 'ground' && s.kind !== 'box' && s.kind !== 'rectifier') {
      const amps = s.kind === 'valve' && /^p/.test(s.unit.shape) ? c.amps[1]! : c.amps[0]!;
      const most = s.kind === 'track' ? Math.max(...c.amps.map(Math.abs)) : amps;
      b.text(small(ampsText(most)), at, y + 7, AMBER, 'center');
    }
  }

  // ---------------------------------------------------------------- what is wrong, and selected
  const marked = new Set<string>();
  for (const c of pieces) {
    if (!c) continue;
    const { id } = c.s.unit;
    const r = outline(c);
    const badge = input.badges.get(id);
    if (badge && !marked.has(id)) drawBadge(ctx, cam, r, badge);
    marked.add(id);
    const sel = selection.parts.has(id);
    if (!sel && hover.part !== id) continue;
    const a = cam.toScreen(r.x, r.y);
    ctx.strokeStyle = color(sel ? AMBER : FOG);
    ctx.lineWidth = sel ? 2 : 1;
    ctx.setLineDash(sel ? [6, 4] : []);
    ctx.strokeRect(Math.round(a.x), Math.round(a.y), Math.round(r.w * cam.zoom), Math.round(r.h * cam.zoom));
    ctx.setLineDash([]);
  }
}

/** The charges themselves: they are everywhere in the metal, whether they move or not. */
function drawCharges(b: Brush, segments: readonly Segment[], live: NonNullable<LandInput['live']>): void {
  const hue = live.style.electrons ? SKY : AMBER;
  for (const s of segments) {
    if (s.pts.length < 2) continue;
    const still = Math.abs(s.amps) < QUIET;
    // (A way through a part that nothing takes is not made of metal.)
    if (still && s.key.startsWith('u')) continue;
    for (const [x, y] of beads(s.pts as Pt[], live.flow.offset(s.key))) {
      const [bx, by] = [px(x), px(y)];
      b.rect(bx - 2, by - 1, 5, 3, VOID);
      b.rect(bx - 1, by - 2, 3, 5, VOID);
      b.rect(bx - 1, by - 1, 3, 3, still ? STEEL : hue);
      b.rect(bx - 1, by - 1, 1, 1, still ? FOG : BONE);
    }
  }
}
