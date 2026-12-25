/** Short plain-language descriptions of parts, shared by tooltips, the inspector and lists. */
import { formatSI, meterDisplay, PART_DEFS, type PartInstance } from '../engine';
import { BATTERIES, BULBS, DIALS, LEDS, RELAYS } from '../engine/parts/models';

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
    case 'meter':
      return DIALS.find((d) => d.key === p.dial)?.short ?? '';
    case 'scope':
      return `${formatSI(num(p.time, 0.1), 's')} a square`;
    case 'generator':
      return `${String(p.wave)}, ${formatSI(num(p.hz, 1), 'Hz')}, ${formatSI(num(p.vpp), 'V')}`;
    case 'breadboard':
      return p.size === 'full' ? 'full size' : p.size === 'mini' ? 'mini' : 'half size';
    default:
      return '';
  }
}

/** What to do with a multimeter for each setting of its dial. */
const MEASURE: Record<string, string> = {
  off: 'Turn the dial to what you want to measure.',
  vdc: 'Put its leads on both sides of a part, or across the battery.',
  vac: 'Put its leads on both sides of something that goes up and down, like a function generator.',
  ohm: 'Put its leads on both ends of a part that has no power on it.',
  diode: 'Red lead on the anode, black lead on the cathode (the striped end).',
  beep: 'It beeps when its leads are joined by metal: good for finding a wire that is not where it should be.',
  ma: 'Open the circuit in one place and put the meter in the gap, so the current goes through it.',
  a: 'Red lead in the 10 A jack. Put the meter in the way, so the current goes through it.',
};

/** What the number on a multimeter means, in a sentence. */
export function meterSays(
  dial: string,
  readouts: Record<string, number> | null,
  /** Its fuse has blown; something else puts a voltage on what it is testing. */
  trouble: { blown?: boolean; live?: boolean } = {},
): string {
  const how = MEASURE[dial] ?? '';
  if (!readouts || dial === 'off') return how;
  const x = readouts.reading ?? NaN;
  const { text, unit } = meterDisplay(dial, readouts);
  const shown = `${text.replace('-', '')} ${unit}`;
  const over = text === 'OL';
  if (trouble.live && (dial === 'ohm' || dial === 'diode' || dial === 'beep'))
    return 'Something else puts a voltage on this, so the number means nothing. Take the power off first.';
  switch (dial) {
    case 'vdc':
      if (Number(text) === 0) return `No voltage between its leads. ${how}`;
      return `The red lead is ${shown} ${x < 0 ? 'below' : 'above'} the black one.`;
    case 'vac':
      if (Number(text) === 0) return `Nothing between its leads goes up and down. ${how}`;
      return `As strong as ${shown} of steady voltage would be (its RMS value). The peaks are higher.`;
    case 'ohm':
      if (over) return 'OL: more than it can measure. There is no way through, or its leads touch nothing.';
      return `${shown} between its leads.`;
    case 'diode':
      if (over)
        return 'OL: no current gets through this way. Swap the leads: a good diode lets it through one way only.';
      return `The diode lets current through and takes ${shown} for it. ${x < 0.05 ? 'That is next to nothing: a short.' : ''}`.trim();
    case 'beep':
      return readouts.beep
        ? 'Joined: there is a way through.'
        : 'Not joined: nothing but metal makes it beep.';
    case 'ma':
      if (trouble.blown)
        return 'Its fuse has blown, so no current gets through this side. Replace it, or use the 10 A jack.';
      if (Number(text) === 0) return `No current goes through it. ${how}`;
      return over
        ? 'OL: too much for this setting. Use the 10 A jack.'
        : `${shown} ${x < 0 ? 'come in at the black lead and go out at the red one' : 'come in at the red lead and go out at the black one'}.`;
    case 'a':
      if (Number(text) === 0) return `No current goes through it. ${how}`;
      return over
        ? 'OL: more than the 20 A it can show.'
        : `${shown} ${x < 0 ? 'come in at the black lead and go out at the red one' : 'come in at the red lead and go out at the black one'}.`;
    default:
      return how;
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
