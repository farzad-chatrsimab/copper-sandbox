/**
 * What a powered circuit looks like on the bench: voltages as colours under the metal
 * (wires and the strips inside the breadboard), current as dots moving along wires, strips
 * and through parts, glowing LEDs and bulbs, spinning motors, singing buzzers, held buttons,
 * pulled-in relays, and parts that get too hot (their smoke is in smoke.ts).
 *
 * Everything is worked out from a {@link LiveFrame}; only the dots' positions carry over
 * from frame to frame ({@link Flow}).
 */
import {
  CurrentSolver,
  damageOf,
  formatSI,
  PART_DEFS,
  rotate,
  type CompiledPart,
  type Netlist,
  type PartInstance,
  type Pt,
  type SimFrame,
} from '../../engine';
import { heatSpec } from '../../engine/parts/heat';
import { arrayLeds, LEDS } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { color, VOLT_NEGATIVE, VOLT_RAMP } from '../../styles/tokens';
import { LOD_BLOCKS, type Camera } from './camera';
import { meterFace, scopeFace, tagFace, waveSpot } from './instruments';
import { AP, drawSprite, num } from './painter';
import { segmentDistance, type Scene } from './scene';
import { SEGMENT_BARS } from './sprites';

const { VOID, BONE, AMBER, SKY, LIME, INK, BRICK, COPPER, FOG } = SLOT;

/**
 * Less current than a multimeter can show (amps) counts as none at all: an open switch or a
 * burnt LED still lets a few nanoamps through.
 */
export const NO_AMPS = 1e-7;
/** And less than this (volts) is what leaks through things that are off. */
export const NO_VOLTS = 5e-7;
export const ampsText = (amps: number): string =>
  formatSI(Math.abs(amps) < NO_AMPS ? 0 : Math.abs(amps), 'A');

/** One frame from the simulation, with what is needed to draw it. */
export interface LiveFrame {
  frame: SimFrame;
  /** The netlist the frame belongs to (its nets and legs are what the arrays index). */
  netlist: Netlist;
  /** Current along each piece of metal of each net (amps, from `edge.a` to `edge.b`). */
  edges: (Float64Array | null)[];
  /** The highest net voltage (at least 1 V): the top of the voltage colours. */
  vmax: number;
}

const solverCache = new WeakMap<Netlist, (CurrentSolver | null)[]>();

/**
 * Work out where the current goes inside each net (along wires and strips) from the
 * currents the simulator reports at the legs.
 */
export function liveFrame(frame: SimFrame, netlist: Netlist): LiveFrame {
  let solvers = solverCache.get(netlist);
  if (!solvers) {
    solvers = netlist.nets.map((n) =>
      n.edges.length ? new CurrentSolver({ n: n.points.length, edges: n.edges }) : null,
    );
    solverCache.set(netlist, solvers);
  }
  const edges = netlist.nets.map((net, k) => {
    const solver = solvers[k];
    if (!solver) return null;
    // Current flowing into a leg leaves the net at that leg's point.
    const injected = new Float64Array(net.points.length);
    for (const l of net.legs) {
      const part = netlist.parts[l.part]!;
      injected[l.point]! -= frame.i[part.legBase + l.leg] ?? 0;
    }
    return solver.solve(injected);
  });
  let vmax = 1;
  for (const v of frame.vAvg) if (Number.isFinite(v)) vmax = Math.max(vmax, Math.abs(v));
  return { frame, netlist, edges, vmax };
}

/** Whether anything else is connected to a leg (a flag stuck on it doesn't count). */
export const joined = (nl: Netlist, part: CompiledPart, leg: number): boolean =>
  !!nl.nets[part.legs[leg]!.net]?.legs.some(
    (l) => l.part !== part.index && nl.parts[l.part]!.type !== 'flag',
  );

/** The current in a wire (amps, from its end a to its end b), or null when it isn't in the circuit. */
export function wireAmps(live: LiveFrame, scene: Scene, id: string): number | null {
  const k = live.netlist.wireNet.get(id);
  const wire = scene.wireById.get(id)?.wire;
  if (k === undefined || !wire) return null;
  const net = live.netlist.nets[k]!;
  const j = net.edges.findIndex((e) => e.kind === 'wire' && e.ref === id);
  const amps = live.edges[k]?.[j];
  if (amps === undefined) return null;
  const [x, y] = net.points[net.edges[j]!.a]!;
  return wire.a[0] === x && wire.a[1] === y ? amps : -amps;
}

/** The wire a current clamp is around, if any. */
export function clampedWire(scene: Scene, part: PartInstance): string | null {
  let best: string | null = null;
  let least = 0.45;
  for (const w of scene.wires) {
    for (let k = 1; k < w.pts.length; k++) {
      const d = segmentDistance(part.x, part.y, w.pts[k - 1]!, w.pts[k]!);
      if (d >= least) continue;
      least = d;
      best = w.wire.id;
    }
  }
  return best;
}

/** What to show, from the settings. */
export interface LiveStyle {
  volts: boolean;
  dots: boolean;
  /** Dots move the way electrons go (− to +) instead of conventional current. */
  electrons: boolean;
  /** Seconds since power on, real time (for wobbles and blinks). */
  clock: number;
  /** Simulated seconds that go by in a real one. */
  speed: number;
}

// ------------------------------------------------------------------ voltages

/**
 * Whether a voltage went up and down so much within one frame that its average says little
 * about it: then what counts is between what it moves.
 */
export function swings(live: LiveFrame, net: number | undefined): [number, number] | null {
  if (net === undefined || net < 0) return null;
  const lo = live.frame.vLow[net] ?? NaN;
  const hi = live.frame.vHigh[net] ?? NaN;
  return hi - lo > Math.max(0.05, 0.2 * Math.max(Math.abs(lo), Math.abs(hi))) ? [lo, hi] : null;
}

/** A voltage in the few characters that fit on a flag: "4.98 V", "±5 V", "0-4.9 V". */
export function flagText(live: LiveFrame, net: number | undefined): string {
  const range = swings(live, net);
  const v = netVolts(live, net);
  if (Number.isNaN(v)) return '';
  if (!range) return formatSI(Math.abs(v) < NO_VOLTS ? 0 : v, 'V');
  const [lo, hi] = range;
  const most = Math.max(Math.abs(lo), Math.abs(hi));
  const [scale, unit] = most < 1 ? [1000, 'mV'] : [1, 'V'];
  const short = (x: number): string =>
    String(Number((Math.abs(x) < most / 50 ? 0 : x * scale).toPrecision(2)));
  if (Math.abs(lo + hi) < (hi - lo) * 0.05) return `±${short(hi)} ${unit}`;
  return `${short(lo)}${lo < -most / 50 ? '..' : '-'}${short(hi)} ${unit}`;
}

/** The palette slot for a voltage, on a ramp from 0 V (blue) to the circuit's highest (red). */
export function voltSlot(v: number, vmax: number): number | null {
  if (!Number.isFinite(v)) return null;
  if (v < -0.05) return VOLT_NEGATIVE;
  const t = Math.max(0, Math.min(1, v / Math.max(vmax, 1e-9)));
  return VOLT_RAMP[Math.round(t * (VOLT_RAMP.length - 1))]!;
}

export const netVolts = (live: LiveFrame, net: number | undefined): number =>
  net === undefined || net < 0 ? NaN : (live.frame.vAvg[net] ?? NaN);

/** Colour the metal strips inside the breadboard that carry something (drawn under parts). */
export function drawStripVoltages(ctx: CanvasRenderingContext2D, cam: Camera, live: LiveFrame): void {
  const { netlist } = live;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, cam.zoom * 0.5);
  ctx.globalAlpha = 0.55;
  netlist.nets.forEach((net, k) => {
    const slot = voltSlot(netVolts(live, k), live.vmax);
    if (slot === null) return;
    ctx.strokeStyle = color(slot);
    for (const e of net.edges) {
      if (e.kind !== 'strip') continue;
      const a = cam.toScreen(...net.points[e.a]!);
      const b = cam.toScreen(...net.points[e.b]!);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  });
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
}

/** A glow around each wire in its voltage's colour (drawn under the wires). */
export function drawWireVoltages(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  scene: Scene,
  live: LiveFrame,
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, cam.zoom * 0.32) + Math.max(4, cam.zoom * 0.28);
  ctx.globalAlpha = 0.7;
  for (const w of scene.wires) {
    const slot = voltSlot(netVolts(live, live.netlist.wireNet.get(w.wire.id)), live.vmax);
    if (slot === null) continue;
    ctx.strokeStyle = color(slot);
    ctx.beginPath();
    w.pts.forEach(([x, y], i) => {
      const s = cam.toScreen(x, y);
      if (i) ctx.lineTo(s.x, s.y);
      else ctx.moveTo(s.x, s.y);
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

// ------------------------------------------------------------------ current

/** A path current flows along, with the current (amps) in the direction of its points. */
export interface Segment {
  key: string;
  pts: Pt[];
  amps: number;
}

/** Less than this and no dots move (amps). */
const QUIET = 2e-6;

/** Parts with nothing to see between their two leads. */
const SOURCES: ReadonlySet<string> = new Set(['battery', 'supply', 'solar', 'generator']);

/** Every path current takes: wires, breadboard strips, and through each part. */
export function segments(scene: Scene, live: LiveFrame): Segment[] {
  const out: Segment[] = [];
  const { netlist: nl, edges, frame } = live;
  nl.nets.forEach((net, k) => {
    const cur = edges[k];
    if (!cur) return;
    net.edges.forEach((e, j) => {
      if (e.kind === 'bridge') return;
      const amps = cur[j] ?? 0;
      const a = net.points[e.a]!;
      const b = net.points[e.b]!;
      if (e.kind === 'wire') {
        const w = scene.wireById.get(e.ref);
        if (!w) return;
        // The wire is drawn from its end a: flip the current if the edge runs the other way.
        const forward = w.wire.a[0] === a[0] && w.wire.a[1] === a[1];
        out.push({ key: `w:${e.ref}`, pts: w.pts, amps: forward ? amps : -amps });
      } else {
        out.push({ key: `s:${e.ref}:${a.join(',')}:${b.join(',')}`, pts: [a, b], amps });
      }
    });
  });
  for (const p of nl.parts) {
    if (p.legs.length < 2 || SOURCES.has(p.type)) continue;
    const at = (l: { x: number; y: number }): Pt => [l.x, l.y];
    if (p.legs.length === 2) {
      out.push({
        key: `p:${p.id}`,
        pts: [at(p.legs[0]!), at(p.legs[1]!)],
        amps: frame.i[p.legBase] ?? 0,
      });
      continue;
    }
    // More legs: from each leg to the middle of them all.
    const cx = p.legs.reduce((s, l) => s + l.x, 0) / p.legs.length;
    const cy = p.legs.reduce((s, l) => s + l.y, 0) / p.legs.length;
    p.legs.forEach((l, j) => {
      out.push({ key: `p:${p.id}:${j}`, pts: [at(l), [cx, cy]], amps: frame.i[p.legBase + j] ?? 0 });
    });
  }
  return out;
}

/** Dots per bench cell of path. */
const SPACING = 1;

/** How fast dots move (cells a second): faster for more current, on a log scale. */
export function dotSpeed(amps: number): number {
  const a = Math.abs(amps);
  if (a < QUIET) return 0;
  return Math.sign(amps) * Math.min(9, Math.max(0.5, 3 + 1.8 * Math.log10(a / 1e-3)));
}

/** Where the dots on each path are: carried from frame to frame so they flow smoothly. */
export class Flow {
  private phase = new Map<string, number>();

  advance(segs: Segment[], seconds: number, electrons: boolean): void {
    if (seconds <= 0) return;
    const sign = electrons ? -1 : 1;
    const seen = new Set<string>();
    for (const s of segs) {
      seen.add(s.key);
      const v = dotSpeed(s.amps) * sign;
      if (!v) continue;
      const p = (this.phase.get(s.key) ?? 0) + v * seconds;
      this.phase.set(s.key, ((p % SPACING) + SPACING) % SPACING);
    }
    for (const k of this.phase.keys()) if (!seen.has(k)) this.phase.delete(k);
  }

  offset(key: string): number {
    return this.phase.get(key) ?? 0;
  }

  clear(): void {
    this.phase.clear();
  }
}

export function drawDots(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  segs: Segment[],
  flow: Flow,
  electrons: boolean,
): void {
  if (cam.zoom < LOD_BLOCKS) return;
  const size = Math.max(2, Math.round(cam.zoom * 0.16));
  const fill = color(electrons ? SKY : AMBER);
  const edge = color(VOID);
  for (const s of segs) {
    if (Math.abs(s.amps) < QUIET) continue;
    const pts = s.pts.map(([x, y]) => cam.toScreen(x, y));
    // Arc length of the path, in cells.
    let total = 0;
    const lens: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y) / cam.zoom;
      lens.push(l);
      total += l;
    }
    if (total < 0.2) continue;
    let d = flow.offset(s.key);
    let seg = 0;
    let start = 0;
    while (d < total) {
      while (seg < lens.length - 1 && d > start + lens[seg]!) {
        start += lens[seg]!;
        seg++;
      }
      const t = lens[seg]! ? (d - start) / lens[seg]! : 0;
      const a = pts[seg]!;
      const b = pts[seg + 1]!;
      const x = Math.round(a.x + (b.x - a.x) * t - size / 2);
      const y = Math.round(a.y + (b.y - a.y) * t - size / 2);
      ctx.fillStyle = edge;
      ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, size, size);
      d += SPACING;
    }
  }
}

// ------------------------------------------------------------------ parts that do things

/** A point on a part, given in cells from its first leg before turning. */
function onPart(part: PartInstance, dx: number, dy: number): Pt {
  const [rx, ry] = rotate(dx, dy, part.rot);
  return [part.x + rx, part.y + ry];
}

/** The middle of a part's body: where it glows and smokes. */
export function heartOf(part: PartInstance): Pt {
  const b = PART_DEFS[part.type]?.body(part.props) ?? { x: 0, y: 0, w: 1, h: 1 };
  // The outline includes the legs, which stick out at the bottom.
  return onPart(part, b.x + b.w / 2, b.y + b.h * 0.45);
}

/** How badly a part is overheating: 0 up to the hottest it is made for, 1 where it breaks. */
export function overheat(part: PartInstance, celsius: number | undefined): number {
  const spec = celsius === undefined ? null : heatSpec(part.type, part.props);
  return spec ? Math.min(1, Math.max(0, (celsius! - spec.max) / (spec.fail - spec.max))) : 0;
}

export function glow(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  at: Pt,
  radius: number,
  slot: number,
  strength: number,
): void {
  const s = cam.toScreen(at[0], at[1]);
  const r = radius * cam.zoom;
  const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
  const c = color(slot);
  g.addColorStop(0, c);
  g.addColorStop(0.35, c);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = Math.max(0, Math.min(1, strength));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** How bright an LED is for a current: visible from about 0.1 mA, full at 15 mA. */
export function ledBrightness(amps: number): number {
  if (amps <= 5e-5) return 0;
  return Math.min(1, Math.pow(amps / 0.015, 0.55));
}

/** Sound on its way out, to the right of a point. */
export function ripples(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  from: Pt,
  clock: number,
  loud: number,
): void {
  const at = cam.toScreen(...from);
  ctx.strokeStyle = color(BONE);
  ctx.lineWidth = Math.max(1, cam.zoom / 12);
  const k = (clock * 3) % 1;
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = Math.max(0, (0.9 - (i + k) * 0.3) * loud);
    ctx.beginPath();
    ctx.arc(at.x - cam.zoom * 0.8, at.y, (0.4 + (i + k) * 0.45) * cam.zoom, -0.6, 0.6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Things that go on working when one bit of them is broken. */
const HALF_BROKEN: ReadonlySet<string> = new Set(['rgb', 'display', 'meter']);

export function drawLiveParts(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  scene: Scene,
  live: LiveFrame,
  style: LiveStyle,
): void {
  if (cam.zoom < LOD_BLOCKS) return;
  const { netlist: nl, frame } = live;
  for (const p of nl.parts) {
    const shape = scene.byId.get(p.id);
    if (!shape) continue;
    const part = shape.part;
    const r = frame.readouts[p.id] ?? {};
    const hot = overheat(part, r.celsius);
    if (hot > 0) {
      const at = heartOf(part);
      glow(ctx, cam, at, 1.5 + hot, BRICK, 0.2 + 0.45 * hot);
      glow(ctx, cam, at, 0.9, COPPER, 0.6 * hot);
    }
    if (damageOf(part.type, part.props) && !HALF_BROKEN.has(p.type)) continue;
    switch (p.type) {
      case 'led': {
        const b = ledBrightness(frame.i[p.legBase] ?? 0);
        if (b <= 0) break;
        const slot = (LEDS[String(part.props.color)] ?? LEDS.red!).slot;
        const dome = onPart(part, 0.5, -1.9);
        glow(ctx, cam, dome, 1.1 + 1.4 * b, slot, 0.35 + 0.5 * b);
        glow(ctx, cam, dome, 0.55, BONE, 0.25 + 0.6 * b);
        break;
      }
      case 'rgb': {
        // Three colours of light on top of each other mix.
        const dome = onPart(part, 1.5, -2);
        let all = 0;
        ctx.globalCompositeOperation = 'lighter';
        for (const { leg, led } of arrayLeds(p.type, null)) {
          const b = ledBrightness(frame.i[p.legBase + p.legs.findIndex((l) => l.name === leg)] ?? 0);
          if (b > 0) glow(ctx, cam, dome, 1.2 + 1.5 * b, led.slot, 0.3 + 0.55 * b);
          all = Math.max(all, b);
        }
        ctx.globalCompositeOperation = 'source-over';
        if (all > 0) glow(ctx, cam, dome, 0.45, BONE, 0.2 + 0.4 * all);
        break;
      }
      case 'display': {
        arrayLeds(p.type, part.props.color).forEach(({ leg, led }, i) => {
          const b = ledBrightness(frame.i[p.legBase + p.legs.findIndex((l) => l.name === leg)] ?? 0);
          if (b <= 0) return;
          const [x, y, w, h] = SEGMENT_BARS[i]!;
          const a = cam.toScreen(...onPart(part, x / AP, y / AP));
          const z = cam.toScreen(...onPart(part, (x + w) / AP, (y + h) / AP));
          glow(ctx, cam, onPart(part, (x + w / 2) / AP, (y + h / 2) / AP), 1.1, led.slot, 0.35 * b);
          ctx.globalAlpha = 0.35 + 0.65 * b;
          ctx.fillStyle = color(led.slot);
          ctx.fillRect(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(z.x - a.x), Math.abs(z.y - a.y));
          ctx.globalAlpha = 1;
        });
        break;
      }
      case 'supply': {
        // A red lamp beside the display: it is holding the current back.
        if (!r.limiting) break;
        const at = onPart(part, -4.9, -1.1);
        const s = cam.toScreen(...at);
        const size = Math.max(3, Math.round(cam.zoom * 0.35));
        glow(ctx, cam, at, 1, BRICK, 0.6);
        ctx.fillStyle = color(BRICK);
        ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
        break;
      }
      case 'bulb': {
        const g = r.glow ?? 0;
        if (g <= 0.01) break;
        const at = onPart(part, 1, -2.5);
        glow(ctx, cam, at, 1.4 + 2 * g, AMBER, 0.3 + 0.6 * g);
        glow(ctx, cam, at, 0.7, BONE, 0.2 + 0.7 * g);
        break;
      }
      case 'buzzer': {
        const amps = frame.i[p.legBase] ?? 0;
        if (amps >= 0.003) ripples(ctx, cam, onPart(part, 3.6, -2), style.clock, 1);
        break;
      }
      case 'speaker': {
        if (!r.loud) break;
        const [x, y] = heartOf(part);
        ripples(ctx, cam, [x + 1.2, y], style.clock, Math.min(1, 0.25 + r.loud));
        break;
      }
      case 'meter': {
        const lcd = meterFace(part, r);
        if (lcd) drawSprite(ctx, cam, lcd, part.x, part.y, part.rot);
        break;
      }
      case 'scope':
        drawSprite(ctx, cam, scopeFace(part, frame.traces[p.id], joined(nl, p, 1)), part.x, part.y, part.rot);
        break;
      case 'generator': {
        // Where it is in its round, unless that is too quick to see.
        if (r.phase === undefined || num(part.props.hz, 1) * style.speed > 4) break;
        const [x, y] = waveSpot(part.props, r.phase);
        const spot = onPart(part, (x + 0.5) / AP, (y + 0.5) / AP);
        glow(ctx, cam, spot, 0.6, LIME, 0.7);
        const s = cam.toScreen(...spot);
        const size = Math.max(3, Math.round((cam.zoom / AP) * 3));
        ctx.fillStyle = color(BONE);
        ctx.fillRect(Math.round(s.x - size / 2), Math.round(s.y - size / 2), size, size);
        break;
      }
      case 'flag': {
        const { net } = p.legs[0]!;
        const text = joined(nl, p, 0) ? flagText(live, net) : '';
        const tag = tagFace(part, text, voltSlot(netVolts(live, net), live.vmax) ?? FOG, style.clock);
        drawSprite(ctx, cam, tag, part.x, part.y, part.rot);
        break;
      }
      case 'clamp': {
        const wire = clampedWire(scene, part);
        const amps = wire === null ? null : wireAmps(live, scene, wire);
        const text = amps === null ? '' : ampsText(amps);
        drawSprite(ctx, cam, tagFace(part, text, AMBER, style.clock), part.x, part.y, part.rot);
        break;
      }
      case 'button': {
        if (!r.pressed) break;
        // The cap goes down: darker, with a lit ring.
        const at = cam.toScreen(...onPart(part, 1, 1.5));
        const rad = cam.zoom * 0.62;
        ctx.fillStyle = color(VOID);
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.arc(at.x, at.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color(LIME);
        ctx.lineWidth = Math.max(1, cam.zoom / 10);
        ctx.beginPath();
        ctx.arc(at.x, at.y, rad + 2, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'relay': {
        if (!r.energized) break;
        const b = shape.body;
        const s = cam.toScreen(b.x + 0.35, b.y + 0.35);
        const size = Math.max(3, Math.round(cam.zoom * 0.3));
        ctx.fillStyle = color(VOID);
        ctx.fillRect(s.x - 1, s.y - 1, size + 2, size + 2);
        ctx.fillStyle = color(LIME);
        ctx.fillRect(s.x, s.y, size, size);
        break;
      }
      case 'battery': {
        // A flat battery shows it: a little charge bar under the label.
        const soc = r.soc;
        if (soc === undefined || soc > 0.25) break;
        const b = shape.body;
        const s = cam.toScreen(b.x + 0.3, b.y + b.h - 0.6);
        const w = (b.w - 0.6) * cam.zoom;
        const h = Math.max(2, cam.zoom * 0.18);
        ctx.fillStyle = color(INK);
        ctx.fillRect(s.x, s.y, w, h);
        ctx.fillStyle = color(style.clock % 1 < 0.5 ? BRICK : AMBER);
        ctx.fillRect(s.x, s.y, Math.max(1, w * Math.max(0, soc) * 4), h);
        break;
      }
    }
  }
}
