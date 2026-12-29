/** First steps: closed loops, resistors, and what series and parallel do. */
import { Bench } from '../../circuits/bench';
import { firstCircuit } from '../../circuits/starters';
import type { Circuit } from '../../engine';
import { SLOT } from '../../styles/palette';
import type { Scenario } from './types';

function twoInARow(): Circuit {
  const b = new Bench('Two lights in a row', { battery: '9v' });
  b.across('resistor', '+5', 'a5', { ohms: 330 });
  b.across('led', 'e5', 'e6', { color: 'red' });
  b.across('led', 'e12', 'e13', { color: 'red' });
  b.join('T6', 'T12').join('T13', '-');
  return b.done();
}

function sideBySide(): Circuit {
  const b = new Bench('Each light its own way', { battery: '9v' });
  for (const [at, color, ohms] of [
    [5, 'red', 470],
    [11, 'green', 470],
    [17, 'blue', 390],
  ] as const) {
    b.across('resistor', `+${at}`, `a${at}`, { ohms });
    b.across('led', `e${at}`, `e${at + 1}`, { color });
    b.join(`T${at + 1}`, '-');
  }
  // All of the current goes through this wire.
  b.beside('clamp', 0, -2, {}, { id: 'all' });
  return b.done();
}

function stairs(): Circuit {
  const b = new Bench('The light on the stairs', { battery: 'aa4' });
  b.put('slide', 'e5', {}, { id: 'down' });
  b.put('slide', 'e14', { right: true }, { id: 'up' });
  b.put('bulb', 'e22', { kind: '6v' }, { id: 'lamp' });
  b.join('+', 'T6').join('T5', 'T14').join('T7', 'T16').join('T15', 'T22').join('T24', '-');
  return b.done();
}

function dimmer(): Circuit {
  const b = new Bench('A knob for the light', { battery: '9v' });
  b.put('pot', 'e5', { ohms: 10_000, turn: 0.7 }, { id: 'knob' });
  b.across('resistor', 'b10', 'b14', { ohms: 330 });
  b.across('led', 'e14', 'e15', { color: 'yellow' }, { id: 'light' });
  b.join('T5', '-').join('T7', '+').join('T6', 'T10').join('T15', '-');
  return b.done();
}

function divider(): Circuit {
  const b = new Bench('Splitting a voltage', { battery: '9v', rails: true });
  b.across('resistor', '_+4', 'i4', { ohms: 10_000 }, { id: 'upper' });
  b.across('resistor', 'h4', 'h8', { ohms: 10_000 }, { id: 'lower' });
  b.put('flag', 'f4', {}, { id: 'half' });
  b.put('pot', 'e14', { ohms: 10_000, turn: 0.25 }, { id: 'knob' });
  b.beside('meter', 24, -4, { dial: 'vdc' }, { id: 'meter' });
  b.join('B8', '_-').join('T16', '+').join('T14', '-');
  b.join('meter.v', 'T15', SLOT.BRICK).join('meter.com', '-', SLOT.INK);
  return b.done();
}

function aboveAndBelow(): Circuit {
  const b = new Bench('Above and below zero', { battery: '9v' });
  // Upper rails +9 V and 0 V, where the two batteries meet; the lower blue rail is at −9 V.
  b.beside('battery', -2, 13, { kind: '9v' }, { id: 'W' });
  b.beside('ground', -4, 7, {}, { id: 'zero' });
  b.join('W.+', '-').join('W.-', '_-').join('zero.g', 'W.+', SLOT.INK);
  b.put('pot', 'e8', { ohms: 10_000, turn: 0.95 }, { id: 'knob' });
  b.across('resistor', 'f9', 'f13', { ohms: 330 });
  b.put('flag', 'j9', {}, { id: 'wiper' });
  b.across('led', 'e16', 'e17', { color: 'red' }, { id: 'above' });
  b.across('led', 'e22', 'e23', { color: 'blue' }, { id: 'below' });
  b.join('T8', '_-').join('T10', '+').join('T9', 'B9').join('B13', 'T16');
  b.join('T16', 'T23').join('T17', '-').join('T22', '-');
  return b.done();
}

function mixing(): Circuit {
  const b = new Bench('Mixing colours', { battery: '9v' });
  for (const [at, turn, id] of [
    [3, 0.3, 'blue'],
    [9, 0.6, 'green'],
    [15, 1, 'red'],
  ] as const) {
    b.put('pot', `e${at}`, { ohms: 10_000, turn }, { id });
    b.across('resistor', `+${at + 1}`, `a${at + 1}`, { ohms: 390 });
  }
  b.put('rgb', 'e23', {}, { id: 'light' });
  b.join('T24', '-').join('T17', 'T23').join('T11', 'T25').join('T5', 'T26');
  return b.done();
}

export const BASICS: Scenario[] = [
  {
    id: 'first-light',
    title: 'First light',
    blurb: 'A battery, a resistor and an LED: the smallest circuit that shines.',
    circuit: firstCircuit,
    try: [
      'Switch the power on: the round button above the bench, or `P`. The dots are the current going round.',
      'Point at the LED, at the resistor, at a wire. The numbers tell you how many volts and amps there are.',
      "Press **What's happening?** below the bench, and read in words what goes on.",
      'Click the resistor and change its 470 Ω to 1 kΩ: half the current, and less light.',
      'Pull one end of a wire out of its hole. The loop is open, and everything stops at once.',
    ],
    why: `Current only flows [in a loop](circuit): out of the battery's +, through the resistor and the LED, and back in at its −. This LED keeps about 1.9 V for itself. The other 7.1 V push the current through the resistor, and 470 Ω let 15 mA through.`,
    guide: ['circuit', 'led', 'resistor', 'ohms-law'],
  },
  {
    id: 'two-in-a-row',
    title: 'Two lights in a row',
    blurb: 'One path, one current: two LEDs that share everything, bad luck included.',
    circuit: twoInARow,
    try: [
      'Switch on and point at one LED, then at the other. The same 16 mA go through both.',
      'Take one out: select it and press `Delete`. Both are dark now, for there was only one path. `Ctrl+Z` brings it back.',
      'Make the second one blue. It wants more volts, so less is left for the resistor, and *both* get dimmer.',
      'Put in a third, a fourth and a fifth. When do nine volts run out?',
    ],
    why: `Parts [in a row](series) carry the same current and divide the volts among them. Each red LED takes about 1.9 V. What is left over sets the current: 5.2 V across 330 Ω make 16 mA.`,
    guide: ['series', 'led', 'voltage'],
  },
  {
    id: 'side-by-side',
    title: 'Each light its own way',
    blurb: 'Three LEDs side by side, each with a path and a resistor of its own.',
    circuit: sideBySide,
    try: [
      'Switch on and read the clamp around the red wire. It counts the current of all three: about 45 mA.',
      "Take one LED out. The others don't notice, and the clamp shows 15 mA less.",
      'Point at the LEDs. Each takes the volts it needs: about 1.9 for red, 2.1 for green and 3 for blue.',
    ],
    why: `[Side by side](parallel), every branch gets the full nine volts, and the currents add up. The lamps in a house are wired like this too, so you can switch one off and keep the others.`,
    guide: ['parallel', 'current', 'clamp'],
  },
  {
    id: 'stairs',
    title: 'The light on the stairs',
    blurb: 'Two switches and one bulb, and either of them turns it on or off.',
    circuit: stairs,
    try: [
      'Switch on, then click the two slide switches in any order you like. Each click changes the light.',
      'With the bulb on, follow the dots: they take one of the two wires between the switches.',
      'Look at it as a schematic (`2`). There the two wires are easy to see.',
    ],
    why: `Each switch picks one of the two wires. When both pick the same one, the loop is closed. Electricians call this two-way switching.`,
    guide: ['slide', 'bulb', 'circuit'],
    moment: (lab) => lab.set('down', { right: true }).run(1),
  },
  {
    id: 'dimmer',
    title: 'A knob for the light',
    blurb: 'A potentiometer gives any voltage you like between nothing and nine volts.',
    circuit: dimmer,
    try: [
      'Switch on and drag up and down on the knob.',
      'Now go up slowly from zero. Nothing happens until the knob gives almost 2 V: an LED needs its volts before it lets anything through.',
      'Turn it all the way up and point at the LED. The 330 Ω resistor keeps it at 21 mA.',
    ],
    why: `Inside a [potentiometer](pot) is a strip of resistance with a slider on it. Its ends are at + and −, so the slider finds every voltage in between.`,
    guide: ['pot', 'divider', 'led'],
    moment: (lab) => lab.set('knob', { turn: 0.9 }).run(0.5),
  },
  {
    id: 'divider',
    title: 'Splitting a voltage',
    blurb: 'Two resistors between + and −, and what is left in the middle.',
    circuit: divider,
    try: [
      'Switch on. The two resistors on the left are equal, so the flag between them says 4.5 V: half of nine.',
      'Change the lower one to 20 kΩ. Now it keeps two thirds, 6 V. With 1 kΩ it keeps only 0.8 V.',
      'The knob is the same thing with a slider. Turn it and watch the meter go from 0 to 9 V.',
    ],
    why: `The same current goes through both, so each takes volts to match its ohms. Put a sensor in the place of one of them, and the voltage in the middle tells you about light or warmth. That is what [the night light](scenario:night-light) does.`,
    guide: ['divider', 'ohms-law', 'meter', 'flag'],
  },
  {
    id: 'mixing',
    title: 'Mixing colours',
    blurb: 'Three lights in one LED, and a knob for each.',
    circuit: mixing,
    try: [
      'Switch on and turn the knobs, from left to right: blue, green and red.',
      'Turn blue all the way down and the other two up: red and green make yellow.',
      'Now all three up: white.',
    ],
    why: `Your eyes have three kinds of colour sensors, so three lights are enough to show you nearly any colour. The screen you are looking at does the same, millions of times over.`,
    guide: ['rgb', 'pot', 'parallel'],
  },
  {
    id: 'above-and-below',
    title: 'Above and below zero',
    blurb: 'Two batteries, with zero volts in the middle.',
    circuit: aboveAndBelow,
    try: [
      'Switch on. The knob is nearly all the way up, so the flag is well above zero, and the red LED shines.',
      'Turn the knob down slowly. Red fades, for a while there is no light at all, and then blue comes on: the flag has gone below zero.',
      'Look at the charges (`3`). Height stands for volts there: one battery lifts, the other one digs.',
    ],
    why: `A voltage is always a [difference between two places](voltage), so zero is wherever you say it is. Here it is where the batteries meet, and the [ground](ground) symbol marks it.`,
    guide: ['voltage', 'ground', 'battery', 'polarity'],
    moment: (lab) => lab.set('knob', { turn: 0.02 }).run(0.5),
  },
];
