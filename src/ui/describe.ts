/** Short plain-language descriptions of parts, shared by tooltips, the inspector and lists. */
import { formatSI, PART_DEFS, type PartInstance } from '../engine';
import { BATTERIES, BULBS, LEDS, RELAYS } from '../engine/parts/models';

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** A part's main value in a few characters: "220 Ω", "100 nF", "red", "9 V battery". */
export function partValue(part: PartInstance): string {
  const p = part.props;
  switch (part.type) {
    case 'resistor':
    case 'pot':
      return formatSI(num(p.ohms), 'Ω');
    case 'capacitor':
    case 'electrolytic':
      return formatSI(num(p.farads), 'F');
    case 'inductor':
      return formatSI(num(p.henries), 'H');
    case 'battery':
      return BATTERIES[String(p.kind)]?.name ?? '';
    case 'supply':
      return `${formatSI(num(p.volts), 'V')}, up to ${formatSI(num(p.limit), 'A')}`;
    case 'display':
    case 'led':
      return (LEDS[String(p.color)]?.name ?? '').toLowerCase();
    case 'diode':
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
    case 'regulator':
      return String(p.model ?? '');
    case 'zener':
      return `${num(p.volts)} V`;
    case 'fuse':
      return `${num(p.amps)} A`;
    case 'bulb':
      return BULBS[String(p.kind)]?.name ?? '';
    case 'relay':
      return RELAYS[String(p.volts)]?.name ?? '';
    case 'switch':
      return p.on ? 'on' : 'off';
    case 'slide':
      return p.right ? 'slider right' : 'slider left';
    case 'tilt':
      return p.tilted ? 'tilted' : 'upright';
    case 'reed':
      return p.magnet ? 'magnet nearby' : 'no magnet';
    case 'solar':
    case 'phototransistor':
    case 'ldr':
      return formatSI(num(p.lux), 'lx');
    case 'tmp36':
    case 'ntc':
      return `${num(p.celsius)} °C`;
    case 'breadboard':
      return p.size === 'full' ? 'full size' : p.size === 'mini' ? 'mini' : 'half size';
    default:
      return '';
  }
}

/** A moment in the life of the circuit: "40 ms", "5.4 s", "2 min 3.5 s". */
export function timeText(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  if (tenths < 600) return formatSI(seconds, 's', 3);
  const m = Math.floor(tenths / 600);
  return `${m} min ${((tenths - m * 600) / 10).toFixed(1)} s`;
}

/** Keep numbers and their units on the same line: "390 Ω", not "390" and then "Ω". */
export const keepUnits = (text: string): string =>
  text.replace(/([\d¼½]) (?=(?:[pnµmkMG]?(?:Ω|V|A|W|F|H|J|s|Hz|lx)|°C|%)(?!\w))/g, '$1\u00a0');

/** "R1: Resistor, 220 Ω". */
export function partTitle(part: PartInstance, label: string): string {
  const def = PART_DEFS[part.type];
  const value = partValue(part);
  return `${label}: ${def?.name ?? part.type}${value ? `, ${value}` : ''}`;
}
