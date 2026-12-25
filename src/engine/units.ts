/**
 * Units: engineering notation (4.7 kΩ, 100 µF), parsing what people type ("4k7", "100n",
 * "2.2uF", "1meg"), the standard E12/E24 value series and the resistor colour code.
 * Pure functions, shared by the engine, the inspector and the tests.
 */

const PREFIXES: [number, string][] = [
  [-15, 'f'],
  [-12, 'p'],
  [-9, 'n'],
  [-6, 'µ'],
  [-3, 'm'],
  [0, ''],
  [3, 'k'],
  [6, 'M'],
  [9, 'G'],
];

/** Below this a value is shown as zero (a femto-anything is noise here). */
const TINY = 1e-15;

/**
 * A number with an SI prefix and a unit: `formatSI(4700, 'Ω')` is `4.7 kΩ`,
 * `formatSI(0.0214, 'A')` is `21.4 mA`. `digits` is the number of significant figures.
 */
export function formatSI(value: number, unit = '', digits = 3): string {
  if (Number.isNaN(value)) return '—';
  if (!Number.isFinite(value)) return `${value < 0 ? '−' : ''}∞ ${unit}`.trim();
  const abs = Math.abs(value);
  if (abs < TINY) return `0 ${unit}`.trim();
  let exp = Math.floor(Math.log10(abs) / 3) * 3;
  exp = Math.min(9, Math.max(-15, exp));
  let mant = abs / 10 ** exp;
  let text = sig(mant, digits);
  // Rounding can carry over: 999.96 → "1000" should be shown as 1 of the next prefix.
  if (Number(text) >= 1000 && exp < 9) {
    exp += 3;
    mant = abs / 10 ** exp;
    text = sig(mant, digits);
  }
  const prefix = PREFIXES.find(([e]) => e === exp)![1];
  return `${value < 0 ? '−' : ''}${text} ${prefix}${unit}`.trim();
}

/** `n` significant figures without trailing zeros: 4.70 → "4.7", 330 → "330". */
function sig(x: number, n: number): string {
  if (x === 0) return '0';
  const decimals = Math.max(0, n - 1 - Math.floor(Math.log10(x)));
  const s = x.toFixed(Math.min(20, decimals));
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** A name in the middle of a sentence: "Red lead" → "red lead", but "NC contact" stays as it is. */
export const midSentence = (name: string): string => name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/** What a leg is called, without the explanation behind it: "Cathode (−, short leg)" → "cathode". */
export const legName = (label: string): string => midSentence(label.split(' (')[0]!);

const MULT: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  μ: 1e-6,
  m: 1e-3,
  r: 1,
  R: 1,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  meg: 1e6,
  G: 1e9,
};

/** A unit on its own, as people type it (case doesn't matter). */
const UNIT_RE = /^(ohms?|Ω|hz|f|h|v|a|w|s)$/i;

/**
 * Read a value the way electronics people write it: `4.7k`, `4k7`, `4K7Ω`, `330R`, `100n`,
 * `2.2uF`, `1meg`, `10mA`, `1e-6`, `0.25`. Returns null when it isn't a value. A lone `m`
 * is milli and a lone lower-case `f` is femto, as in SPICE; `F` on its own is farads.
 */
export function parseSI(text: string): number | null {
  const s = text.trim().replace(/\s+/g, '');
  if (!s) return null;
  // "4k7", "2u2", "4R7": the multiplier stands in for the decimal point.
  const mid = /^(\d+)(meg|[fpnuµμmrRkKMG])(\d+)(.*)$/.exec(s);
  if (mid) {
    const [, whole, m, frac, rest] = mid;
    if (rest && !UNIT_RE.test(rest)) return null;
    return Number(`${whole}.${frac}`) * MULT[m!]!;
  }
  // A plain number with an optional prefix and unit.
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(.*)$/i.exec(s);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  const suffix = m[2]!;
  if (!suffix) return num;
  let mult = 1;
  let rest = suffix;
  if (/^meg/i.test(suffix)) {
    mult = 1e6;
    rest = suffix.slice(3);
  } else if (suffix[0]! in MULT) {
    mult = MULT[suffix[0]!]!;
    rest = suffix.slice(1);
  }
  if (rest && !UNIT_RE.test(rest)) return null;
  return num * mult;
}

// ------------------------------------------------------------------ E series

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2] as const;
export const E24 = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8,
  7.5, 8.2, 9.1,
] as const;

/** The nearest standard value (E12 by default), compared on a log scale. */
export function nearestE(value: number, series: readonly number[] = E12): number {
  if (!(value > 0) || !Number.isFinite(value)) return series[0]!;
  const decade = Math.floor(Math.log10(value));
  let best = value;
  let bestErr = Infinity;
  for (const d of [decade - 1, decade, decade + 1]) {
    for (const base of series) {
      const v = round12(base * 10 ** d);
      const err = Math.abs(Math.log(v / value));
      if (err < bestErr) {
        bestErr = err;
        best = v;
      }
    }
  }
  return best;
}

/** Every value of a series between `min` and `max` (inclusive), smallest first. */
export function eValues(min: number, max: number, series: readonly number[] = E12): number[] {
  const out: number[] = [];
  for (let d = Math.floor(Math.log10(min)) - 1; d <= Math.ceil(Math.log10(max)); d++) {
    for (const base of series) {
      const v = round12(base * 10 ** d);
      if (v >= min * (1 - 1e-9) && v <= max * (1 + 1e-9)) out.push(v);
    }
  }
  return out;
}

/** Strip floating-point fuzz: 4.7 * 1000 = 4700.000000000001 → 4700. */
function round12(x: number): number {
  return Number(x.toPrecision(12));
}

// ------------------------------------------------------------------ colour code

export const COLOR_NAMES = [
  'black',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'violet',
  'grey',
  'white',
] as const;

export type Band =
  | { kind: 'digit'; digit: number }
  /** Power of ten: 0–9 are the digit colours, −1 gold, −2 silver. */
  | { kind: 'mult'; exp: number }
  | { kind: 'tol'; pct: number };

/** Tolerance band colours. */
const TOL_COLOR: Record<number, string> = {
  0.5: 'green',
  1: 'brown',
  2: 'red',
  5: 'gold',
  10: 'silver',
};

/**
 * The colour bands of a resistor: 4 bands (two digits, multiplier, tolerance) for 5 % and
 * 10 % parts, 5 bands (three digits) for precision parts of 2 % or better.
 */
export function resistorBands(ohms: number, tolerancePct = 5): Band[] {
  const digits = tolerancePct <= 2 ? 3 : 2;
  const v = Math.max(0.01, ohms);
  let exp = Math.floor(Math.log10(v)) - (digits - 1);
  let sigDigits = Math.round(v / 10 ** exp);
  if (sigDigits >= 10 ** digits) {
    sigDigits = Math.round(sigDigits / 10);
    exp += 1;
  }
  exp = Math.max(-2, Math.min(9, exp));
  const out: Band[] = String(sigDigits)
    .padStart(digits, '0')
    .split('')
    .map((d) => ({ kind: 'digit', digit: Number(d) }));
  out.push({ kind: 'mult', exp });
  out.push({ kind: 'tol', pct: tolerancePct });
  return out;
}

/** The colour name of a band: "yellow", "gold"… */
export function bandName(band: Band): string {
  if (band.kind === 'digit') return COLOR_NAMES[band.digit]!;
  if (band.kind === 'mult')
    return band.exp === -1 ? 'gold' : band.exp === -2 ? 'silver' : COLOR_NAMES[band.exp]!;
  return TOL_COLOR[band.pct] ?? 'gold';
}

/** The value a set of bands stands for (the inverse of {@link resistorBands}). */
export function bandsValue(bands: Band[]): number {
  let digits = 0;
  let exp = 0;
  for (const b of bands) {
    if (b.kind === 'digit') digits = digits * 10 + b.digit;
    else if (b.kind === 'mult') exp = b.exp;
  }
  return round12(digits * 10 ** exp);
}
