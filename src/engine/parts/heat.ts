/**
 * How hot parts get and how much they can stand. Each part is one lump of heat: every watt
 * makes it `rth` degrees hotter than the room once it has settled, and it gets there with
 * a single time constant. (Real parts have several: silicon warms up in milliseconds, its
 * package in seconds. One is enough to get the important things right: how hot a part ends
 * up, and that a gross overload kills it at once while a mild one takes its time.)
 *
 * The thermal resistances and temperature limits come from datasheets; where parts really
 * give up is above the limit the maker promises, so those numbers are round ones.
 */
import type { Props } from '../types';
import { BJTS, DIODES, MOSFETS, PHOTO, RELAYS } from './models';

export interface HeatSpec {
  /** Thermal resistance to the air around it (°C per watt). */
  rth: number;
  /** Time constant (s): 63 % of the way to its final temperature. */
  tau: number;
  /** The hottest it is built to run (°C). */
  max: number;
  /** Where it starts to smoke (°C). */
  smoke: number;
  /** Where it breaks (°C). */
  fail: number;
}

/** The air around the bench (°C). */
export const ROOM = 25;

/** The heat a part can get rid of for good without going over its limit (W). */
export const heatLimit = (s: HeatSpec): number => (s.max - ROOM) / s.rth;

/**
 * Carbon film resistors (Yageo CFR series): full power up to 70 °C around them, none at
 * 155 °C, so 85 °C shared out over their rating. At 350 °C the film gives out: a quarter-watt
 * part then stands about four times its rating for good, and passes the makers' overload
 * test (2.5 times the voltage, so 6.25 times the heat, for 5 seconds). Bigger ones have more
 * body to warm up.
 */
function resistorHeat(watts: number): HeatSpec {
  return { rth: 85 / watts, tau: 6 * Math.sqrt(watts / 0.25), max: ROOM + 85, smoke: 250, fail: 350 };
}

/** Silicon: the datasheet's hottest junction, with about 50 °C between that and the end. */
function silicon(watts: number, tjmax: number, tau: number): HeatSpec {
  return { rth: (tjmax - ROOM) / watts, tau, max: tjmax, smoke: tjmax + 25, fail: tjmax + 50 };
}

/**
 * How much extra heat a relay's coil takes for good. Datasheets of little relays like these
 * don't always say, so this borrows from a bigger one: Panasonic allows its ADJ76005 up to
 * 130 % of the coil voltage, which is 1.7 times the heat.
 */
const RELAY_MARGIN = 1.3 ** 2;

/** How a part of this type heats up, or null for parts that don't mind (or do it their own way). */
export function heatSpec(type: string, props: Props): HeatSpec | null {
  switch (type) {
    case 'resistor':
      return resistorHeat(typeof props.watts === 'number' && props.watts > 0 ? props.watts : 0.25);
    case 'pot':
      // A quarter watt spread over the whole track (see Pot for a wiper near one end).
      return { ...resistorHeat(0.25), smoke: 200, fail: 300 };
    case 'led':
      // 5 mm LEDs (Vishay TLHR5400): 350 K/W, 100 °C at most. Past 130 °C the clear epoxy goes
      // soft and tears the hair-thin wire off the chip.
      return { rth: 350, tau: 1, max: 100, smoke: 115, fail: 130 };
    case 'diode': {
      const m = DIODES[String(props.model)] ?? DIODES['1N4148']!;
      return silicon(m.pmax, m.tjmax, m === DIODES['1N4148'] ? 1 : 4);
    }
    case 'zener':
      // BZX55 series: 0.5 W, 300 K/W, 175 °C.
      return silicon(0.5, 175, 1);
    case 'npn':
    case 'pnp': {
      // 2N3904: 625 mW, 200 °C/W, 150 °C.
      const m = BJTS[String(props.model)] ?? BJTS[type === 'pnp' ? '2N3906' : '2N3904']!;
      return silicon(m.pmax, 150, 2);
    }
    case 'nmos':
    case 'pmos': {
      // 2N7000: 0.4 W, 312.5 °C/W. The big TO-220 ones have a metal tab to warm up.
      const m = MOSFETS[String(props.model)] ?? MOSFETS[type === 'pmos' ? 'BS250' : '2N7000']!;
      return silicon(m.pmax, 150, m.pmax > 1 ? 10 : 2);
    }
    case 'electrolytic':
      // Made for 85 °C. Near the boiling point of its electrolyte the vent lets go.
      return { rth: 100, tau: 6, max: 85, smoke: 110, fail: 125 };
    case 'inductor':
      return { rth: 70, tau: 8, max: 105, smoke: 150, fail: 200 };
    case 'motor':
      // The enamel on the windings chars: a stalled toy motor smells first, then stops for good.
      return { rth: 25, tau: 15, max: 105, smoke: 130, fail: 155 };
    case 'relay': {
      const m = RELAYS[String(props.volts)] ?? RELAYS['5v']!;
      const watts = m.volts ** 2 / m.ohms;
      return { rth: 100, tau: 10, max: ROOM + 100 * RELAY_MARGIN * watts, smoke: 150, fail: 180 };
    }
    case 'buzzer':
      return { rth: 100, tau: 5, max: 85, smoke: 120, fail: 150 };
    case 'speaker':
      // A half-watt voice coil.
      return { rth: 100, tau: 4, max: 75, smoke: 150, fail: 200 };
    case 'rgb':
    case 'display':
      // Each light in it, like a 5 mm LED on its own.
      return heatSpec('led', {});
    case 'bridge':
      // DF04M: 40 °C/W on its bit of board, 150 °C.
      return silicon(125 / 40, 150, 4);
    case 'phototransistor':
      return silicon(PHOTO.pmax, 100, 1);
    case 'solar':
      // About 65 × 65 mm of panel in still air, both sides.
      return { rth: 12, tau: 60, max: 85, smoke: 130, fail: 160 };
    case 'reed':
      // Tiny contacts: made to carry about an amp, and welded by twice that.
      return { rth: 800, tau: 0.5, max: 105, smoke: 250, fail: 300 };
    case 'regulator':
      // A TO-220 without a heatsink: 50 °C/W.
      return { rth: 50, tau: 10, max: 150, smoke: 175, fail: 200 };
    case 'opamp':
    case 'timer':
      // Plastic DIP-8: 85 °C/W.
      return { rth: 85, tau: 5, max: 150, smoke: 175, fail: 200 };
    case 'tmp36':
      // TO-92.
      return { rth: 162, tau: 2, max: 150, smoke: 175, fail: 200 };
    case 'ldr':
      // GL5528: 0.1 W.
      return { rth: 500, tau: 3, max: 75, smoke: 120, fail: 150 };
    default:
      return null;
  }
}
