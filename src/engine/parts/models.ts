/**
 * Real-world part models: the numbers behind every part in the drawer. Values come from
 * datasheets and the SPICE models manufacturers publish, rounded and sometimes simplified
 * (a single current gain instead of a curve). Pure data, shared by the part catalog (for
 * the inspector's choices) and the device models (for the physics).
 */
import { SLOT, type ColorIndex } from '../../styles/palette';

/** Thermal voltage kT/q at 27 °C (300.15 K), the SPICE default temperature. */
export const VT = 0.025865;

export interface DiodeModel {
  name: string;
  /** Saturation current (A). */
  is: number;
  /** Emission coefficient (ideality). */
  n: number;
  /** Series resistance (Ω). */
  rs: number;
  /** Reverse breakdown voltage (V, positive). */
  bv: number;
  /** Current at the breakdown voltage (A). */
  ibv: number;
  /** Emission coefficient in breakdown (sets how sharp the knee is). */
  nbv: number;
  /** Continuous forward current rating (A). */
  imax: number;
  /** Power rating (W). */
  pmax: number;
  /** Hottest the junction may get (°C). */
  tjmax: number;
}

export const DIODES: Record<string, DiodeModel> = {
  '1N4148': {
    name: '1N4148 small-signal diode',
    is: 2.52e-9,
    n: 1.752,
    rs: 0.568,
    bv: 100,
    ibv: 100e-6,
    nbv: 1,
    imax: 0.3,
    pmax: 0.5,
    tjmax: 175,
  },
  '1N4001': {
    name: '1N4001 rectifier diode',
    is: 14.11e-9,
    n: 1.984,
    rs: 0.0339,
    bv: 50,
    ibv: 10e-6,
    nbv: 1,
    imax: 1,
    pmax: 1.5,
    tjmax: 150,
  },
  '1N5819': {
    name: '1N5819 Schottky diode',
    is: 31.7e-6,
    n: 1.373,
    rs: 0.051,
    bv: 40,
    ibv: 1e-3,
    nbv: 1,
    imax: 1,
    pmax: 1.25,
    tjmax: 125,
  },
};

/** Zener voltages offered in the drawer (a 0.5 W series). */
export const ZENER_VOLTAGES = [2.7, 3.3, 4.7, 5.1, 5.6, 6.2, 9.1, 12, 15] as const;

/** A 0.5 W Zener diode of the given voltage: forward like silicon, a sharp knee in reverse. */
export function zenerModel(vz: number): DiodeModel {
  return {
    name: `${vz} V Zener diode`,
    is: 2e-14,
    n: 1,
    rs: 2,
    bv: vz,
    ibv: 5e-3,
    nbv: 1.5,
    imax: 0.5 / vz,
    pmax: 0.5,
    tjmax: 175,
  };
}

export interface LedModel {
  name: string;
  /** Forward voltage at the rated current (V). */
  vf: number;
  /** Series resistance (Ω). */
  rs: number;
  /** Emission coefficient. */
  n: number;
  /** Palette slot for the lens and the light. */
  slot: ColorIndex;
  /** Peak wavelength (nm), for the Field Guide. */
  nm: number;
}

/** Ratings shared by every 5 mm LED in the drawer. */
export const LED_RATED_CURRENT = 0.02;
export const LED_MAX_CURRENT = 0.03;
/** Where most LEDs really break down in reverse (the datasheet only promises 5 V). */
export const LED_BREAKDOWN = 20;

export const LEDS: Record<string, LedModel> = {
  red: { name: 'Red', vf: 1.9, rs: 4, n: 2, slot: SLOT.BRICK, nm: 630 },
  yellow: { name: 'Yellow', vf: 2.0, rs: 4, n: 2, slot: SLOT.AMBER, nm: 590 },
  green: { name: 'Green', vf: 2.1, rs: 5, n: 2, slot: SLOT.LIME, nm: 565 },
  blue: { name: 'Blue', vf: 3.1, rs: 8, n: 2.5, slot: SLOT.SKY, nm: 470 },
  white: { name: 'White', vf: 3.2, rs: 8, n: 2.5, slot: SLOT.BONE, nm: 0 },
};

/** Diode parameters that put an LED's forward voltage at {@link LedModel.vf} at the rated current. */
export function ledDiode(led: LedModel): DiodeModel {
  const vj = led.vf - LED_RATED_CURRENT * led.rs;
  const is = LED_RATED_CURRENT / Math.expm1(vj / (led.n * VT));
  return {
    name: `${led.name} LED`,
    is,
    n: led.n,
    rs: led.rs,
    bv: LED_BREAKDOWN,
    ibv: 10e-6,
    nbv: 1,
    imax: LED_MAX_CURRENT,
    pmax: 0.1,
    tjmax: 100,
  };
}

export interface BjtModel {
  name: string;
  polarity: 'npn' | 'pnp';
  /** Saturation current (A). */
  is: number;
  /** Forward current gain (hFE). */
  bf: number;
  /** Reverse current gain. */
  br: number;
  /** Collector current rating (A). */
  icmax: number;
  /** Collector-emitter voltage rating (V). */
  vceo: number;
  /** Power rating (W). */
  pmax: number;
  /** Legs left to right with the flat face towards you. */
  pinout: string[];
}

export const BJTS: Record<string, BjtModel> = {
  '2N3904': {
    name: '2N3904 NPN',
    polarity: 'npn',
    is: 6.734e-15,
    bf: 150,
    br: 0.74,
    icmax: 0.2,
    vceo: 40,
    pmax: 0.625,
    pinout: ['E', 'B', 'C'],
  },
  '2N2222': {
    name: '2N2222 NPN',
    polarity: 'npn',
    is: 14.34e-15,
    bf: 150,
    br: 6,
    icmax: 0.8,
    vceo: 40,
    pmax: 0.5,
    pinout: ['E', 'B', 'C'],
  },
  '2N3906': {
    name: '2N3906 PNP',
    polarity: 'pnp',
    is: 1.41e-15,
    bf: 150,
    br: 4,
    icmax: 0.2,
    vceo: 40,
    pmax: 0.625,
    pinout: ['E', 'B', 'C'],
  },
  '2N2907': {
    name: '2N2907 PNP',
    polarity: 'pnp',
    is: 650e-18,
    bf: 120,
    br: 6,
    icmax: 0.6,
    vceo: 60,
    pmax: 0.4,
    pinout: ['E', 'B', 'C'],
  },
};

export interface MosfetModel {
  name: string;
  polarity: 'n' | 'p';
  /** Threshold voltage magnitude (V). */
  vth: number;
  /** Transconductance parameter (A/V²): Id = K/2 · (Vgs − Vth)² in saturation. */
  k: number;
  /** Channel-length modulation (1/V). */
  lambda: number;
  /** Gate capacitance (F): a floating gate keeps its charge. */
  cg: number;
  /** Drain current rating (A). */
  idmax: number;
  /** Drain-source voltage rating (V). */
  vdsmax: number;
  /** Gate-source voltage rating (V, either way round). */
  vgsmax: number;
  /** Power rating without a heatsink (W). */
  pmax: number;
  /** The energy one voltage spike may dump into it (J), for parts rated to take them. */
  eas?: number;
  /** Legs left to right, looking at the printed face. */
  pinout: string[];
}

export const MOSFETS: Record<string, MosfetModel> = {
  '2N7000': {
    name: '2N7000 N-channel',
    polarity: 'n',
    vth: 2.1,
    k: 0.07,
    lambda: 0.02,
    cg: 60e-12,
    idmax: 0.2,
    vdsmax: 60,
    vgsmax: 20,
    pmax: 0.4,
    pinout: ['S', 'G', 'D'],
  },
  IRLZ44N: {
    name: 'IRLZ44N logic-level N-channel',
    polarity: 'n',
    vth: 1.5,
    k: 13,
    lambda: 0.01,
    cg: 1.7e-9,
    idmax: 47,
    vdsmax: 55,
    vgsmax: 16,
    pmax: 2,
    eas: 0.21,
    pinout: ['G', 'D', 'S'],
  },
  BS250: {
    name: 'BS250 P-channel',
    polarity: 'p',
    vth: 2.1,
    k: 0.015,
    lambda: 0.02,
    cg: 60e-12,
    idmax: 0.18,
    vdsmax: 45,
    vgsmax: 20,
    pmax: 0.83,
    pinout: ['D', 'G', 'S'],
  },
  IRF9540: {
    name: 'IRF9540 P-channel',
    polarity: 'p',
    vth: 3,
    k: 0.71,
    lambda: 0.01,
    cg: 1.4e-9,
    idmax: 19,
    vdsmax: 100,
    vgsmax: 20,
    pmax: 2,
    eas: 0.43,
    pinout: ['G', 'D', 'S'],
  },
};

export interface BatteryModel {
  name: string;
  /** Nominal voltage (V). */
  volts: number;
  /** Internal resistance when fresh (Ω). */
  rint: number;
  /** Capacity (mAh). */
  mah: number;
}

export const BATTERIES: Record<string, BatteryModel> = {
  aa: { name: 'AA cell', volts: 1.5, rint: 0.15, mah: 2500 },
  aa2: { name: '2 × AA pack', volts: 3, rint: 0.3, mah: 2500 },
  aa4: { name: '4 × AA pack', volts: 6, rint: 0.6, mah: 2500 },
  '9v': { name: '9 V battery', volts: 9, rint: 1.7, mah: 500 },
  coin: { name: 'CR2032 coin cell', volts: 3, rint: 15, mah: 220 },
};

/**
 * How an alkaline cell's voltage falls as it is used: the fraction of its label voltage at a
 * given state of charge (1 = fresh, 0 = flat). Real fresh cells start a little above their
 * label; we start exactly on it so the numbers in lessons come out as printed.
 */
export function batteryCurve(soc: number): number {
  const pts: [number, number][] = [
    [0, 0.6],
    [0.05, 0.78],
    [0.2, 0.88],
    [0.5, 0.95],
    [0.8, 0.98],
    [1, 1],
  ];
  const s = Math.min(1, Math.max(0, soc));
  for (let i = 1; i < pts.length; i++) {
    const [s1, v1] = pts[i]!;
    const [s0, v0] = pts[i - 1]!;
    if (s <= s1) return v0 + ((v1 - v0) * (s - s0)) / (s1 - s0);
  }
  return 1;
}

/** Internal resistance grows as a cell runs down: a flat cell has about four times as much. */
export function batteryResistance(rint: number, soc: number): number {
  const used = 1 - Math.min(1, Math.max(0, soc));
  return rint * (1 + 3 * used * used);
}

/**
 * How much of a potentiometer's track lies between end A and the wiper when it is turned this far:
 * the same share, or (for loudness) little at first and ever more.
 */
export function potShare(turn: number, taper: unknown): number {
  const t = Math.min(1, Math.max(0, turn));
  return taper === 'log' ? (100 ** t - 1) / 99 : t;
}

/** Fast-blow glass fuses: rating (A) and cold resistance (Ω). */
export const FUSES: { amps: number; ohms: number }[] = [
  { amps: 0.1, ohms: 2.4 },
  { amps: 0.25, ohms: 0.9 },
  { amps: 0.5, ohms: 0.3 },
  { amps: 1, ohms: 0.12 },
  { amps: 2, ohms: 0.05 },
];

export interface BulbModel {
  name: string;
  /** Rated voltage (V) and current (A). */
  volts: number;
  amps: number;
}

export const BULBS: Record<string, BulbModel> = {
  '2.5v': { name: '2.5 V 0.3 A torch bulb', volts: 2.5, amps: 0.3 },
  '6v': { name: '6 V 0.15 A bulb', volts: 6, amps: 0.15 },
  '12v': { name: '12 V 0.1 A bulb', volts: 12, amps: 0.1 },
};

export interface RelayModel {
  name: string;
  /** Coil voltage (V), resistance (Ω) and inductance (H). */
  volts: number;
  ohms: number;
  henries: number;
}

export const RELAYS: Record<string, RelayModel> = {
  '5v': { name: '5 V relay', volts: 5, ohms: 70, henries: 0.1 },
  '9v': { name: '9 V relay', volts: 9, ohms: 220, henries: 0.3 },
  '12v': { name: '12 V relay', volts: 12, ohms: 400, henries: 0.5 },
};

/** A small hobby motor (the kind in toys): 3 V, 9100 rpm unloaded, about 2 A stalled. */
export const MOTOR = {
  volts: 3,
  /** Winding resistance (Ω). */
  r: 1.4,
  /** Back-EMF / torque constant (V·s/rad = N·m/A). */
  k: 0.00293,
  /** Rotor inertia (kg·m²). */
  j: 0.5e-6,
  /** Viscous friction (N·m·s/rad). */
  b: 4.6e-7,
} as const;

// ------------------------------------------------------------------ light

/** How bright an LED looks, from 0 to 1: visible from about 0.1 mA, full at 15 mA. */
export function ledBrightness(amps: number): number {
  if (amps <= 5e-5) return 0;
  return Math.min(1, Math.pow(amps / 0.015, 0.55));
}

// ------------------------------------------------------------------ lights with several LEDs

/** A modern green LED chip (InGaN), as found in RGB LEDs: brighter than the old kind, and it takes more volts. */
const PURE_GREEN: LedModel = { name: 'Green', vf: 3.0, rs: 8, n: 2.5, slot: SLOT.LIME, nm: 525 };

/** One of the LEDs in a part that has several. They share their cathode. */
export interface ArrayLed {
  /** The leg its anode is on. */
  leg: string;
  /** What people call it: "red light", "segment a". */
  name: string;
  led: LedModel;
}

/** The segments of a 7-segment display (and its decimal point). */
export const SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'] as const;

/** The LEDs inside a part, in a fixed order (what is burnt is written down by position). */
export function arrayLeds(type: string, color: unknown): ArrayLed[] {
  if (type === 'rgb')
    return [
      { leg: 'r', name: 'red light', led: LEDS.red! },
      { leg: 'g', name: 'green light', led: PURE_GREEN },
      { leg: 'b', name: 'blue light', led: LEDS.blue! },
    ];
  const led = LEDS[String(color)] ?? LEDS.red!;
  return SEGMENTS.map((s) => ({ leg: s, name: s === 'dp' ? 'decimal point' : `segment ${s}`, led }));
}

// ------------------------------------------------------------------ light in, current out

/** Full sun, in lux (about 1000 W/m²). */
export const FULL_SUN = 100_000;

/**
 * A 1 W, 6 V solar panel (Parallax 750-00030): 12 cells in series, 6.9 V with nothing connected,
 * 180 mA into a short circuit, and at its best 6 V at 170 mA. A light-made current in parallel
 * with 12 junctions in a row lands exactly on those numbers.
 */
export const SOLAR = {
  cells: 12,
  voc: 6.9,
  isc: 0.18,
  /** Series resistance (Ω). */
  rs: 0.2,
} as const;

/** The junctions of the panel, as one diode. */
export const SOLAR_DIODE: DiodeModel = {
  name: 'solar panel',
  is: SOLAR.isc / Math.expm1(SOLAR.voc / (SOLAR.cells * VT)),
  n: SOLAR.cells,
  rs: SOLAR.rs,
  bv: 60,
  ibv: 1e-3,
  nbv: 1,
  imax: SOLAR.isc,
  pmax: 5,
  tjmax: 85,
};

/** A small phototransistor (SFH 309, middle group): about 2.8 mA at 1000 lx. */
export const PHOTO = {
  /** Collector current per lux (A). */
  perLux: 2.8e-6,
  /** What it can carry at most, however bright (A): its rating is 15 mA, more only heats it. */
  most: 0.05,
  imax: 0.015,
  /** Current in complete darkness (A). */
  dark: 1e-8,
  /** Voltage left across it when it is fully on (V). */
  vsat: 0.15,
  pmax: 0.165,
} as const;

/** A cell of cadmium sulphide, like the GL5528: 10 kΩ at 10 lx, and less in more light (Ω). */
export const ldrOhms = (lux: number): number =>
  Math.min(1e6, Math.max(80, 10_000 * (Math.max(0.01, lux) / 10) ** -0.7));

/** An NTC thermistor, 10 kΩ at 25 °C, B = 3950 K (Ω). */
export const ntcOhms = (celsius: number): number =>
  10_000 * Math.exp(3950 * (1 / (celsius + 273.15) - 1 / 298.15));

// ------------------------------------------------------------------ bench supply

/** The knobs of the bench supply go this far. */
export const SUPPLY = { volts: 30, amps: 3 } as const;

// ------------------------------------------------------------------ chips

/** What every chip has: a supply it needs, and one that breaks it. */
export interface ChipModel {
  name: string;
  /** The least it works on (V). */
  vmin: number;
  /** The most it is made for (V), from the absolute maximum ratings. */
  vmax: number;
  /** What it draws for itself (A). */
  iq: number;
  /** The most its output is made for (A). */
  imax: number;
  /** Where its output gives up (A). */
  ilim: number;
}

/** LM358: two op-amps in one package. */
export const OPAMP: ChipModel & { gain: number; gbw: number; slew: number; headroom: number; isink: number } =
  {
    name: 'LM358',
    vmin: 3,
    vmax: 32,
    iq: 0.7e-3,
    imax: 0.02,
    ilim: 0.04,
    isink: 0.02,
    /** Volts out per volt between its inputs. */
    gain: 1e5,
    /** Gain times bandwidth (Hz). */
    gbw: 0.7e6,
    /** How fast its output can move (V/s). */
    slew: 0.3e6,
    /** Its output can't get closer than this to the + supply (V). */
    headroom: 1.5,
  };

/** NE555, the classic bipolar one. */
export const TIMER: ChipModel & { headroom: number; rHigh: number; rLow: number; rDischarge: number } = {
  name: '555',
  vmin: 4.5,
  vmax: 18,
  iq: 3e-3,
  imax: 0.2,
  ilim: 0.35,
  /** High is this much below the supply (V), and a little less per amp (Ω). */
  headroom: 1.3,
  rHigh: 6,
  rLow: 10,
  /** The transistor at the discharge pin, switched on (Ω). */
  rDischarge: 12,
};

/** TMP36: 0.5 V at 0 °C and 10 mV more for every degree. */
export const TMP36: ChipModel & { offset: number; slope: number } = {
  name: 'TMP36',
  vmin: 2.7,
  vmax: 7,
  iq: 50e-6,
  imax: 50e-6,
  ilim: 250e-6,
  offset: 0.5,
  slope: 0.01,
};

/** The 78xx family of voltage regulators (TO-220, no heatsink). */
export interface RegulatorModel extends ChipModel {
  volts: number;
}

const reg78 = (volts: number): RegulatorModel => ({
  name: `78${String(volts).padStart(2, '0')}`,
  volts,
  vmin: volts + 2,
  vmax: 35,
  iq: 4.3e-3,
  imax: 1,
  ilim: 1.5,
});

export const REGULATORS: Record<string, RegulatorModel> = {
  '7805': reg78(5),
  '7806': reg78(6),
  '7809': reg78(9),
  '7812': reg78(12),
};

/** A 78xx needs this much more going in than comes out: a fixed part (V) and one per amp (Ω). */
export const DROPOUT = { volts: 1.1, ohms: 0.9 } as const;
/** It switches itself off when its chip gets this hot, and on again when it has cooled (°C). */
export const SHUTDOWN = { off: 155, on: 135 } as const;

/** The data of a chip, or null for parts that aren't one. */
export function chipModel(type: string, model?: unknown): ChipModel | null {
  switch (type) {
    case 'regulator':
      return REGULATORS[String(model)] ?? REGULATORS['7805']!;
    case 'opamp':
      return OPAMP;
    case 'timer':
      return TIMER;
    case 'tmp36':
      return TMP36;
    default:
      return null;
  }
}

// ------------------------------------------------------------------ instruments

/**
 * The multimeter: an auto-ranging hobby meter with three jacks. Volts: more than 10 MΩ, and a
 * diode test of under 2.7 V and 1.2 mA (Fluke 115/117 detailed specifications); continuity
 * beeps under 20 Ω and stops over 250 Ω (Fluke 115C/117C manual); milliamps: 1.8 mV/mA (Fluke
 * 87V detailed specifications) behind a 440 mA fuse (Fluke 17B+); 10 A jack: 37 mV/A (Fluke
 * 115/117 extended specifications).
 */
export const METER = {
  /** What it puts in the way while it measures volts (Ω). */
  volts: 10e6,
  /** The mA side: a shunt and its fuse (Ω), and what the fuse is made for (A). */
  milli: 1.8,
  fuse: 0.44,
  /** The 10 A jack: a thick piece of wire, whatever the dial says (Ω). */
  amps: 0.037,
  /** The push behind ohms, diode test and continuity with nothing connected (V). */
  test: 2.7,
  /** The biggest diode voltage it shows (V). */
  diode: 2,
  /** Continuity: the beep starts below the one and stops above the other (Ω). */
  beep: [20, 250],
  /** The display counts up to this. */
  counts: 6000,
} as const;

/** Ranges for measuring resistance: the highest reading, and the resistance behind the test voltage (Ω). */
export const OHM_RANGES: readonly { max: number; inside: number }[] = [
  { max: 600, inside: 2250 },
  { max: 6e3, inside: 27e3 },
  { max: 60e3, inside: 270e3 },
  { max: 600e3, inside: 2.7e6 },
  { max: 6e6, inside: 27e6 },
  { max: 40e6, inside: 27e6 },
];

/** What the dial of the multimeter can be turned to, in the order it goes round. */
export const DIALS = [
  { key: 'off', name: 'Off', short: 'switched off', mark: 'OFF' },
  { key: 'vdc', name: 'Volts, steady (DC)', short: 'on DC volts', mark: 'V=' },
  { key: 'vac', name: 'Volts, alternating (AC)', short: 'on AC volts', mark: 'V~' },
  { key: 'ohm', name: 'Resistance (Ω)', short: 'on ohms', mark: 'Ω' },
  { key: 'diode', name: 'Diode test', short: 'on diode test', mark: '▶|' },
  { key: 'beep', name: 'Continuity (beeps)', short: 'on continuity', mark: '•))' },
  { key: 'ma', name: 'Milliamps, up to 400 mA', short: 'on mA', mark: 'mA' },
  { key: 'a', name: 'Amps, up to 10 A (10 A jack)', short: 'on 10 A', mark: '10A' },
] as const;

export type Dial = (typeof DIALS)[number]['key'];

/**
 * The function generator: 20 V from peak to peak into nothing much, never past ±10 V, from
 * behind 50 Ω (Siglent SDG1000X data sheet).
 */
export const GENERATOR = { ohms: 50, peak: 10, vpp: 20, hzMin: 0.01, hzMax: 1e6 } as const;

/**
 * The oscilloscope: a screen of 12 × 8 divisions, and 1 MΩ at each input (that figure is from
 * the Rigol DS1000Z data sheet). The 15 pF beside it is left out: it only shows with fast
 * edges behind a big resistance.
 */
export const SCOPE = {
  ohms: 1e6,
  across: 12,
  down: 8,
  /** Divisions shown from before the trigger. */
  before: 2,
  /** Columns recorded per division. */
  columns: 40,
  /** What a division can stand for (s, V). */
  times: [
    1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5,
    1,
  ],
  volts: [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10],
} as const;
