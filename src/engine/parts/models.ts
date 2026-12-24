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
