/**
 * The part catalog: every part in the drawer, its legs (where they sit on the 0.1" grid),
 * its properties (what the inspector lets you change) and a one-line description.
 * The physics lives in `../devices`; the numbers behind each model in `./models`.
 *
 * Leg offsets are in grid cells relative to the part's anchor, before rotation. The anchor
 * is always leg 0, so a part snaps by its first leg.
 */
import type { PropValue, Props } from '../types';
import { formatSI } from '../units';
import {
  BATTERIES,
  BJTS,
  BULBS,
  DIALS,
  DIODES,
  FULL_SUN,
  FUSES,
  GENERATOR,
  LEDS,
  MOSFETS,
  REGULATORS,
  RELAYS,
  SCOPE,
  SUPPLY,
  ZENER_VOLTAGES,
} from './models';

export type Category =
  'board' | 'power' | 'instrument' | 'passive' | 'switch' | 'semi' | 'chip' | 'output' | 'sensor';

export const CATEGORIES: { id: Category; name: string }[] = [
  { id: 'board', name: 'Boards' },
  { id: 'power', name: 'Power' },
  { id: 'instrument', name: 'Instruments' },
  { id: 'passive', name: 'Resistors and friends' },
  { id: 'switch', name: 'Switches' },
  { id: 'semi', name: 'Diodes and transistors' },
  { id: 'chip', name: 'Chips' },
  { id: 'output', name: 'Lights, sound, motion' },
  { id: 'sensor', name: 'Sensors' },
];

export interface LegDef {
  /** Short id used in code and saved circuits: `a`, `+`, `E`. */
  name: string;
  /** What people call it: "Anode (+, long leg)". */
  label: string;
  dx: number;
  dy: number;
  /** May be left unconnected without a warning (a relay's unused contact). */
  optional?: boolean;
  /** …but only while this other leg is unconnected too (an op-amp's inputs, when its output is used). */
  goesWith?: string;
}

export type PropKind = 'number' | 'choice' | 'bool';

export interface Choice {
  value: string | number;
  label: string;
}

export interface PropSpec {
  key: string;
  label: string;
  kind: PropKind;
  default: PropValue;
  unit?: string;
  min?: number;
  max?: number;
  /** Typed values snap to this standard series in the inspector's arrows. */
  series?: 'E12' | 'E24';
  choices?: Choice[];
  /** Changes take effect immediately while the circuit runs (a knob, a switch). */
  live?: boolean;
  /** Not shown in the inspector (damage, test-only knobs). */
  hidden?: boolean;
  /** Only changes how a reading is shown: nothing electrical, so the past still holds. */
  view?: boolean;
  hint?: string;
}

/** A rectangle in grid cells relative to the anchor, before rotation. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What joining its legs does to most parts. */
export const BYPASSED = {
  title: 'is bypassed',
  so: 'current takes the metal instead and the part does nothing',
};

/** Two legs that shouldn't be joined: "SW1 makes no difference", "… so it stays off". */
export interface Joined {
  legs: [string, string];
  title: string;
  so: string;
}

export interface PartDef {
  type: string;
  name: string;
  category: Category;
  /** One line for the drawer. */
  blurb: string;
  /** Labels are this prefix and a number: R1, LED2. */
  prefix: string;
  legs: (props: Props) => LegDef[];
  /** Groups of legs joined inside the part (indices into legs). */
  bridges?: number[][];
  /**
   * Groups of legs with an electrical path between them inside the part. Leave it out when
   * every leg is connected to every other (through resistance, a junction or a capacitor).
   * A relay's coil and its contacts are separate circuits.
   */
  isolated?: number[][];
  /**
   * Legs that leave the part nothing to do when they are joined outside it, and what that
   * comes to. (That all of its legs shouldn't be joined goes without saying.)
   */
  keepApart?: Joined[];
  /** For sources: the leg that is 0 V when nothing else says where 0 V is. */
  refLeg?: string;
  props: PropSpec[];
  /** The part's outline, for drawing and picking. */
  body: (props: Props) => Rect;
  /** Orientation matters (diodes, electrolytics, batteries). */
  polarized?: boolean;
  /** Hidden from the drawer. */
  hidden?: boolean;
}

// ------------------------------------------------------------------ helpers

/**
 * A transistor's current must go through it, and it only switches on with a voltage on its base
 * (or gate). Its base on its collector is fine: that makes a diode.
 */
const transistorLegs = (from: string, to: string, control: string): Joined[] => [
  { legs: [from, to], ...BYPASSED },
  {
    legs: [control, to],
    title: "can't switch on",
    so: 'there is never any voltage between them and it stays off',
  },
];

const fixed =
  <T>(v: T) =>
  (): T =>
    v;

const num = (props: Props, key: string, d: number): number => {
  const v = props[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};

/** Two legs on a line, `span` cells apart: resistors, diodes and other axial parts. */
const axial =
  (a: [string, string], b: [string, string], dflt: number) =>
  (props: Props): LegDef[] => {
    const span = Math.round(num(props, 'span', dflt));
    return [
      { name: a[0], label: a[1], dx: 0, dy: 0 },
      { name: b[0], label: b[1], dx: span, dy: 0 },
    ];
  };

const axialBody =
  (dflt: number) =>
  (props: Props): Rect => {
    const span = Math.round(num(props, 'span', dflt));
    return { x: -0.4, y: -0.6, w: span + 0.8, h: 1.2 };
  };

const spanProp = (dflt: number, max = 10): PropSpec => ({
  key: 'span',
  label: 'Leg spacing',
  kind: 'number',
  default: dflt,
  min: 1,
  max,
  unit: 'holes',
  hint: 'Bend the legs to fit: how many holes apart they sit.',
});

const choices = <T extends string | number>(entries: [T, string][]): Choice[] =>
  entries.map(([value, label]) => ({ value, label }));

const modelChoices = (models: Record<string, { name: string }>, keys?: string[]): Choice[] =>
  (keys ?? Object.keys(models)).map((k) => ({ value: k, label: models[k]!.name }));

/** How the part is broken, if it is (see damage.ts). */
const deadProp: PropSpec = {
  key: 'dead',
  label: 'Damage',
  kind: 'choice',
  default: '',
  hidden: true,
  choices: choices([
    ['', 'None'],
    ['burnt', 'Burnt through'],
    ['short', 'Shorted inside'],
    ['popped', 'Burst'],
    ['gate', 'Punctured gate'],
  ]),
};

/** The legs of a DIP chip: pin 1 bottom left (by the notch), and round against the clock. */
const dip = (pins: [name: string, label: string, more?: Partial<LegDef>][], rows = 3): LegDef[] => {
  const n = pins.length / 2;
  return pins.map(([name, label, more], i) => ({
    name,
    label: `${label} (pin ${i + 1})`,
    dx: i < n ? i : 2 * n - 1 - i,
    dy: i < n ? 0 : -rows,
    ...more,
  }));
};

const dipBody = (pins: number, rows = 3): Rect => ({ x: -0.5, y: -rows - 0.5, w: pins / 2, h: rows + 1 });

/** A chip with its supply legs joined. */
const noSupply = (plus: string, minus: string): Joined => ({
  legs: [plus, minus],
  title: 'gets no power',
  so: 'there is never any voltage between them',
});

/** Which lights of a part with several are burnt (see damage.ts). */
const lostProp: PropSpec = {
  key: 'lost',
  label: 'Burnt lights',
  kind: 'number',
  default: 0,
  min: 0,
  max: 255,
  hidden: true,
};

const luxProp = (dflt: number): PropSpec => ({
  key: 'lux',
  label: 'Light',
  kind: 'number',
  default: dflt,
  min: 0,
  max: 100000,
  unit: 'lx',
  live: true,
  hint: 'Dark room 1 lx, living room 100 lx, office 500 lx, full sun 100 000 lx.',
});

// ------------------------------------------------------------------ the catalog

const PARTS: PartDef[] = [
  // ---------------------------------------------------------------- boards
  {
    type: 'breadboard',
    name: 'Breadboard',
    category: 'board',
    blurb: 'Push legs into the holes: each short column of five is one metal strip.',
    prefix: 'BB',
    legs: fixed([]),
    props: [
      {
        key: 'size',
        label: 'Size',
        kind: 'choice',
        default: 'half',
        choices: choices([
          ['half', 'Half (30 columns)'],
          ['full', 'Full (63 columns)'],
          ['mini', 'Mini (17 columns, no rails)'],
        ]),
      },
      {
        key: 'split',
        label: 'Split power rails',
        kind: 'bool',
        default: false,
        hint: 'Some full-size boards break their rails in the middle. Bridge them with a wire.',
      },
    ],
    // Filled in by geometry.ts, which knows the hole layouts.
    body: fixed({ x: -0.5, y: -0.5, w: 32, h: 18 }),
  },

  // ---------------------------------------------------------------- power
  {
    type: 'battery',
    name: 'Battery',
    category: 'power',
    blurb: 'Chemistry that pushes current out of + and back into −, until it runs down.',
    prefix: 'B',
    polarized: true,
    refLeg: '-',
    legs: fixed([
      { name: '+', label: 'Positive (+)', dx: 0, dy: 0 },
      { name: '-', label: 'Negative (−)', dx: 0, dy: 3 },
    ]),
    props: [
      {
        key: 'kind',
        label: 'Type',
        kind: 'choice',
        default: '9v',
        choices: modelChoices(BATTERIES),
      },
      {
        key: 'charge',
        label: 'Charge',
        kind: 'number',
        default: 1,
        min: 0,
        max: 1,
        unit: '%',
        hint: 'A tired battery has a lower voltage and more internal resistance.',
      },
      { key: 'rint', label: 'Internal resistance', kind: 'number', default: -1, hidden: true },
    ],
    body: (props) => {
      const kind = String(props.kind ?? '9v');
      const w = kind === 'coin' ? 5 : kind === '9v' ? 8 : kind === 'aa' ? 10 : 11;
      return { x: -w - 0.6, y: -1, w: w + 1.2, h: 5 };
    },
  },
  {
    type: 'supply',
    name: 'Bench power supply',
    category: 'power',
    blurb: 'Any voltage you like, and a current limit that saves parts from your mistakes.',
    prefix: 'PS',
    polarized: true,
    refLeg: '-',
    legs: fixed([
      { name: '+', label: 'Positive (+)', dx: 0, dy: 0 },
      { name: '-', label: 'Negative (−)', dx: 0, dy: 3 },
    ]),
    props: [
      {
        key: 'volts',
        label: 'Voltage',
        kind: 'number',
        default: 5,
        min: 0,
        max: SUPPLY.volts,
        unit: 'V',
        live: true,
      },
      {
        key: 'limit',
        label: 'Current limit',
        kind: 'number',
        default: 0.5,
        min: 0.001,
        max: SUPPLY.amps,
        unit: 'A',
        live: true,
        hint: 'It never gives more than this: the voltage drops instead. Try 20 mA when testing an LED.',
      },
    ],
    body: fixed({ x: -10.6, y: -2, w: 11.2, h: 7 }),
  },
  {
    type: 'solar',
    name: 'Solar panel',
    category: 'power',
    blurb: 'Turns light into current: up to 6 V and 170 mA in full sun, hardly anything indoors.',
    prefix: 'PV',
    polarized: true,
    refLeg: '-',
    legs: fixed([
      { name: '+', label: 'Positive (+)', dx: 0, dy: 0 },
      { name: '-', label: 'Negative (−)', dx: 0, dy: 3 },
    ]),
    props: [luxProp(FULL_SUN), deadProp],
    body: fixed({ x: -10.6, y: -3, w: 11.2, h: 9 }),
  },
  {
    type: 'ground',
    name: 'Ground (0 V)',
    category: 'power',
    blurb: 'Marks the point every voltage is measured from.',
    prefix: 'GND',
    legs: fixed([{ name: 'g', label: 'Ground', dx: 0, dy: 0 }]),
    props: [],
    body: fixed({ x: -1, y: -0.2, w: 2, h: 1.8 }),
  },

  // ---------------------------------------------------------------- instruments
  {
    type: 'meter',
    name: 'Multimeter',
    category: 'instrument',
    blurb: 'Measures volts, ohms and amps. Turn its dial to the right one first: it minds.',
    prefix: 'DMM',
    legs: fixed([
      { name: 'v', label: 'Red lead (VΩmA)', dx: 0, dy: 0, optional: true },
      { name: 'com', label: 'Black lead (COM)', dx: -2, dy: 0 },
      { name: 'a', label: '10 A jack', dx: -4, dy: 0, optional: true },
    ]),
    props: [
      {
        key: 'dial',
        label: 'Dial',
        kind: 'choice',
        default: 'vdc',
        choices: DIALS.map((d) => ({ value: d.key, label: d.name })),
        live: true,
        hint: 'Volts and ohms: put the leads on both sides of a part. Amps: put the meter in the way, so the current goes through it.',
      },
      { key: 'blown', label: 'Fuse blown', kind: 'bool', default: false, hidden: true },
    ],
    body: fixed({ x: -5.2, y: -11.6, w: 6.4, h: 12.2 }),
  },
  {
    type: 'scope',
    name: 'Oscilloscope',
    category: 'instrument',
    blurb: 'Draws voltages as they change in time: what is too quick to see, held still on a screen.',
    prefix: 'OSC',
    legs: fixed([
      { name: '1', label: 'Channel 1', dx: 0, dy: 0 },
      { name: '2', label: 'Channel 2', dx: 2, dy: 0, optional: true },
      { name: 'gnd', label: 'Ground clip (0 V)', dx: 4, dy: 0 },
    ]),
    props: [
      {
        key: 'time',
        label: 'Time per square',
        kind: 'choice',
        default: 0.1,
        choices: SCOPE.times.map((t) => ({ value: t, label: formatSI(t, 's') })),
        live: true,
      },
      ...[1, 2].flatMap((n): PropSpec[] => [
        {
          key: `volts${n}`,
          label: `Channel ${n}: volts per square`,
          kind: 'choice',
          default: 2,
          choices: SCOPE.volts.map((v) => ({ value: v, label: formatSI(v, 'V') })),
          live: true,
          view: true,
        },
        {
          key: `zero${n}`,
          label: `Channel ${n}: where 0 V is`,
          kind: 'number',
          default: n === 1 ? -2 : -3,
          min: -4,
          max: 4,
          live: true,
          view: true,
          hint: 'Squares above the middle of the screen.',
        },
      ]),
      {
        key: 'source',
        label: 'Trigger on',
        kind: 'choice',
        default: '1',
        choices: choices([
          ['1', 'Channel 1'],
          ['2', 'Channel 2'],
        ]),
        live: true,
      },
      {
        key: 'level',
        label: 'Trigger level',
        kind: 'number',
        default: 1,
        min: -50,
        max: 50,
        unit: 'V',
        live: true,
        hint: 'A new picture starts each time the voltage passes this, so a repeating signal stands still.',
      },
      {
        key: 'slope',
        label: 'Trigger going',
        kind: 'choice',
        default: 'up',
        choices: choices([
          ['up', 'Up ↑'],
          ['down', 'Down ↓'],
        ]),
        live: true,
      },
      {
        key: 'mode',
        label: 'Without a trigger',
        kind: 'choice',
        default: 'auto',
        choices: choices([
          ['auto', 'Draw anyway (auto)'],
          ['normal', 'Wait for one (normal)'],
        ]),
        live: true,
      },
    ],
    body: fixed({ x: -4.4, y: -11.4, w: 12.8, h: 12 }),
  },
  {
    type: 'generator',
    name: 'Function generator',
    category: 'instrument',
    blurb: 'Makes a voltage that keeps going up and down: a wave, a square, a triangle or a ramp.',
    prefix: 'FG',
    refLeg: '-',
    legs: fixed([
      { name: '+', label: 'Output', dx: 0, dy: 0 },
      { name: '-', label: 'Ground (0 V)', dx: 0, dy: 3 },
    ]),
    props: [
      {
        key: 'wave',
        label: 'Shape',
        kind: 'choice',
        default: 'sine',
        choices: choices([
          ['sine', 'Sine wave'],
          ['square', 'Square wave'],
          ['triangle', 'Triangle'],
          ['ramp', 'Ramp (sawtooth)'],
        ]),
        live: true,
      },
      {
        key: 'hz',
        label: 'Frequency',
        kind: 'number',
        default: 1,
        min: GENERATOR.hzMin,
        max: GENERATOR.hzMax,
        unit: 'Hz',
        live: true,
        hint: 'How many times a second it comes round.',
      },
      {
        key: 'vpp',
        label: 'Bottom to top',
        kind: 'number',
        default: 6,
        min: 0,
        max: GENERATOR.vpp,
        unit: 'V',
        live: true,
        hint: 'Its peak-to-peak voltage, with nothing connected.',
      },
      {
        key: 'offset',
        label: 'Middle (offset)',
        kind: 'number',
        default: 0,
        min: -GENERATOR.peak,
        max: GENERATOR.peak,
        unit: 'V',
        live: true,
        hint: 'Moves the whole wave up or down. It never goes past 10 V either way.',
      },
      {
        key: 'duty',
        label: 'Time spent high',
        kind: 'number',
        default: 0.5,
        min: 0.01,
        max: 0.99,
        unit: '%',
        live: true,
        hint: 'For the square wave only (its duty cycle).',
      },
    ],
    body: fixed({ x: -10.6, y: -2, w: 11.2, h: 7 }),
  },
  {
    type: 'flag',
    name: 'Voltage flag',
    category: 'instrument',
    blurb: 'Stick it on any point to see the voltage there. It takes no current at all.',
    prefix: 'TP',
    legs: fixed([{ name: 'p', label: 'Tip', dx: 0, dy: 0 }]),
    props: [],
    body: fixed({ x: -0.4, y: -3, w: 5, h: 3.4 }),
  },
  {
    type: 'clamp',
    name: 'Current clamp',
    category: 'instrument',
    blurb: 'Put its jaws over a wire to see the current in it, without cutting anything.',
    prefix: 'CT',
    legs: fixed([]),
    props: [],
    body: fixed({ x: -0.8, y: -3.6, w: 5.4, h: 4.4 }),
  },

  // ---------------------------------------------------------------- passive
  {
    type: 'resistor',
    name: 'Resistor',
    category: 'passive',
    blurb: 'Resists current. The colour bands tell you how much.',
    prefix: 'R',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 4),
    props: [
      {
        key: 'ohms',
        label: 'Resistance',
        kind: 'number',
        default: 220,
        unit: 'Ω',
        min: 1,
        max: 10e6,
        series: 'E24',
      },
      {
        key: 'watts',
        label: 'Power rating',
        kind: 'choice',
        default: 0.25,
        choices: choices([
          [0.125, '⅛ W'],
          [0.25, '¼ W'],
          [0.5, '½ W'],
          [1, '1 W'],
          [2, '2 W'],
        ]),
      },
      {
        key: 'tol',
        label: 'Tolerance',
        kind: 'choice',
        default: 5,
        choices: choices([
          [5, '5 % (4 bands)'],
          [1, '1 % (5 bands)'],
        ]),
      },
      spanProp(4),
      deadProp,
    ],
    body: axialBody(4),
  },
  {
    type: 'pot',
    name: 'Potentiometer',
    category: 'passive',
    blurb: 'A resistor with a sliding middle leg: turn the knob to divide a voltage.',
    prefix: 'RV',
    legs: fixed([
      { name: 'a', label: 'End A', dx: 0, dy: 0, optional: true },
      { name: 'w', label: 'Wiper (middle)', dx: 1, dy: 0 },
      { name: 'b', label: 'End B', dx: 2, dy: 0, optional: true },
    ]),
    props: [
      {
        key: 'ohms',
        label: 'Resistance',
        kind: 'choice',
        default: 10000,
        choices: choices([
          [1000, '1 kΩ'],
          [10000, '10 kΩ'],
          [100000, '100 kΩ'],
          [1000000, '1 MΩ'],
        ]),
      },
      {
        key: 'turn',
        label: 'Knob',
        kind: 'number',
        default: 0.5,
        min: 0,
        max: 1,
        unit: '%',
        live: true,
        hint: 'Turning towards B moves the wiper towards end B.',
      },
      {
        key: 'taper',
        label: 'Taper',
        kind: 'choice',
        default: 'linear',
        choices: choices([
          ['linear', 'Linear (B)'],
          ['log', 'Logarithmic (A, for volume)'],
        ]),
      },
      deadProp,
    ],
    body: fixed({ x: -0.8, y: -3.4, w: 3.6, h: 4 }),
  },
  {
    type: 'capacitor',
    name: 'Capacitor',
    category: 'passive',
    blurb: 'Stores charge between two plates. Blocks steady current, passes changes.',
    prefix: 'C',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 2),
    props: [
      {
        key: 'farads',
        label: 'Capacitance',
        kind: 'number',
        default: 100e-9,
        unit: 'F',
        min: 1e-12,
        max: 10e-6,
        series: 'E12',
      },
      { key: 'volts', label: 'Voltage rating', kind: 'number', default: 50, unit: 'V', min: 1, max: 1000 },
      spanProp(2, 4),
      deadProp,
    ],
    body: (props) => {
      const span = Math.round(num(props, 'span', 2));
      return { x: -0.6, y: -2.2, w: span + 1.2, h: 2.8 };
    },
  },
  {
    type: 'electrolytic',
    name: 'Electrolytic capacitor',
    category: 'passive',
    blurb: 'A big capacitor in a can. It has a + and a − leg, and it minds which is which.',
    prefix: 'C',
    polarized: true,
    legs: fixed([
      { name: '+', label: 'Positive (+, long leg)', dx: 0, dy: 0 },
      { name: '-', label: 'Negative (−, striped side)', dx: 1, dy: 0 },
    ]),
    props: [
      {
        key: 'farads',
        label: 'Capacitance',
        kind: 'number',
        default: 100e-6,
        unit: 'F',
        min: 100e-9,
        max: 10e-3,
        series: 'E12',
      },
      {
        key: 'volts',
        label: 'Voltage rating',
        kind: 'choice',
        default: 16,
        choices: choices([
          [6.3, '6.3 V'],
          [10, '10 V'],
          [16, '16 V'],
          [25, '25 V'],
          [50, '50 V'],
        ]),
      },
      deadProp,
    ],
    body: fixed({ x: -0.7, y: -3.4, w: 2.4, h: 4 }),
  },
  {
    type: 'inductor',
    name: 'Inductor',
    category: 'passive',
    blurb: 'A coil of wire. It fights any change in the current through it.',
    prefix: 'L',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 4),
    props: [
      {
        key: 'henries',
        label: 'Inductance',
        kind: 'number',
        default: 1e-3,
        unit: 'H',
        min: 1e-6,
        max: 10,
        series: 'E12',
      },
      spanProp(4),
      deadProp,
    ],
    body: axialBody(4),
  },

  // ---------------------------------------------------------------- switches
  {
    type: 'switch',
    name: 'Toggle switch',
    category: 'switch',
    blurb: 'On or off. Flip it and it stays.',
    prefix: 'SW',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 2),
    props: [{ key: 'on', label: 'On', kind: 'bool', default: false, live: true }, spanProp(2, 4)],
    body: (props) => {
      const span = Math.round(num(props, 'span', 2));
      return { x: -0.6, y: -2.4, w: span + 1.2, h: 3 };
    },
  },
  {
    type: 'slide',
    name: 'Slide switch',
    category: 'switch',
    blurb: 'The middle leg connects to whichever side the slider is on.',
    prefix: 'SW',
    legs: fixed([
      { name: 'a', label: 'Left', dx: 0, dy: 0, optional: true },
      { name: 'c', label: 'Common (middle)', dx: 1, dy: 0 },
      { name: 'b', label: 'Right', dx: 2, dy: 0, optional: true },
    ]),
    keepApart: [
      { legs: ['a', 'b'], title: 'makes no difference', so: 'it does the same whichever side it is on' },
    ],
    props: [
      {
        key: 'right',
        label: 'Slider to the right',
        kind: 'bool',
        default: false,
        live: true,
      },
    ],
    body: fixed({ x: -0.8, y: -1.8, w: 3.6, h: 2.4 }),
  },
  {
    type: 'button',
    name: 'Push button',
    category: 'switch',
    blurb: 'Connects only while you hold it. Its four legs are joined in pairs inside.',
    prefix: 'SW',
    legs: fixed([
      { name: 'a1', label: 'Pair A, top', dx: 0, dy: 0 },
      { name: 'b1', label: 'Pair B, top', dx: 2, dy: 0 },
      { name: 'a2', label: 'Pair A, bottom', dx: 0, dy: 3, optional: true },
      { name: 'b2', label: 'Pair B, bottom', dx: 2, dy: 3, optional: true },
    ]),
    bridges: [
      [0, 2],
      [1, 3],
    ],
    props: [],
    body: fixed({ x: -0.4, y: -0.4, w: 2.8, h: 3.8 }),
  },
  {
    type: 'tilt',
    name: 'Tilt switch',
    category: 'switch',
    blurb: 'A little ball rests on two contacts. Tilt it, and the ball rolls off.',
    prefix: 'SW',
    legs: fixed([
      { name: 'a', label: 'Leg 1', dx: 0, dy: 0 },
      { name: 'b', label: 'Leg 2', dx: 1, dy: 0 },
    ]),
    props: [{ key: 'tilted', label: 'Tilted', kind: 'bool', default: false, live: true }],
    body: fixed({ x: -1.4, y: -3.6, w: 3.8, h: 4.2 }),
  },
  {
    type: 'reed',
    name: 'Reed switch',
    category: 'switch',
    blurb: 'Two springy strips in a glass tube. A magnet nearby pulls them together.',
    prefix: 'SW',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 5),
    props: [
      { key: 'magnet', label: 'Magnet nearby', kind: 'bool', default: false, live: true },
      spanProp(5),
      deadProp,
    ],
    body: (props) => {
      const span = Math.round(num(props, 'span', 5));
      return { x: -0.4, y: -2, w: span + 0.8, h: 2.6 };
    },
  },
  {
    type: 'fuse',
    name: 'Fuse',
    category: 'switch',
    blurb: 'A thin wire that melts when too much current flows, to save everything else.',
    prefix: 'F',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 5),
    props: [
      {
        key: 'amps',
        label: 'Rating',
        kind: 'choice',
        default: 0.5,
        choices: FUSES.map((f) => ({ value: f.amps, label: `${f.amps} A fast-blow` })),
      },
      { key: 'blown', label: 'Blown', kind: 'bool', default: false, hidden: true },
      spanProp(5),
    ],
    body: axialBody(5),
  },

  // ---------------------------------------------------------------- semiconductors
  {
    type: 'diode',
    name: 'Diode',
    category: 'semi',
    blurb: 'A one-way street for current. The stripe marks the exit (cathode).',
    prefix: 'D',
    polarized: true,
    legs: axial(['a', 'Anode (+)'], ['k', 'Cathode (−, stripe)'], 4),
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: '1N4148',
        choices: modelChoices(DIODES),
      },
      spanProp(4),
      deadProp,
    ],
    body: axialBody(4),
  },
  {
    type: 'zener',
    name: 'Zener diode',
    category: 'semi',
    blurb: 'A diode built to break down at an exact voltage, backwards. Holds voltages steady.',
    prefix: 'D',
    polarized: true,
    legs: axial(['a', 'Anode (+)'], ['k', 'Cathode (−, stripe)'], 4),
    props: [
      {
        key: 'volts',
        label: 'Zener voltage',
        kind: 'choice',
        default: 5.1,
        choices: ZENER_VOLTAGES.map((v) => ({ value: v, label: `${v} V` })),
      },
      spanProp(4),
      deadProp,
    ],
    body: axialBody(4),
  },
  {
    type: 'led',
    name: 'LED',
    category: 'output',
    blurb: 'A diode that glows. Long leg to +, and never without a resistor.',
    prefix: 'LED',
    polarized: true,
    legs: fixed([
      { name: 'a', label: 'Anode (+, long leg)', dx: 0, dy: 0 },
      { name: 'k', label: 'Cathode (−, short leg, flat side)', dx: 1, dy: 0 },
    ]),
    props: [
      {
        key: 'color',
        label: 'Colour',
        kind: 'choice',
        default: 'red',
        choices: Object.entries(LEDS).map(([k, m]) => ({ value: k, label: m.name })),
      },
      deadProp,
    ],
    body: fixed({ x: -0.6, y: -2.8, w: 2.2, h: 3.4 }),
  },
  {
    type: 'bridge',
    name: 'Bridge rectifier',
    category: 'semi',
    blurb: 'Four diodes in a square: whichever way round the power comes in, + comes out at +.',
    prefix: 'BR',
    legs: fixed([
      { name: '+', label: 'Plus out (+)', dx: 0, dy: 0 },
      { name: '-', label: 'Minus out (−)', dx: 2, dy: 0 },
      { name: '~1', label: 'Input 1 (~)', dx: 0, dy: 3 },
      { name: '~2', label: 'Input 2 (~)', dx: 2, dy: 3 },
    ]),
    keepApart: [
      {
        legs: ['~1', '~2'],
        title: 'gets nothing to work with',
        so: 'there is never any voltage between them',
      },
      { legs: ['+', '-'], title: 'has its output shorted', so: 'whatever comes in goes straight back' },
    ],
    props: [deadProp],
    body: fixed({ x: -0.6, y: -0.5, w: 3.2, h: 4 }),
  },
  {
    type: 'npn',
    name: 'NPN transistor',
    category: 'semi',
    blurb: 'A small current into the base lets a big current flow from collector to emitter.',
    prefix: 'Q',
    polarized: true,
    legs: (props) => to92(BJTS[String(props.model)]?.pinout),
    keepApart: transistorLegs('C', 'E', 'B'),
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: '2N3904',
        choices: modelChoices(BJTS, ['2N3904', '2N2222']),
      },
      deadProp,
    ],
    body: fixed({ x: -0.6, y: -2.6, w: 3.2, h: 3.2 }),
  },
  {
    type: 'pnp',
    name: 'PNP transistor',
    category: 'semi',
    blurb: 'The mirror image of an NPN: pull its base down to let current through.',
    prefix: 'Q',
    polarized: true,
    legs: (props) => to92(BJTS[String(props.model)]?.pinout),
    keepApart: transistorLegs('C', 'E', 'B'),
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: '2N3906',
        choices: modelChoices(BJTS, ['2N3906', '2N2907']),
      },
      deadProp,
    ],
    body: fixed({ x: -0.6, y: -2.6, w: 3.2, h: 3.2 }),
  },
  {
    type: 'nmos',
    name: 'N-channel MOSFET',
    category: 'semi',
    blurb: 'A voltage on the gate opens a channel from drain to source. No gate current at all.',
    prefix: 'Q',
    polarized: true,
    legs: (props) => to92(MOSFETS[String(props.model)]?.pinout ?? ['S', 'G', 'D']),
    keepApart: transistorLegs('D', 'S', 'G'),
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: '2N7000',
        choices: modelChoices(MOSFETS, ['2N7000', 'IRLZ44N']),
      },
      deadProp,
    ],
    body: (props) => mosfetBody(String(props.model)),
  },
  {
    type: 'pmos',
    name: 'P-channel MOSFET',
    category: 'semi',
    blurb: 'Switches on when its gate is pulled below its source.',
    prefix: 'Q',
    polarized: true,
    legs: (props) => to92(MOSFETS[String(props.model)]?.pinout ?? ['D', 'G', 'S']),
    keepApart: transistorLegs('D', 'S', 'G'),
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: 'BS250',
        choices: modelChoices(MOSFETS, ['BS250', 'IRF9540']),
      },
      deadProp,
    ],
    body: (props) => mosfetBody(String(props.model)),
  },

  // ---------------------------------------------------------------- chips
  {
    type: 'regulator',
    name: 'Voltage regulator',
    category: 'chip',
    blurb: 'Makes a steady voltage out of a higher one, and turns the rest into heat.',
    prefix: 'U',
    polarized: true,
    legs: fixed([
      { name: 'in', label: 'Input', dx: 0, dy: 0 },
      { name: 'gnd', label: 'Ground (middle)', dx: 1, dy: 0 },
      { name: 'out', label: 'Output', dx: 2, dy: 0 },
    ]),
    keepApart: [
      noSupply('in', 'gnd'),
      { legs: ['out', 'gnd'], title: 'has its output shorted', so: 'its output can only be 0 V' },
      { legs: ['in', 'out'], ...BYPASSED },
    ],
    props: [
      {
        key: 'model',
        label: 'Type',
        kind: 'choice',
        default: '7805',
        choices: Object.entries(REGULATORS).map(([k, m]) => ({
          value: k,
          label: `${m.name} (${m.volts} V)`,
        })),
      },
      deadProp,
    ],
    body: fixed({ x: -0.9, y: -5.6, w: 3.8, h: 6.2 }),
  },
  {
    type: 'opamp',
    name: 'Op-amp (LM358)',
    category: 'chip',
    blurb: 'Compares its two inputs and multiplies the difference enormously. Two in one chip.',
    prefix: 'U',
    polarized: true,
    legs: fixed(
      dip([
        ['out1', 'Output 1', { optional: true }],
        ['in1-', 'Inverting input 1 (−)', { optional: true, goesWith: 'out1' }],
        ['in1+', 'Non-inverting input 1 (+)', { optional: true, goesWith: 'out1' }],
        ['v-', 'Minus supply (−)'],
        ['in2+', 'Non-inverting input 2 (+)', { optional: true, goesWith: 'out2' }],
        ['in2-', 'Inverting input 2 (−)', { optional: true, goesWith: 'out2' }],
        ['out2', 'Output 2', { optional: true }],
        ['v+', 'Plus supply (+)'],
      ]),
    ),
    keepApart: [noSupply('v+', 'v-')],
    props: [deadProp],
    body: fixed(dipBody(8)),
  },
  {
    type: 'timer',
    name: '555 timer',
    category: 'chip',
    blurb: 'Blinks, beeps and waits: it switches each time a capacitor has filled or emptied far enough.',
    prefix: 'U',
    polarized: true,
    legs: fixed(
      dip([
        ['gnd', 'Ground (−)'],
        ['trig', 'Trigger'],
        ['out', 'Output', { optional: true }],
        ['reset', 'Reset', { optional: true }],
        ['ctrl', 'Control voltage', { optional: true }],
        ['thr', 'Threshold'],
        ['dis', 'Discharge', { optional: true }],
        ['vcc', 'Supply (+)'],
      ]),
    ),
    keepApart: [noSupply('vcc', 'gnd')],
    props: [deadProp],
    body: fixed(dipBody(8)),
  },

  // ---------------------------------------------------------------- outputs
  {
    type: 'rgb',
    name: 'RGB LED',
    category: 'output',
    blurb: 'Red, green and blue in one lens. The longest leg is −, and each colour needs its own resistor.',
    prefix: 'LED',
    polarized: true,
    legs: fixed([
      { name: 'r', label: 'Red (+)', dx: 0, dy: 0, optional: true },
      { name: 'com', label: 'Common cathode (−, longest leg)', dx: 1, dy: 0 },
      { name: 'g', label: 'Green (+)', dx: 2, dy: 0, optional: true },
      { name: 'b', label: 'Blue (+)', dx: 3, dy: 0, optional: true },
    ]),
    props: [deadProp, lostProp],
    body: fixed({ x: -0.6, y: -3, w: 4.2, h: 3.6 }),
  },
  {
    type: 'display',
    name: '7-segment display',
    category: 'output',
    blurb: 'Eight LEDs that make up a digit and its dot. Each segment needs its own resistor.',
    prefix: 'DS',
    polarized: true,
    legs: fixed(
      dip(
        [
          ['e', 'Segment e', { optional: true }],
          ['d', 'Segment d', { optional: true }],
          ['com', 'Common cathode, bottom (−)'],
          ['c', 'Segment c', { optional: true }],
          ['dp', 'Decimal point', { optional: true }],
          ['b', 'Segment b', { optional: true }],
          ['a', 'Segment a', { optional: true }],
          ['com2', 'Common cathode, top (−)', { optional: true }],
          ['f', 'Segment f', { optional: true }],
          ['g', 'Segment g', { optional: true }],
        ],
        6,
      ),
    ),
    bridges: [[2, 7]],
    props: [
      {
        key: 'color',
        label: 'Colour',
        kind: 'choice',
        default: 'red',
        choices: Object.entries(LEDS).map(([k, m]) => ({ value: k, label: m.name })),
      },
      deadProp,
      lostProp,
    ],
    body: fixed(dipBody(10, 6)),
  },
  {
    type: 'bulb',
    name: 'Light bulb',
    category: 'output',
    blurb: 'A filament that glows white-hot. Its resistance rises as it heats up.',
    prefix: 'LP',
    legs: axial(['a', 'Terminal 1'], ['b', 'Terminal 2'], 2),
    props: [
      {
        key: 'kind',
        label: 'Rating',
        kind: 'choice',
        default: '6v',
        choices: modelChoices(BULBS),
      },
      deadProp,
    ],
    body: fixed({ x: -0.8, y: -3.6, w: 3.6, h: 4.2 }),
  },
  {
    type: 'motor',
    name: 'DC motor',
    category: 'output',
    blurb: 'Current makes it spin; spinning makes it push back (back-EMF).',
    prefix: 'M',
    legs: fixed([
      { name: 'a', label: 'Terminal 1', dx: 0, dy: 0 },
      { name: 'b', label: 'Terminal 2', dx: 2, dy: 0 },
    ]),
    props: [
      {
        key: 'load',
        label: 'Load',
        kind: 'number',
        default: 0,
        min: 0,
        max: 1,
        unit: '%',
        live: true,
        hint: 'How hard you hold the shaft. 100 % stalls it.',
      },
      deadProp,
    ],
    body: fixed({ x: -1.4, y: -5.2, w: 4.8, h: 5.8 }),
  },
  {
    type: 'relay',
    name: 'Relay',
    category: 'output',
    blurb: 'An electromagnet that flips a switch. Clicks when it does.',
    prefix: 'K',
    legs: fixed([
      { name: 'c1', label: 'Coil +', dx: 0, dy: 0 },
      { name: 'com', label: 'Common', dx: 2, dy: 0 },
      { name: 'nc', label: 'Normally closed', dx: 4, dy: 0, optional: true },
      { name: 'c2', label: 'Coil −', dx: 0, dy: 3 },
      { name: 'no', label: 'Normally open', dx: 4, dy: 3, optional: true },
    ]),
    isolated: [
      [0, 3],
      [1, 2, 4],
    ],
    keepApart: [{ legs: ['nc', 'no'], title: 'makes no difference', so: 'it does the same on and off' }],
    props: [
      {
        key: 'volts',
        label: 'Coil voltage',
        kind: 'choice',
        default: '5v',
        choices: modelChoices(RELAYS),
      },
      deadProp,
    ],
    body: fixed({ x: -0.5, y: -0.5, w: 5, h: 4 }),
  },
  {
    type: 'buzzer',
    name: 'Buzzer',
    category: 'output',
    blurb: 'Beeps when powered. It has a + leg: backwards, it stays quiet.',
    prefix: 'BZ',
    polarized: true,
    legs: fixed([
      { name: '+', label: 'Positive (+, long leg)', dx: 0, dy: 0 },
      { name: '-', label: 'Negative (−)', dx: 3, dy: 0 },
    ]),
    props: [deadProp],
    body: fixed({ x: -1, y: -3.4, w: 5, h: 4 }),
  },
  {
    type: 'speaker',
    name: 'Speaker',
    category: 'output',
    blurb: 'A coil and a paper cone. Feed it a changing current and it makes sound.',
    prefix: 'LS',
    legs: fixed([
      { name: 'a', label: 'Terminal 1', dx: 0, dy: 0 },
      { name: 'b', label: 'Terminal 2', dx: 2, dy: 0 },
    ]),
    props: [deadProp],
    body: fixed({ x: -2, y: -6.2, w: 6, h: 6.8 }),
  },

  // ---------------------------------------------------------------- sensors
  {
    type: 'ldr',
    name: 'Light sensor (LDR)',
    category: 'sensor',
    blurb: 'Its resistance drops as light falls on it.',
    prefix: 'LDR',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 2),
    props: [
      {
        key: 'lux',
        label: 'Light',
        kind: 'number',
        default: 300,
        min: 0,
        max: 100000,
        unit: 'lx',
        live: true,
        hint: 'Dark room 1 lx, living room 100 lx, office 500 lx, daylight 10 000 lx.',
      },
      deadProp,
    ],
    body: fixed({ x: -0.6, y: -2.2, w: 3.2, h: 2.8 }),
  },
  {
    type: 'phototransistor',
    name: 'Phototransistor',
    category: 'sensor',
    blurb: 'A transistor with a window for a base: the more light, the more current it lets through.',
    prefix: 'Q',
    polarized: true,
    legs: fixed([
      { name: 'C', label: 'Collector (+)', dx: 0, dy: 0 },
      { name: 'E', label: 'Emitter (−)', dx: 1, dy: 0 },
    ]),
    props: [luxProp(300), deadProp],
    body: fixed({ x: -0.6, y: -2.8, w: 2.2, h: 3.4 }),
  },
  {
    type: 'tmp36',
    name: 'Temperature sensor (TMP36)',
    category: 'sensor',
    blurb: 'Tells the temperature as a voltage: 0.75 V at 25 °C, and 10 mV more for every degree.',
    prefix: 'U',
    polarized: true,
    legs: fixed([
      { name: 'v+', label: 'Supply (+)', dx: 0, dy: 0 },
      { name: 'out', label: 'Output (middle)', dx: 1, dy: 0 },
      { name: 'gnd', label: 'Ground (−)', dx: 2, dy: 0 },
    ]),
    keepApart: [
      noSupply('v+', 'gnd'),
      { legs: ['out', 'gnd'], title: 'has its output shorted', so: 'its output can only be 0 V' },
    ],
    props: [
      {
        key: 'celsius',
        label: 'Temperature',
        kind: 'number',
        default: 25,
        min: -40,
        max: 125,
        unit: '°C',
        live: true,
      },
      deadProp,
    ],
    body: fixed({ x: -0.6, y: -2.6, w: 3.2, h: 3.2 }),
  },
  {
    type: 'ntc',
    name: 'Thermistor (NTC)',
    category: 'sensor',
    blurb: 'Its resistance drops as it warms up.',
    prefix: 'TH',
    legs: axial(['a', 'Leg 1'], ['b', 'Leg 2'], 2),
    props: [
      {
        key: 'celsius',
        label: 'Temperature',
        kind: 'number',
        default: 25,
        min: -40,
        max: 150,
        unit: '°C',
        live: true,
      },
    ],
    body: fixed({ x: -0.6, y: -2.2, w: 3.2, h: 2.8 }),
  },
];

/** Three legs in a row, named by a pinout like `['E', 'B', 'C']`. */
function to92(pinout: string[] = ['E', 'B', 'C']): LegDef[] {
  const names: Record<string, string> = {
    E: 'Emitter',
    B: 'Base',
    C: 'Collector',
    S: 'Source',
    G: 'Gate',
    D: 'Drain',
  };
  return pinout.map((p, i) => ({ name: p, label: names[p] ?? p, dx: i, dy: 0 }));
}

/** Power MOSFETs come in a bigger TO-220 package with a metal tab. */
function mosfetBody(model: string): Rect {
  return model === 'IRLZ44N' || model === 'IRF9540'
    ? { x: -0.9, y: -5.6, w: 3.8, h: 6.2 }
    : { x: -0.6, y: -2.6, w: 3.2, h: 3.2 };
}

export const PART_DEFS: Record<string, PartDef> = Object.fromEntries(PARTS.map((d) => [d.type, d]));

/** Every part type in drawer order. */
export const PART_TYPES: string[] = PARTS.map((d) => d.type);

/** A part's property, filled in with its default and forced into range. */
export function cleanProp(spec: PropSpec, value: unknown): PropValue {
  switch (spec.kind) {
    case 'bool':
      return typeof value === 'boolean' ? value : spec.default;
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return spec.default;
      const lo = spec.min ?? -Infinity;
      const hi = spec.max ?? Infinity;
      return Math.min(hi, Math.max(lo, value));
    }
    case 'choice': {
      if (!spec.choices) return typeof value === 'string' ? value.slice(0, 40) : spec.default;
      const hit = spec.choices.find((c) => c.value === value);
      return hit ? hit.value : spec.default;
    }
  }
}

/** All of a part's properties: known keys cleaned, missing ones filled with defaults. */
export function resolveProps(def: PartDef, props: Props): Props {
  const out: Props = {};
  for (const spec of def.props) out[spec.key] = cleanProp(spec, props[spec.key]);
  return out;
}

/** The legs of a part with these properties. */
export function partLegs(def: PartDef, props: Props): LegDef[] {
  return def.legs(resolveProps(def, props));
}
