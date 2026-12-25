/**
 * What instruments show, worked out from plain numbers: the shapes a function generator
 * makes, the display of a multimeter and the screen of an oscilloscope. The electrical side
 * of them is in ./devices/instruments.
 */
import { METER, SCOPE } from './parts/models';
import type { Props } from './types';

// ------------------------------------------------------------------ function generator

/** A wave at some point of its round (0 to 1): from −1 to 1. A square is high up to `duty`. */
export function waveAt(wave: string, phase: number, duty = 0.5): number {
  switch (wave) {
    case 'square':
      return phase <= duty ? 1 : -1;
    case 'triangle':
      return phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    case 'ramp':
      return 2 * phase - 1;
    default:
      return Math.sin(2 * Math.PI * phase);
  }
}

// ------------------------------------------------------------------ multimeter

/** What is on the display of a multimeter: "12.34" and "mA", or "OL" when it is too much. */
export interface Display {
  text: string;
  unit: string;
  /** Steady or alternating. */
  kind: '' | 'DC' | 'AC';
  beep: boolean;
}

/** As many digits as a display that counts to 6000 can show of a number, in one of its ranges. */
function digits(x: number, tops: readonly number[]): string {
  const top = tops.find((t) => Math.abs(x) < t) ?? tops.at(-1)!;
  if (Math.abs(x) >= top * 1.0001) return 'OL';
  const text = x.toFixed(3 - Math.round(Math.log10(top / 6)));
  return Number(text) === 0 ? text.replace('-', '') : text;
}

const VOLTS = [6, 60, 600];

/** The resistance between the leads, from the voltage the meter's own test current leaves there. */
export const ohmsBetween = (volts: number, inside: number): number =>
  volts >= METER.test * 0.9999 ? Infinity : (inside * volts) / (METER.test - volts);

/** What a multimeter shows, from the readings of its device. */
export function meterDisplay(dial: string, r: Record<string, number> | null | undefined): Display {
  const show = (text: string, unit: string, kind: Display['kind'] = ''): Display => ({
    text,
    unit,
    kind,
    beep: !!r?.beep,
  });
  const x = r?.reading ?? NaN;
  const over = !Number.isFinite(x);
  const dc = dial === 'vac' ? 'AC' : 'DC';
  switch (dial) {
    case 'vdc':
    case 'vac':
      if (over) return show('OL', 'V', dc);
      return Math.abs(x) < 0.6 ? show(digits(x * 1000, [600]), 'mV', dc) : show(digits(x, VOLTS), 'V', dc);
    case 'ma':
      return show(over ? 'OL' : digits(x * 1000, VOLTS), 'mA', dc);
    case 'a':
      return show(over || Math.abs(x) > 20 ? 'OL' : digits(x, [6, 60]), 'A', dc);
    case 'ohm': {
      if (over || Math.abs(x) >= 40e6) return show('OL', 'MΩ');
      if (Math.abs(x) < 600) return show(digits(x, [600]), 'Ω');
      if (Math.abs(x) < 600e3) return show(digits(x / 1e3, VOLTS), 'kΩ');
      return show(digits(x / 1e6, [6, 60]), 'MΩ');
    }
    case 'beep':
      return show(over || Math.abs(x) >= 600 ? 'OL' : digits(x, [600]), 'Ω');
    case 'diode':
      return show(over || x > METER.diode ? 'OL' : digits(x, [6, 60, 600]), 'V');
    default:
      return show('', '');
  }
}

// ------------------------------------------------------------------ oscilloscope

/** One picture on the screen of an oscilloscope. */
export interface Trace {
  /** Time one column stands for (s). */
  dt: number;
  /** Where the first column starts, counted from the trigger; while rolling, from now (s). */
  from: number;
  /** What it was drawn for: a trigger, none in time, or simply because time passes. */
  kind: 'trigger' | 'auto' | 'roll';
  /** Goes up with every new picture. */
  seq: number;
  /** Lowest and highest value of channel 1, then of channel 2, for every column (NaN: nothing yet). */
  data: Float32Array;
}

/** Columns across the screen. */
export const COLUMNS = SCOPE.across * SCOPE.columns;

/** What there is to know about a changing voltage. */
export interface Signal {
  lo: number;
  hi: number;
  /** The average, and the steady voltage that would make as much heat (true RMS). */
  mean: number;
  rms: number;
  /** How often it comes round (0: it doesn't, as far as can be told). */
  hz: number;
}

/** The signal at a channel (1 or 2), from the readings of an oscilloscope. */
export function signalOf(r: Record<string, number> | null | undefined, channel: 1 | 2): Signal | null {
  const get = (key: string): number => r?.[`${key}${channel}`] ?? NaN;
  const s = { lo: get('lo'), hi: get('hi'), mean: get('mean'), rms: get('rms'), hz: get('hz') };
  return Number.isFinite(s.lo + s.hi) ? s : null;
}

/** The smallest setting that is enough (or the biggest there is). */
const enough = (steps: readonly number[], x: number): number =>
  steps.find((s) => s >= x * (1 - 1e-9)) ?? steps.at(-1)!;

/**
 * The settings that show what comes in: two or three times round, as tall as fits, with 0 V in
 * view, starting each time it passes its middle. (The Auto button on a real one.)
 */
export function autoset(one: Signal | null, two: Signal | null): Props {
  const out: Props = {};
  const both = !!one && !!two;
  [one, two].forEach((s, i) => {
    if (!s) return;
    const lo = Math.min(0, s.lo);
    const hi = Math.max(0, s.hi);
    const volts = enough(SCOPE.volts, (hi - lo) / (both ? 3 : 6));
    const middle = both ? (i ? -2 : 2) : 0;
    out[`volts${i + 1}`] = volts;
    out[`zero${i + 1}`] = Math.max(-4, Math.min(4, Math.round(middle - (hi + lo) / 2 / volts)));
  });
  const span = (s: Signal | null) => (s?.hz ? s.hi - s.lo : 0);
  const second = !one || span(two) > span(one) * 1.5;
  const lead = second ? two : one;
  if (!lead) return out;
  out.source = second ? '2' : '1';
  // (As exact as matters for a signal of this size.)
  const step = 10 ** Math.floor(Math.log10(Math.max(1e-3, lead.hi - lead.lo))) / 20;
  out.level = Number((Math.round((lead.hi + lead.lo) / 2 / step) * step).toPrecision(3)) + 0;
  out.mode = 'auto';
  if (lead.hz) out.time = enough(SCOPE.times, 2.5 / lead.hz / SCOPE.across);
  return out;
}
