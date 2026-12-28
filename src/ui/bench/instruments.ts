/**
 * The instruments on the bench: what they look like switched off (sprites), what is on their
 * displays while the circuit runs, and where their dials and buttons are. All positions are
 * in art pixels from the part's first leg, before turning.
 */
import { textWidth } from '../../assets/font3x5';
import { formatSI, meterDisplay, rotate, waveAt } from '../../engine';
import type { Display, PartInstance, Props, Rot, Trace } from '../../engine';
import { DIALS, GENERATOR, SCOPE, type Dial } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { onPaletteChange, SIGNAL } from '../../styles/tokens';
import { AP, ellipse, makeCanvas, num, Painter, type Ctx2D, type DrawFn, type Sprite } from './painter';
import { paintScope } from './scope';

const { VOID, INK, SLATE, STEEL, FOG, BONE, LIME, AMBER, COPPER, BRICK, SKY } = SLOT;

/** A number and its unit in the pixel font: small m for milli, no space. */
export const pixelText = (text: string): string => text.replace(/m(?=[AVΩWs])/g, 'ₘ').replace(' ', '');

/** A tiny picture: '#' is a lit pixel. */
function bitmap(p: Painter, rows: readonly string[], x: number, y: number, c: number): void {
  rows.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && p.px(x + i, y + j, c)));
}

const at = (part: PartInstance, wx: number, wy: number): [number, number] => {
  const [dx, dy] = rotate(wx - part.x, wy - part.y, ((4 - part.rot) % 4) as Rot);
  return [dx * AP, dy * AP];
};

const within = (x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

// ------------------------------------------------------------------ multimeter

export const LCD = { x: -36, y: -86, w: 40, h: 24 } as const;
const KNOB = { x: -16, y: -39, r: 9 } as const;

/** Little pictures for what has no letters. */
const MARKS: Partial<Record<Dial, readonly string[]>> = {
  diode: ['#..#', '##.#', '####', '##.#', '#..#'],
  beep: ['....#.', '..#..#', '#..#.#', '..#..#', '....#.'],
};

/** Which way the dial points for its nth setting (radians, clockwise from the top). */
const dialAngle = (n: number): number => ((-140 + 40 * n) * Math.PI) / 180;

export const drawMeter: DrawFn = (p, X, Y, props) => {
  const x = (dx: number) => X(0) + dx;
  const y = (dy: number) => Y(0) + dy;
  p.box(x(-41), y(-92), 50, 97, AMBER, 4);
  p.box(x(-38), y(-89), 44, 91, INK, 2);
  paintLcd(p, x(LCD.x), y(LCD.y), null);
  // The dial, and what it can be set to around it.
  DIALS.forEach(({ key, mark }, n) => {
    const a = dialAngle(n);
    const cx = Math.round(x(KNOB.x) + Math.sin(a) * 16);
    const cy = Math.round(y(KNOB.y) - Math.cos(a) * 16);
    const c = key === props.dial ? AMBER : STEEL;
    const pic = MARKS[key];
    if (pic) bitmap(p, pic, cx - 2, cy - 2, c);
    else p.ctext(pixelText(mark), cx, cy - 2, c);
  });
  p.blob(x(KNOB.x) - 9, y(KNOB.y) - 9, 18, 18, ellipse(18, 18), SLATE);
  const a = dialAngle(
    Math.max(
      0,
      DIALS.findIndex((d) => d.key === props.dial),
    ),
  );
  for (let r = 0; r < 8; r += 0.5)
    p.px(Math.round(x(KNOB.x) - 0.5 + Math.sin(a) * r), Math.round(y(KNOB.y) - 0.5 - Math.cos(a) * r), BONE);
  // The jacks.
  for (const [dx, name, c] of [
    [0, 'VΩ', BRICK],
    [-16, 'COM', STEEL],
    [-32, '10A', BRICK],
  ] as const) {
    p.ctext(name, x(dx), y(-12), FOG);
    p.blob(x(dx) - 5, y(-5), 10, 10, ellipse(10, 10), c);
    p.rect(x(dx) - 1, y(-1), 2, 2, VOID);
  }
};

/** Digits made of seven bars, the way a liquid crystal display does it: a b c d e f g. */
const SEVEN: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  O: 'abcdef',
  L: 'fed',
};
const BARS: Record<string, readonly [number, number, number, number]> = {
  a: [1, 0, 3, 1],
  b: [4, 1, 1, 3],
  c: [4, 5, 1, 3],
  d: [1, 8, 3, 1],
  e: [0, 5, 1, 3],
  f: [0, 1, 1, 3],
  g: [1, 4, 3, 1],
};

/** A multimeter's display with its top left corner at (x, y); null: switched off. */
export function paintLcd(p: Painter, x: number, y: number, d: Display | null): void {
  p.rect(x, y, LCD.w, LCD.h, VOID);
  p.rect(x + 1, y + 1, LCD.w - 2, LCD.h - 2, d ? FOG : STEEL);
  if (!d) return;
  p.rect(x + 1, y + 1, LCD.w - 2, 1, BONE);
  // From the right, so that the digits don't move about when a minus comes along.
  let at = x + LCD.w - 3;
  for (const ch of [...d.text].reverse()) {
    if (ch === '.') {
      p.rect(at, y + 12, 1, 1, VOID);
      at -= 1;
      continue;
    }
    at -= 5;
    for (const bar of SEVEN[ch] ?? '') {
      const [bx, by, bw, bh] = BARS[bar]!;
      p.rect(at + bx, y + 4 + by, bw, bh, VOID);
    }
    at -= 2;
  }
  const unit = pixelText(d.unit);
  p.text(unit, x + LCD.w - 3 - textWidth(unit), y + 16, INK);
  p.text(d.kind, x + 4, y + 16, INK);
  if (d.beep) bitmap(p, MARKS.beep!, x + 14, y + 16, INK);
}

/** The dial setting at a point on the bench, when it is on the dial or one of its marks. */
export function dialAt(part: PartInstance, wx: number, wy: number): Dial | null {
  const [x, y] = at(part, wx, wy);
  const dx = x - KNOB.x;
  const dy = y - KNOB.y;
  if (Math.hypot(dx, dy) > 23 || Math.hypot(dx, dy) < 3) return null;
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return DIALS[Math.min(DIALS.length - 1, Math.max(0, Math.round((deg + 140) / 40)))]!.key;
}

// ------------------------------------------------------------------ oscilloscope

export const SCREEN = { x: -31, y: -86, w: SCOPE.across * 7, h: SCOPE.down * 7 } as const;
const AUTO = { x: 45, y: -22, w: 20, h: 11 } as const;
const KNOBS = [
  { key: 'time', y: -78, slot: FOG },
  { key: 'volts1', y: -60, slot: SIGNAL.ch1 },
  { key: 'volts2', y: -42, slot: SIGNAL.ch2 },
] as const;
const KNOBS_X = 60;

/** A small knob, turned as far as it is set (0 to 1). */
function knob(p: Painter, cx: number, cy: number, r: number, share: number, slot: number): void {
  p.blob(cx - r, cy - r, 2 * r, 2 * r, ellipse(2 * r, 2 * r), INK);
  const a = ((-135 + 270 * Math.min(1, Math.max(0, share))) * Math.PI) / 180;
  for (let k = 0; k < r - 1; k += 0.5)
    p.px(Math.round(cx - 0.5 + Math.sin(a) * k), Math.round(cy - 0.5 - Math.cos(a) * k), slot);
}

const placeIn = (steps: readonly number[], v: number): number =>
  Math.max(0, steps.indexOf(v)) / (steps.length - 1);

export const drawScope: DrawFn = (p, X, Y, props) => {
  const x = (dx: number) => X(0) + dx;
  const y = (dy: number) => Y(0) + dy;
  p.box(x(-35), y(-91), 102, 96, STEEL, 2);
  p.box(x(SCREEN.x) - 2, y(SCREEN.y) - 2, SCREEN.w + 4, SCREEN.h + 4, VOID, 1);
  for (const { key, y: ky, slot } of KNOBS)
    knob(
      p,
      x(KNOBS_X),
      y(ky),
      5,
      placeIn(key === 'time' ? SCOPE.times : SCOPE.volts, num(props[key], key === 'time' ? 0.1 : 2)),
      slot,
    );
  p.box(x(AUTO.x), y(AUTO.y), AUTO.w, AUTO.h, SLATE, 1);
  p.ctext('AUTO', x(AUTO.x + AUTO.w / 2), y(AUTO.y + 3), BONE);
  for (const [dx, name, c] of [
    [0, 'CH1', SIGNAL.ch1],
    [16, 'CH2', SIGNAL.ch2],
    [32, 'GND', VOID],
  ] as const) {
    p.ctext(name, x(dx), y(-13), VOID);
    p.blob(x(dx) - 5, y(-5), 10, 10, ellipse(10, 10), c === VOID ? INK : c);
    p.rect(x(dx) - 1, y(-1), 2, 2, VOID);
  }
};

/** The knob or button of an oscilloscope at a point on the bench. */
export function scopeKnobAt(
  part: PartInstance,
  wx: number,
  wy: number,
): 'time' | 'volts1' | 'volts2' | 'auto' | null {
  const [x, y] = at(part, wx, wy);
  if (within(x, y, AUTO)) return 'auto';
  if (Math.abs(x - KNOBS_X) > 8) return null;
  return KNOBS.find((k) => Math.abs(y - k.y) <= 8)?.key ?? null;
}

// ------------------------------------------------------------------ function generator

const WAVE = { x: -77, y: -9, w: 38, h: 14 } as const;
const WAVES = [
  { key: 'sine', pic: ['.#...', '#.#.#', '...#.'] },
  { key: 'square', pic: ['###..', '#.#.#', '..###'] },
  { key: 'triangle', pic: ['..#..', '.#.#.', '#...#'] },
  { key: 'ramp', pic: ['..#.#', '.##.#', '#.##.'] },
] as const;
const WAVE_KEYS = { x: -79, y: 19, step: 11 } as const;
const HZ_KNOB = { x: -27, y: -2, r: 7 } as const;
const VPP_KNOB = { x: -27, y: 24, r: 5 } as const;

/** Once round, and a bit: how high the wave is at a column of the little screen. */
const waveY = (props: Props, i: number): number =>
  Math.round(
    WAVE.y +
      (WAVE.h - 1) *
        (0.5 - waveAt(String(props.wave), (i / (WAVE.w - 1)) % 1.000001, num(props.duty, 0.5)) / 2),
  );

export const drawGenerator: DrawFn = (p, X, Y, props) => {
  const x = (dx: number) => X(0) + dx;
  const y = (dy: number) => Y(0) + dy;
  // Its leads: the signal and 0 V.
  for (const [dy, c] of [
    [0, COPPER],
    [24, SKY],
  ] as const) {
    p.rect(x(-12), y(dy - 2), 12, 4, VOID);
    p.rect(x(-12), y(dy - 1), 11, 2, c);
    p.rect(x(-3), y(dy - 1), 5, 2, FOG);
  }
  p.box(x(-84), y(-15), 74, 54, STEEL, 2);
  p.box(x(-79), y(-11), 42, 26, VOID, 1, INK);
  let last = waveY(props, 0);
  for (let i = 0; i < WAVE.w; i++) {
    const h = waveY(props, i);
    p.rect(x(WAVE.x + i), y(Math.min(h, last)), 1, Math.abs(h - last) + 1, LIME);
    last = h;
  }
  p.text(pixelText(formatSI(num(props.hz, 1), 'Hz')), x(-76), y(8), AMBER);
  WAVES.forEach(({ key, pic }, i) => {
    const on = key === props.wave;
    p.box(x(WAVE_KEYS.x + i * WAVE_KEYS.step), y(WAVE_KEYS.y), 9, 9, on ? LIME : SLATE, 1);
    bitmap(p, pic, x(WAVE_KEYS.x + i * WAVE_KEYS.step + 2), y(WAVE_KEYS.y + 3), on ? VOID : FOG);
  });
  const { hzMin, hzMax, vpp } = GENERATOR;
  const turn = Math.log(num(props.hz, 1) / hzMin) / Math.log(hzMax / hzMin);
  knob(p, x(HZ_KNOB.x), y(HZ_KNOB.y), HZ_KNOB.r, turn, BONE);
  p.ctext('HZ', x(HZ_KNOB.x), y(7), VOID);
  knob(p, x(VPP_KNOB.x), y(VPP_KNOB.y), VPP_KNOB.r, num(props.vpp, 6) / vpp, BONE);
  p.ctext('V', x(VPP_KNOB.x), y(31), VOID);
  p.box(x(-18), y(-4), 7, 8, COPPER, 2);
  p.box(x(-18), y(20), 7, 8, INK, 2);
};

/** The knob or button of a function generator at a point on the bench. */
export function generatorKnobAt(part: PartInstance, wx: number, wy: number): string | null {
  const [x, y] = at(part, wx, wy);
  if (Math.hypot(x - VPP_KNOB.x, y - VPP_KNOB.y) < 9) return 'vpp';
  if (y >= WAVE_KEYS.y - 1 && y <= WAVE_KEYS.y + 10)
    return WAVES[Math.floor((x - WAVE_KEYS.x + 1) / WAVE_KEYS.step)]?.key ?? null;
  return null;
}

/** The knob, button or dial setting of any instrument at a point on the bench. */
export function knobAt(part: PartInstance | undefined, w: { x: number; y: number }): string | null {
  switch (part?.type) {
    case 'meter':
      return dialAt(part, w.x, w.y);
    case 'scope':
      return scopeKnobAt(part, w.x, w.y);
    case 'generator':
      return generatorKnobAt(part, w.x, w.y);
    default:
      return null;
  }
}

/** Where on its little screen a function generator is in its round (art pixels). */
export const waveSpot = (props: Props, phase: number): [number, number] => {
  const i = Math.round(phase * (WAVE.w - 1));
  return [WAVE.x + i, waveY(props, i)];
};

// ------------------------------------------------------------------ probes

const TAG = { w: 38, h: 13 } as const;

export const drawFlag: DrawFn = (p, X, Y) => {
  p.rect(X(0) - 2, Y(0) - 14, 4, 13, VOID);
  p.rect(X(0) - 1, Y(0) - 14, 1, 14, FOG);
  p.rect(X(0), Y(0) - 14, 1, 14, STEEL);
  p.rect(X(0) - 1, Y(0) - 1, 2, 2, COPPER);
  paintTag(p, X(0) - 2, Y(0) - 24, '', FOG);
};

export const drawClamp: DrawFn = (p, X, Y) => {
  // Two jaws that close around the wire, and the display on their handle.
  const ring = ellipse(13, 13);
  const hole = ellipse(7, 7);
  p.box(X(0) - 3, Y(0) - 16, 6, 11, SLATE, 1);
  p.blob(X(0) - 7, Y(0) - 7, 13, 13, (x, y) => ring(x, y) && !hole(x - 3, y - 3), BRICK);
  paintTag(p, X(0) - 6, Y(0) - 28, '', FOG);
};

/** A small dark display with a reading on it. */
function paintTag(p: Painter, x: number, y: number, text: string, slot: number): void {
  p.box(x, y, TAG.w, TAG.h, INK, 1);
  p.ctext(text || '---', x + TAG.w / 2, y + 4, text ? slot : STEEL);
}

// ------------------------------------------------------------------ while it runs

/** What is on the display of each instrument, painted once for every change. */
const faces = new Map<string, { key: string; data: unknown; sprite: Sprite; ctx: Ctx2D }>();
onPaletteChange(() => faces.clear());

function face(
  id: string,
  key: string,
  data: unknown,
  box: { x: number; y: number; w: number; h: number },
  paint: (p: Painter) => void,
): Sprite {
  let f = faces.get(id);
  if (f && f.key === key && f.data === data) return f.sprite;
  if (!f || f.sprite.w !== box.w || f.sprite.h !== box.h) {
    if (faces.size > 200) faces.clear();
    const { canvas, ctx } = makeCanvas(box.w, box.h);
    f = { key, data, ctx, sprite: { canvas, ox: -box.x, oy: -box.y, w: box.w, h: box.h } };
    faces.set(id, f);
  }
  f.key = key;
  f.data = data;
  f.ctx.clearRect(0, 0, box.w, box.h);
  paint(new Painter(f.ctx));
  return f.sprite;
}

/** The display of a multimeter that is switched on. */
export function meterFace(part: PartInstance, readouts: Record<string, number>): Sprite | null {
  if (part.props.dial === 'off' || readouts.reading === undefined) return null;
  const d = meterDisplay(String(part.props.dial), readouts);
  return face(part.id, `${d.text} ${d.unit} ${d.kind} ${d.beep}`, null, LCD, (p) => paintLcd(p, 0, 0, d));
}

/** The picture on an oscilloscope (with `second`: something is connected to channel 2). */
export function scopeFace(part: PartInstance, trace: Trace | undefined, second: boolean): Sprite {
  const { time, volts1, volts2, zero1, zero2 } = part.props;
  const key = [trace?.seq, time, volts1, volts2, zero1, zero2, second].join();
  return face(part.id, key, trace?.data, SCREEN, (p) =>
    paintScope(p.ctx, SCREEN.w, SCREEN.h, trace, part.props, { line: 1, detail: false, second }),
  );
}

/** Numbers that change all the time can't be read: new ones come this often (s). */
const TAG_EVERY = 0.2;
const tags = new WeakMap<PartInstance, { text: string; slot: number; since: number }>();

/** The reading on a voltage flag or a current clamp (an empty text: none). */
export function tagFace(part: PartInstance, text: string, slot: number, clock: number): Sprite {
  let t = tags.get(part);
  // (The clock stands still while the circuit is paused: then every step counts.)
  if (!t || clock < t.since || clock === t.since || clock >= t.since + TAG_EVERY) {
    t = { text: pixelText(text), slot, since: clock };
    tags.set(part, t);
  }
  const { text: shown, slot: c } = t;
  const flag = part.type === 'flag';
  const box = { x: flag ? -2 : -6, y: flag ? -24 : -28, ...TAG };
  return face(part.id, `${shown} ${c}`, null, box, (p) => paintTag(p, 0, 0, shown, c));
}
