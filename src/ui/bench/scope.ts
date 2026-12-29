/**
 * The screen of an oscilloscope, at any size: on the instrument on the bench as well as in
 * the panels. One picture is a {@link Trace}: the lowest and highest voltage of both channels
 * for every column. How many volts a square stands for, and where 0 V is, only matters here.
 */
import type { Props, Trace } from '../../engine';
import { SCOPE } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { color, SIGNAL } from '../../styles/tokens';
import { num, type Ctx2D } from './painter';

const { across, down, before } = SCOPE;

export interface ScopeLook {
  /** Thickness of a line (px). */
  line: number;
  /** With a full grid and marks for 0 V and the trigger (there is no room for it on the bench). */
  detail: boolean;
  /** Show channel 2 as well: something is connected to it. */
  second: boolean;
}

/** The channels of an oscilloscope: their colours, and what a square and 0 V are set to. */
export const channels = (props: Props) =>
  ([1, 2] as const).map((n) => ({
    n,
    slot: n === 1 ? SIGNAL.ch1 : SIGNAL.ch2,
    volts: num(props[`volts${n}`], 2),
    zero: num(props[`zero${n}`], n === 1 ? -2 : -3),
  }));

/** How far down the screen a voltage is (0 = top, 1 = bottom; it can be off the screen). */
export const heightOf = (volts: number, ch: { volts: number; zero: number }): number =>
  0.5 - (volts / ch.volts + ch.zero) / down;

/** The time at the left edge of the screen, in the trace's own terms (s). */
const leftEdge = (trace: Trace, time: number): number => -(trace.kind === 'roll' ? across : before) * time;

/**
 * What a channel does within one column of the screen (`share` and `wide` as parts of its
 * width): lowest and highest voltage, or null where nothing was recorded.
 */
export function columnAt(
  trace: Trace,
  channel: 1 | 2,
  time: number,
  share: number,
  wide: number,
): [number, number] | null {
  const span = across * time;
  const t = leftEdge(trace, time) + share * span - trace.from;
  const last = trace.data.length / 4 - 1;
  const a = Math.floor(t / trace.dt + 1e-6);
  const b = Math.max(a, Math.ceil((t + wide * span) / trace.dt - 1e-6) - 1);
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = Math.max(0, a); k <= Math.min(last, b); k++) {
    const l = trace.data[k * 4 + (channel - 1) * 2]!;
    const h = trace.data[k * 4 + (channel - 1) * 2 + 1]!;
    if (l < lo) lo = l;
    if (h > hi) hi = h;
  }
  return lo <= hi ? [lo, hi] : null;
}

function grid(ctx: Ctx2D, w: number, h: number, detail: boolean): void {
  const x = (d: number) => Math.min(w - 1, Math.round((d / across) * w));
  const y = (d: number) => Math.min(h - 1, Math.round((d / down) * h));
  if (!detail) {
    ctx.fillStyle = color(SLOT.SLATE);
    for (let i = 1; i < across; i++) for (let j = 1; j < down; j++) ctx.fillRect(x(i), y(j), 1, 1);
    return;
  }
  ctx.fillStyle = color(SLOT.SLATE);
  for (let i = 1; i < across; i++) ctx.fillRect(x(i), 0, 1, h);
  for (let j = 1; j < down; j++) ctx.fillRect(0, y(j), w, 1);
  // The two lines through the middle have a mark every fifth of a square.
  ctx.fillStyle = color(SLOT.STEEL);
  for (let i = 0; i < across * 5; i++) ctx.fillRect(x(i / 5), y(down / 2) - 2, 1, 5);
  for (let j = 0; j < down * 5; j++) ctx.fillRect(x(across / 2) - 2, y(j / 5), 5, 1);
}

/** An arrow head, pointing left (-1), right (1) or down (0), with its tip at (x, y). */
function arrow(ctx: Ctx2D, x: number, y: number, to: -1 | 0 | 1, slot: number): void {
  ctx.fillStyle = color(slot);
  for (let k = 0; k < 6; k++) {
    if (to) ctx.fillRect(x - to * k - (to > 0 ? 1 : 0), y - k, 1, 2 * k + 1);
    else ctx.fillRect(x - k, y - k, 2 * k + 1, 1);
  }
}

/** Draw the whole screen into the top left `w` × `h` pixels of a canvas. */
export function paintScope(
  ctx: Ctx2D,
  w: number,
  h: number,
  trace: Trace | null | undefined,
  props: Props,
  look: ScopeLook,
): void {
  ctx.fillStyle = color(SLOT.VOID);
  ctx.fillRect(0, 0, w, h);
  grid(ctx, w, h, look.detail);
  const chans = channels(props).slice(0, look.second ? 2 : 1);
  const time = num(props.time, 0.1);
  if (trace) {
    // (Channel 1 on top of channel 2.)
    for (const ch of [...chans].reverse()) {
      ctx.fillStyle = color(ch.slot);
      for (let x = 0; x < w; x++) {
        const c = columnAt(trace, ch.n, time, x / w, 1 / w);
        if (!c) continue;
        const top = Math.round(heightOf(c[1], ch) * h - look.line / 2);
        const bottom = Math.round(heightOf(c[0], ch) * h + look.line / 2);
        const y0 = Math.max(0, top);
        const y1 = Math.min(h, Math.max(bottom, top + look.line));
        if (y1 > y0) ctx.fillRect(x, y0, 1, y1 - y0);
      }
    }
  }
  if (!look.detail) return;
  const inside = (y: number) => Math.min(h - 6, Math.max(6, Math.round(y * h)));
  for (const ch of chans) arrow(ctx, 6, inside(heightOf(0, ch)), 1, ch.slot);
  if (trace?.kind === 'roll') return;
  const source = channels(props)[props.source === '2' ? 1 : 0]!;
  arrow(ctx, w - 6, inside(heightOf(num(props.level, 1), source)), -1, source.slot);
  arrow(ctx, Math.round((before / across) * w), 6, 0, source.slot);
}
