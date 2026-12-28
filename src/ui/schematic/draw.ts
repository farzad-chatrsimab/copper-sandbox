/**
 * Puts a schematic on the screen: lines in the colours of their voltages, symbols that show
 * what their parts are doing, names, values, and the dots of the current.
 */
import { drawText, textWidth } from '../../assets/font3x5';
import {
  CurrentSolver,
  damageOf,
  meterDisplay,
  type CompiledPart,
  type Netlist,
  type PartInstance,
  type Pt,
  type Rect,
} from '../../engine';
import { arrayLeds, BATTERIES, DIALS, LEDS, RELAYS } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { color } from '../../styles/tokens';
import { LOD_BLOCKS, type Camera } from '../bench/camera';
import {
  drawDots,
  flagText,
  glow,
  ledBrightness,
  netVolts,
  overheat,
  ripples,
  voltSlot,
  type Flow,
  type LiveFrame,
  type LiveStyle,
  type Segment,
} from '../bench/live';
import { AP, drawSprite } from '../bench/painter';
import { drawBadge } from '../bench/render';
import type { Scene } from '../bench/scene';
import { partValue } from '../describe';
import type { Selection } from '../state/selection';
import type { ResistorStyle } from '../state/settings-data';
import type { NetLine, Placed, Sheet } from './layout';
import { symbolSprite, type Look } from './symbols';
import type { Unit } from './units';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, COPPER, BRICK, LIME } = SLOT;

// ------------------------------------------------------------------ what it says

/** The pixel font only has capitals, but "mV" must not turn into "MV": it has an m of its own. */
export const small = (s: string): string => s.replace(/(^|\d ?|Ω)m(?=[AVΩWsFH])/g, '$1ₘ').replace(/^-/, '−');

/** One of the three lights of an RGB LED, by the name of its symbol. */
const lightOf = (sub: string) => arrayLeds('rgb', null).find((l) => l.leg === sub)!;

/** Name and value beside (or inside) a symbol. */
export function captionOf(unit: Unit, part: PartInstance, label: string): [name: string, value: string] {
  const volts = (v: unknown): string => `${Number(v)} V`;
  switch (part.type) {
    case 'battery':
      return [label, volts(BATTERIES[String(part.props.kind)]?.volts ?? 0)];
    case 'supply':
      return [label, volts(part.props.volts ?? 0)];
    case 'opamp':
      return [`${label}${unit.sub}`, ''];
    case 'rgb':
      return [label, lightOf(unit.sub).led.name.toLowerCase()];
    case 'relay':
      return [label, unit.sub === 'coil' ? volts(RELAYS[String(part.props.volts)]?.volts ?? 0) : ''];
    case 'timer':
      return [label, '555'];
    case 'tmp36':
      return [label, 'TMP36'];
    case 'scope':
    case 'meter':
    case 'button':
    case 'switch':
    case 'slide':
    case 'tilt':
    case 'reed':
    case 'display':
    case 'bulb':
    case 'motor':
    case 'buzzer':
    case 'speaker':
    case 'bridge':
    case 'phototransistor':
      return [label, ''];
    case 'generator':
      return [label, String(part.props.wave ?? '')];
    default:
      return [label, partValue(part)];
  }
}

/** How much room the name of a symbol takes beside it (cells). */
export const captionRoom =
  (scene: Scene) =>
  (unit: Unit): number => {
    const shape = scene.byId.get(unit.id);
    if (!shape) return 0;
    return Math.max(...captionOf(unit, shape.part, shape.label).map((s) => textWidth(small(s)))) / AP;
  };

// ------------------------------------------------------------------ where the current goes

const solvers = new WeakMap<Sheet, { solver: CurrentSolver; paths: { edges: number[]; pts: Pt[] }[] }[]>();

/** Edges that follow each other without a joint: dots run along them in one go. */
function pathsOf(line: NetLine): { edges: number[]; pts: Pt[] }[] {
  const at = new Map<number, number[]>();
  line.edges.forEach((e, k) => {
    for (const p of [e.a, e.b]) at.set(p, [...(at.get(p) ?? []), k]);
  });
  const busy = new Set(line.pins.map((p) => p.point));
  const through = (p: number): boolean => at.get(p)!.length === 2 && !busy.has(p);
  const done = new Set<number>();
  const out: { edges: number[]; pts: Pt[] }[] = [];
  const follow = (start: number, k: number): void => {
    const edges: number[] = [];
    const pts: Pt[] = [line.points[start]!];
    let p = start;
    for (;;) {
      done.add(k);
      const e = line.edges[k]!;
      // (An edge that is followed from its end b counts backwards.)
      edges.push(e.a === p ? k : ~k);
      p = e.a === p ? e.b : e.a;
      pts.push(line.points[p]!);
      const next = through(p) ? at.get(p)!.find((q) => !done.has(q)) : undefined;
      if (next === undefined) break;
      k = next;
    }
    out.push({ edges, pts });
  };
  for (const [p, list] of at) if (!through(p)) for (const k of list) if (!done.has(k)) follow(p, k);
  line.edges.forEach((e, k) => {
    if (!done.has(k)) follow(e.a, k);
  });
  return out;
}

const CLOSED: ReadonlySet<Unit['shape']> = new Set([
  'ground',
  'flag',
  'motor',
  'meter',
  'supply',
  'generator',
]);

/** Every path that current takes over the sheet: along the lines, and through the symbols. */
export function sheetSegments(sheet: Sheet, live: LiveFrame): Segment[] {
  const { netlist: nl, frame } = live;
  let work = solvers.get(sheet);
  if (!work) {
    work = sheet.lines.map((l) => ({
      solver: new CurrentSolver({ n: l.points.length, edges: l.edges }),
      paths: pathsOf(l),
    }));
    solvers.set(sheet, work);
  }
  /** Current into a part through one pin of its symbol. */
  const into = (u: Placed, pin: number): number => {
    const p = nl.parts[u.unit.part];
    if (!p || p.id !== u.unit.id) return 0;
    return u.unit.pins[pin]!.legs.reduce((s, leg) => s + (frame.i[p.legBase + leg] ?? 0), 0);
  };
  const out: Segment[] = [];
  sheet.lines.forEach((l, k) => {
    const injected = new Float64Array(l.points.length);
    for (const p of l.pins) injected[p.point]! -= into(sheet.units[p.unit]!, p.pin);
    const amps = work[k]!.solver.solve(injected);
    work[k]!.paths.forEach((path, j) => {
      const first = path.edges[0]!;
      out.push({ key: `n${l.net}:${j}`, pts: path.pts, amps: first < 0 ? -amps[~first]! : amps[first]! });
    });
  });
  sheet.units.forEach((u, k) => {
    const { unit } = u;
    // (Where something is written inside, dots would only be in the way.)
    if (unit.box || CLOSED.has(unit.shape)) return;
    const spot = (pin: number): Pt => [u.pins[pin]!.x, u.pins[pin]!.y];
    if (unit.pins.length === 2) {
      const [from, to] = [spot(0), spot(1)];
      const amps = into(u, 0);
      if (unit.shape === 'capacitor' || unit.shape === 'electrolytic') {
        // Nothing crosses the gap: charge piles up on one plate and leaves the other.
        const down = Math.sign(to[1] - from[1]);
        out.push(
          { key: `u${k}:0`, pts: [from, [from[0], from[1] + down * 1.1]], amps },
          { key: `u${k}:1`, pts: [[to[0], to[1] - down * 1.1], to], amps },
        );
      } else out.push({ key: `u${k}`, pts: [from, to], amps });
      return;
    }
    const heart: Pt = [
      u.x + (unit.shape === 'amp' || unit.shape === 'bridge' ? 0 : -0.5 * (u.mirror ? -1 : 1)),
      u.y + u.h / 2,
    ];
    unit.pins.forEach((_, pin) =>
      out.push({ key: `u${k}:${pin}`, pts: [spot(pin), heart], amps: into(u, pin) }),
    );
  });
  return out;
}

// ------------------------------------------------------------------ what is where

export type SheetPick = { kind: 'part'; unit: number } | { kind: 'net'; line: number; at: Pt } | null;

/** What is at a point of the sheet: a symbol (or its name), or a line. */
export function pickSheet(
  sheet: Sheet,
  room: (unit: Unit) => number,
  x: number,
  y: number,
  tol = 0.35,
): SheetPick {
  for (const [unit, u] of sheet.units.entries()) {
    if (Math.abs(x - u.x) <= u.unit.hw && y >= u.y && y <= u.y + u.h) return { kind: 'part', unit };
    if (!u.label) continue;
    const w = room(u.unit);
    const x0 = u.label.align === 'left' ? u.label.x : u.label.x - w;
    if (x >= x0 && x <= x0 + w && Math.abs(y - u.label.y) < 0.9) return { kind: 'part', unit };
  }
  let best: SheetPick = null;
  let least = tol;
  for (const [line, l] of sheet.lines.entries())
    for (const e of l.edges) {
      const [ax, ay] = l.points[e.a]!;
      const [bx, by] = l.points[e.b]!;
      const px = Math.min(Math.max(x, Math.min(ax, bx)), Math.max(ax, bx));
      const py = Math.min(Math.max(y, Math.min(ay, by)), Math.max(ay, by));
      const d = Math.hypot(x - px, y - py);
      if (d >= least) continue;
      least = d;
      best = { kind: 'net', line, at: [px, py] };
    }
  return best;
}

// ------------------------------------------------------------------ drawing

export interface SheetInput {
  sheet: Sheet;
  scene: Scene;
  netlist: Netlist;
  camera: Camera;
  width: number;
  height: number;
  dpr: number;
  selection: Selection;
  /** What the pointer is on, here or in another view. */
  hover: { part: string | null; net: number | null };
  resistors: ResistorStyle;
  badges: ReadonlyMap<string, 'error' | 'warning'>;
  live: { frame: LiveFrame; segments: Segment[]; flow: Flow; style: LiveStyle } | null;
}

type Ctx = CanvasRenderingContext2D;

/** Text at a point of the sheet (in cells), moved by whole art pixels. */
function text(
  ctx: Ctx,
  cam: Camera,
  s: string,
  at: Pt,
  dx: number,
  dy: number,
  slot: number,
  align: 'left' | 'center' | 'right' = 'left',
  size = 1,
): void {
  const k = cam.zoom / AP;
  const p = cam.toScreen(...at);
  const said = small(s);
  const w = textWidth(said) * size;
  const x = align === 'left' ? dx : align === 'right' ? dx - w : dx - Math.floor(w / 2);
  drawText(ctx, said, Math.round(p.x + x * k), Math.round(p.y + dy * k), color(slot), k * size);
}

/** A straight piece of line, two art pixels wide (`more` pixels wider on every side). */
function bar(ctx: Ctx, cam: Camera, a: Pt, b: Pt, more = 0): void {
  const k = cam.zoom / AP;
  const p = cam.toScreen(Math.min(a[0], b[0]), Math.min(a[1], b[1]));
  const q = cam.toScreen(Math.max(a[0], b[0]), Math.max(a[1], b[1]));
  const t = Math.max(1, (1 + more) * k);
  const x = Math.round(p.x - t);
  const y = Math.round(p.y - t);
  ctx.fillRect(x, y, Math.round(q.x + t) - x, Math.round(q.y + t) - y);
}

function drawPaper(ctx: Ctx, cam: Camera, width: number, height: number): void {
  ctx.fillStyle = color(INK);
  ctx.fillRect(0, 0, width, height);
  const z = cam.zoom;
  if (z < LOD_BLOCKS) return;
  // Squared paper: a faint line for every cell, a clearer one for every fifth.
  ctx.fillStyle = color(SLATE);
  for (const [axis, size, across] of [
    ['x', width, height],
    ['y', height, width],
  ] as const) {
    const start = Math.floor(cam[axis]);
    for (let c = start; (c - cam[axis]) * z <= size; c++) {
      ctx.globalAlpha = c % 5 ? 0.16 : 0.4;
      const s = Math.round((c - cam[axis]) * z);
      if (axis === 'x') ctx.fillRect(s, 0, 1, across);
      else ctx.fillRect(0, s, across, 1);
    }
  }
  ctx.globalAlpha = 1;
}

const NOT_IN_USE: Look = {
  line: BONE,
  fill: null,
  on: false,
  wave: '',
  flip: false,
  mirror: false,
  swap: false,
  cells: 1,
  resistors: 'box',
};

const CELLS: Record<string, number> = { aa: 1, coin: 1 };

/** What a symbol looks like at this moment. */
function lookOf(u: Placed, part: PartInstance, p: CompiledPart, input: SheetInput): Look {
  const { props } = part;
  const { live } = input;
  const r = live?.frame.frame.readouts[part.id] ?? {};
  const broken = !!damageOf(part.type, props);
  const look: Look = {
    ...NOT_IN_USE,
    line: broken && part.type !== 'meter' ? STEEL : BONE,
    flip: u.flip,
    mirror: u.mirror,
    swap: u.swap,
    resistors: input.resistors,
  };
  const amps = live?.frame.frame.i[p.legBase + (u.unit.pins[0]?.legs[0] ?? 0)] ?? 0;
  switch (part.type) {
    case 'switch':
      look.on = props.on === true;
      break;
    case 'button':
      look.on = !!r.pressed;
      break;
    case 'tilt':
      look.on = props.tilted !== true;
      break;
    case 'reed':
      look.on = props.magnet === true || broken;
      break;
    case 'slide':
      look.on = props.right === true;
      break;
    case 'relay':
      look.on = !!r.energized;
      if (u.unit.sub === 'coil' && r.energized) look.fill = COPPER;
      break;
    case 'fuse':
      look.on = !broken;
      break;
    case 'battery':
      look.cells = CELLS[String(props.kind)] ?? 2;
      break;
    case 'generator':
      look.wave = String(props.wave ?? 'sine');
      break;
    case 'led':
    case 'rgb': {
      const led = u.unit.sub ? lightOf(u.unit.sub).led : (LEDS[String(props.color)] ?? LEDS.red!);
      look.fill = ledBrightness(amps) > 0.03 ? led.slot : INK;
      break;
    }
    case 'bulb':
      if ((r.glow ?? 0) > 0.03) look.fill = AMBER;
      break;
  }
  return look;
}

/** The bars of a digit, in art pixels of a picture of 12 by 20 (as on the display itself: A to G). */
const DIGIT: [number, number, number, number][] = [
  [2, 0, 8, 2],
  [10, 2, 2, 7],
  [10, 11, 2, 7],
  [2, 18, 8, 2],
  [0, 11, 2, 7],
  [0, 2, 2, 7],
  [2, 9, 8, 2],
  [13, 18, 2, 2],
];

function drawBox(
  ctx: Ctx,
  input: SheetInput,
  u: Placed,
  part: PartInstance,
  p: CompiledPart,
  look: Look,
): void {
  const { camera: cam, live } = input;
  const k = cam.zoom / AP;
  const { hw } = u.unit;
  const at = (x: number, y: number): Pt => [u.x + x / AP, u.y + y / AP];
  const h = u.h * AP;
  const w = hw * AP;
  ctx.fillStyle = color(look.line);
  bar(ctx, cam, at(-w, 0), at(w, h));
  const a = cam.toScreen(...at(-w + 1, 1));
  ctx.fillStyle = color(VOID);
  ctx.fillRect(Math.round(a.x), Math.round(a.y), Math.round((2 * w - 2) * k), Math.round((h - 2) * k));
  if (cam.zoom < LOD_BLOCKS) return;
  const up = u.unit.pins.some((q) => q.side === 'up');
  const [name, value] = captionOf(u.unit, part, input.scene.labels.get(part.id) ?? '');
  text(ctx, cam, name, at(0, 0), 0, up ? 10 : 4, look.line, 'center');
  text(ctx, cam, value, at(0, 0), 0, up ? 16 : 10, FOG, 'center');
  u.unit.pins.forEach((pin, i) => {
    const s = u.pins[i]!;
    const spot: Pt = [s.x, s.y];
    if (s.side === 'left') text(ctx, cam, pin.name, spot, 4, -2, FOG);
    else if (s.side === 'right') text(ctx, cam, pin.name, spot, -4, -2, FOG, 'right');
    else text(ctx, cam, pin.name, spot, 0, s.side === 'up' ? 3 : -8, FOG, 'center');
  });
  if (part.type === 'display') {
    // The digit itself, as it looks at the moment.
    const led = LEDS[String(part.props.color)] ?? LEDS.red!;
    DIGIT.forEach(([x, y, dw, dh], i) => {
      const amps = live?.frame.frame.i[p.legBase + (u.unit.pins[i]?.legs[0] ?? 0)] ?? 0;
      const s = cam.toScreen(...at(4 + x, h / 2 - 8 + y));
      ctx.fillStyle = color(Math.abs(ledBrightness(Math.abs(amps))) > 0.03 ? led.slot : INK);
      ctx.fillRect(Math.round(s.x), Math.round(s.y), Math.round(dw * k), Math.round(dh * k));
    });
  }
}

/** A red cross over a part that is broken. */
function cross(ctx: Ctx, cam: Camera, u: Placed): void {
  const c = cam.toScreen(u.x, u.y + u.h / 2);
  const r = cam.zoom * 0.8;
  ctx.lineCap = 'butt';
  for (const [slot, width] of [
    [VOID, 0.45],
    [BRICK, 0.22],
  ] as const) {
    ctx.strokeStyle = color(slot);
    ctx.lineWidth = width * cam.zoom;
    ctx.beginPath();
    ctx.moveTo(c.x - r, c.y - r);
    ctx.lineTo(c.x + r, c.y + r);
    ctx.moveTo(c.x + r, c.y - r);
    ctx.lineTo(c.x - r, c.y + r);
    ctx.stroke();
  }
}

function drawFlag(ctx: Ctx, input: SheetInput, u: Placed, part: PartInstance, p: CompiledPart): void {
  const { camera: cam, live } = input;
  const net = p.legs[0]!.net;
  const said = live && u.pins[0]!.net >= 0 ? flagText(live.frame, net) : '';
  const slot = (live && voltSlot(netVolts(live.frame, net), live.frame.vmax)) ?? FOG;
  ctx.fillStyle = color(slot);
  bar(ctx, cam, [u.x, u.y + 1.4], [u.x, u.y + u.h]);
  bar(ctx, cam, [u.x - 2.35, u.y + 0.15], [u.x + 2.35, u.y + 1.25]);
  ctx.fillStyle = color(VOID);
  bar(ctx, cam, [u.x - 2.35, u.y + 0.15], [u.x + 2.35, u.y + 1.25], -1.9);
  const a = cam.toScreen(u.x - 2.3, u.y + 0.2);
  ctx.fillRect(a.x, a.y, 4.6 * cam.zoom, cam.zoom);
  text(
    ctx,
    cam,
    said || (input.scene.labels.get(part.id) ?? ''),
    [u.x, u.y],
    0,
    3,
    said ? BONE : FOG,
    'center',
  );
}

/** What a multimeter shows, in its circle and beside it. */
function meterText(part: PartInstance, readouts: Record<string, number> | undefined): [string, string] {
  const dial = String(part.props.dial ?? 'off');
  const letter = { vdc: 'V', vac: '~V', ohm: 'Ω', diode: '→', beep: 'Ω', ma: 'mA', a: 'A' }[dial] ?? '-';
  if (!readouts || dial === 'off') return [letter, DIALS.find((d) => d.key === dial)?.short ?? ''];
  const { text: shown, unit } = meterDisplay(dial, readouts);
  return [letter, `${shown} ${unit}`.trim()];
}

/** Light and heat that a part gives off (drawn under everything else). */
function drawGlow(ctx: Ctx, input: SheetInput, u: Placed): void {
  const { camera: cam, scene, netlist, live } = input;
  const p = netlist.parts[u.unit.part];
  const part = scene.byId.get(u.unit.id)?.part;
  if (!p || !part || !live) return;
  const { frame } = live.frame;
  const r = frame.readouts[part.id] ?? {};
  const heart: Pt = [u.x, u.y + u.h / 2];
  const hot = overheat(part, r.celsius);
  if (hot > 0) glow(ctx, cam, heart, 2 + hot, BRICK, 0.25 + 0.45 * hot);
  if (part.type === 'bulb' && r.glow) glow(ctx, cam, heart, 2 + 2 * r.glow, AMBER, 0.6 * r.glow);
  if (part.type === 'led' || part.type === 'rgb') {
    const { fill } = lookOf(u, part, p, input);
    const b = ledBrightness(frame.i[p.legBase + (u.unit.pins[0]?.legs[0] ?? 0)] ?? 0);
    if (fill !== null && b > 0.03) glow(ctx, cam, heart, 1.4 + 1.6 * b, fill, 0.3 + 0.45 * b);
  }
}

function drawUnit(ctx: Ctx, input: SheetInput, u: Placed): void {
  const { camera: cam, scene, netlist, live } = input;
  const p = netlist.parts[u.unit.part];
  const part = scene.byId.get(u.unit.id)?.part;
  if (!p || !part) return;
  const { frame } = live ?? {};
  const r = frame?.frame.readouts[part.id] ?? {};
  const heart: Pt = [u.x, u.y + u.h / 2];

  // Pins that lead nowhere end in a little ring.
  ctx.lineWidth = Math.max(1, cam.zoom / AP);
  ctx.strokeStyle = color(FOG);
  for (const s of u.pins) {
    if (s.net >= 0) continue;
    const c = cam.toScreen(
      s.x + (s.side === 'left' ? -0.25 : s.side === 'right' ? 0.25 : 0),
      s.y + (s.side === 'up' ? -0.25 : s.side === 'down' ? 0.25 : 0),
    );
    ctx.beginPath();
    ctx.arc(c.x, c.y, cam.zoom * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (u.unit.shape === 'flag') {
    drawFlag(ctx, input, u, part, p);
    return;
  }
  const look = lookOf(u, part, p, input);
  if (u.unit.box) drawBox(ctx, input, u, part, p, look);
  else {
    const sprite = symbolSprite(u.unit, look);
    if (sprite) drawSprite(ctx, cam, sprite, u.x, u.y, 0);
  }
  if (
    damageOf(part.type, part.props) &&
    part.type !== 'meter' &&
    part.type !== 'fuse' &&
    part.type !== 'reed'
  )
    cross(ctx, cam, u);

  if (cam.zoom < LOD_BLOCKS) return;
  // Letters are written after turning, so they always stand upright.
  const [name, usual] = captionOf(u.unit, part, scene.labels.get(part.id) ?? '');
  let value = usual;
  if (part.type === 'motor') text(ctx, cam, 'M', heart, 0, -5, look.line, 'center', 2);
  if (part.type === 'meter') {
    const [letter, shown] = meterText(part, frame?.frame.readouts[part.id]);
    text(
      ctx,
      cam,
      letter,
      heart,
      0,
      letter.length > 1 ? -2 : -5,
      look.line,
      'center',
      letter.length > 1 ? 1 : 2,
    );
    value = shown;
  }
  // In the empty corner beside a slanting side.
  if (u.unit.shape === 'amp')
    text(ctx, cam, name, [u.x, u.y], u.mirror ? -5 : 5, 0, BONE, u.mirror ? 'right' : 'left');
  if (u.unit.shape === 'bridge') text(ctx, cam, name, [u.x, u.y], -7, 1, BONE, 'right');
  if (u.label) {
    const lines = value ? 2 : 1;
    const top = lines === 2 ? -6 : -2;
    const spot: Pt = [u.label.x, u.label.y];
    text(ctx, cam, name, spot, 0, top, BONE, u.label.align);
    if (value)
      text(ctx, cam, value, spot, 0, top + 7, part.type === 'meter' && live ? LIME : FOG, u.label.align);
  }
  if (part.type === 'motor' && live) {
    // A mark that goes round with the axle.
    const c = cam.toScreen(...heart);
    const a = r.angle ?? 0;
    const size = Math.max(2, cam.zoom * 0.25);
    ctx.fillStyle = color(AMBER);
    ctx.fillRect(
      Math.round(c.x + Math.cos(a) * cam.zoom * 1.05 - size / 2),
      Math.round(c.y + Math.sin(a) * cam.zoom * 1.05 - size / 2),
      size,
      size,
    );
  }
  if (live) {
    const loud = part.type === 'buzzer' ? ((frame!.frame.i[p.legBase] ?? 0) >= 0.003 ? 1 : 0) : (r.loud ?? 0);
    if (loud > 0) ripples(ctx, cam, [u.x + 2.2, heart[1]], live.style.clock, Math.min(1, 0.25 + loud));
  }
}

const boundsOf = (u: Placed): Rect => ({ x: u.x - u.unit.hw, y: u.y, w: 2 * u.unit.hw, h: u.h });

export function drawSheet(ctx: Ctx, input: SheetInput): void {
  const { sheet, camera: cam, width, height, dpr, netlist, live, hover, selection } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  drawPaper(ctx, cam, width, height);
  for (const u of sheet.units) drawGlow(ctx, input, u);

  // ---------------------------------------------------------------- lines
  const chosen = new Set<number>();
  for (const id of selection.wires) {
    const net = netlist.wireNet.get(id);
    if (net !== undefined) chosen.add(net);
  }
  const slotOf = (net: number): number => {
    if (!live?.style.volts) return COPPER;
    return voltSlot(netVolts(live.frame, net), live.frame.vmax) ?? STEEL;
  };
  for (const l of sheet.lines) {
    const each = (more: number): void => {
      for (const e of l.edges) bar(ctx, cam, l.points[e.a]!, l.points[e.b]!, more);
    };
    if (chosen.has(l.net) || hover.net === l.net) {
      ctx.fillStyle = color(chosen.has(l.net) ? AMBER : FOG);
      each(1.2);
    }
    ctx.fillStyle = color(slotOf(l.net));
    each(0);
    for (const d of l.dots) {
      const c = cam.toScreen(...d);
      const size = Math.max(3, Math.round((cam.zoom * 6) / AP));
      ctx.fillRect(Math.round(c.x - size / 2), Math.round(c.y - size / 2), size, size);
    }
  }
  // Where lines cross without meeting, the level one makes way for the other.
  for (const { at, over } of sheet.crossings) {
    ctx.fillStyle = color(INK);
    bar(ctx, cam, [at[0] - 0.25, at[1]], [at[0] + 0.25, at[1]], 0.3);
    ctx.fillStyle = color(slotOf(over));
    bar(ctx, cam, [at[0], at[1] - 0.3], [at[0], at[1] + 0.3]);
  }

  // ---------------------------------------------------------------- symbols
  for (const u of sheet.units) drawUnit(ctx, input, u);
  if (live?.style.dots) drawDots(ctx, cam, live.segments, live.flow, live.style.electrons);

  // ---------------------------------------------------------------- voltages
  if (live && cam.zoom >= LOD_BLOCKS)
    for (const l of sheet.lines) {
      const said = flagText(live.frame, l.net);
      if (!said) continue;
      const a = cam.toScreen(l.tag[0], l.tag[1] - 1);
      ctx.fillStyle = color(INK);
      ctx.globalAlpha = 0.7;
      const k = cam.zoom / AP;
      ctx.fillRect(a.x - k, a.y - k, (textWidth(small(said)) + 2) * k, 7 * k);
      ctx.globalAlpha = 1;
      text(ctx, cam, said, l.tag, 0, -8, slotOf(l.net) === COPPER ? BONE : slotOf(l.net));
    }

  // ---------------------------------------------------------------- what is wrong, and selected
  const marked = new Set<string>();
  for (const u of sheet.units) {
    // (Once for a part with several symbols.)
    const badge = input.badges.get(u.unit.id);
    if (badge && !marked.has(u.unit.id)) drawBadge(ctx, cam, boundsOf(u), badge);
    marked.add(u.unit.id);
  }
  for (const u of sheet.units) {
    const sel = selection.parts.has(u.unit.id);
    if (!sel && hover.part !== u.unit.id) continue;
    const b = boundsOf(u);
    const a = cam.toScreen(b.x, b.y);
    ctx.strokeStyle = color(sel ? AMBER : FOG);
    ctx.lineWidth = sel ? 2 : 1;
    ctx.setLineDash(sel ? [6, 4] : []);
    ctx.strokeRect(
      Math.round(a.x) - 3,
      Math.round(a.y) + 3,
      Math.round(b.w * cam.zoom) + 6,
      Math.round(b.h * cam.zoom) - 6,
    );
    ctx.setLineDash([]);
  }
}
