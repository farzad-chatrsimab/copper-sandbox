/** Numbers the way the texts write them: "15 mA", "−3.2 V". */
import { formatSI } from '../engine';

/** What leaks through things that are off counts as nothing. */
const shown = (x: number, least: number, unit: string): string =>
  formatSI(Math.abs(x) < least ? 0 : Math.abs(x), unit).replace('-', '−');

export const A = (amps: number): string => shown(amps, 1e-6, 'A');
export const V = (volts: number): string => (volts < -1e-3 ? '−' : '') + shown(volts, 1e-3, 'V');
export const W = (watts: number): string => shown(watts, 1e-6, 'W');
export const R = (ohms: number): string => shown(ohms, 1e-3, 'Ω');
