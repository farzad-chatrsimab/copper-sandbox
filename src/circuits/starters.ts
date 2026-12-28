/**
 * Ready-made benches the start menu opens: the first circuit (a battery, a resistor and an
 * LED on a breadboard) and an empty bench (just a breadboard and a battery).
 */
import { CircuitBuilder, type Circuit } from '../engine';
import { SLOT } from '../styles/palette';

/** A half breadboard at (0, 0) and a 9 V battery off to its left, leads not yet connected. */
function bench(name: string): { b: CircuitBuilder; bat: string } {
  const b = new CircuitBuilder(name);
  b.part('breadboard', 0, 0, { size: 'half' });
  const bat = b.part('battery', -2, -2, { kind: '9v' });
  return { b, bat };
}

/**
 * First light: + rail → 470 Ω resistor → red LED → − rail. The resistor stands over the
 * − rail from hole top+4 down into a5; the LED sits in e5 (long leg) and e6, and a short
 * jumper takes column 6 back to the − rail.
 */
export function firstCircuit(): Circuit {
  const { b, bat } = bench('First light');
  b.wire(b.leg(bat, '+'), [2, 0], SLOT.BRICK, [[2, -2]]);
  b.wire(b.leg(bat, '-'), [2, 1], SLOT.SKY);
  b.part('resistor', 5, 0, { ohms: 470, span: 3 }, { rot: 1 });
  b.part('led', 5, 7, { color: 'red' });
  b.wire([6, 3], [6, 1], SLOT.SKY);
  b.note(
    0,
    19,
    'First light! Current leaves the battery at +, flows through the resistor and the LED, and comes back to −. Point at a hole to see which other holes it is joined to underneath.',
    24,
    8,
  );
  return b.circuit;
}

/** A breadboard and a battery, nothing wired yet. */
export function emptyBench(): Circuit {
  return bench('My circuit').b.circuit;
}
