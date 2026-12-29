/** Instruments above the board, with their leads in the holes. */
import type { Bench } from '../../circuits/bench';
import type { Props } from '../../engine';
import { SLOT } from '../../styles/palette';
import { SIGNAL } from '../../styles/tokens';

/** An oscilloscope with channel 1 above column `x`, and what its channels look at. */
export function scopeLeads(b: Bench, x: number, props: Props, ch1: string, ch2?: string, zero = '-'): void {
  b.beside('scope', x, -4, props, { id: 'scope' });
  b.join('scope.1', ch1, SIGNAL.ch1);
  if (ch2) b.join('scope.2', ch2, SIGNAL.ch2);
  b.join('scope.gnd', zero, SLOT.INK);
}

export function meterLeads(b: Bench, x: number, props: Props, red: string, black = '-'): void {
  b.beside('meter', x, -4, props, { id: 'meter' });
  b.join('meter.v', red, SLOT.BRICK);
  b.join('meter.com', black, SLOT.INK);
}
