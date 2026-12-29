/** Yes and no: gates out of transistors, one bit of memory, and digits. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import type { Scenario } from './types';

/** An input: a slide switch that gives + or −. Its middle leg is in column 4. */
export function input(b: Bench, name: 'A' | 'B'): void {
  const [row, half, rail] = name === 'A' ? ['e', 'T', ''] : ['h', 'B', '_'];
  b.put('slide', `${row}3`, {}, { id: name, label: name });
  b.join(`${half}3`, `${rail}-`).join(`${half}5`, `${rail}+`);
}

/** The same with 10 kΩ behind it, for the base of a bipolar transistor. It ends in column 8. */
export function baseInput(b: Bench, name: 'A' | 'B'): void {
  input(b, name);
  const row = name === 'A' ? 'b' : 'i';
  b.across('resistor', `${row}4`, `${row}8`, { ohms: 10_000 });
}

/** An output, in this column: a light from there to −. */
export function output(b: Bench, x: number, name = 'OUT', half: 'T' | 'B' = 'T'): void {
  const [bent, light, rail] = half === 'T' ? ['b', 'e', '-'] : ['i', 'g', '_-'];
  b.across('resistor', `${bent}${x}`, `${bent}${x + 4}`, { ohms: 1000 });
  b.across('led', `${light}${x + 4}`, `${light}${x + 5}`, { color: 'green' }, { id: name, label: name });
  b.join(`${half}${x + 5}`, rail);
}

function notGate(): Circuit {
  const b = new Bench('NOT: the other way round', { battery: '9v' });
  baseInput(b, 'A');
  b.put('npn', 'c12', {}, { id: 'transistor' });
  b.across('resistor', '+17', 'a17', { ohms: 470 }, { id: 'pullup' });
  b.join('T8', 'T13').join('T12', '-').join('T14', 'T17');
  output(b, 17);
  return b.done();
}

export function nandGate(): Circuit {
  const b = new Bench('NAND: not both', { battery: '9v', rails: true });
  baseInput(b, 'A');
  baseInput(b, 'B');
  b.put('npn', 'c12', {}, { id: 'lower' });
  b.put('npn', 'c18', {}, { id: 'upper' });
  b.across('resistor', '+22', 'a22', { ohms: 470 }, { id: 'pullup' });
  b.join('T12', '-').join('T14', 'T18').join('T8', 'T19').join('B8', 'T13').join('T20', 'T22');
  output(b, 22);
  return b.done();
}

export function norGate(): Circuit {
  const b = new Bench('NOR: neither', { battery: '9v', rails: true });
  baseInput(b, 'A');
  baseInput(b, 'B');
  b.put('npn', 'c12', {}, { id: 'left' });
  b.put('npn', 'c18', {}, { id: 'right' });
  b.across('resistor', '+22', 'a22', { ohms: 470 }, { id: 'pullup' });
  b.join('T12', '-').join('T18', '-').join('T14', 'T20').join('T20', 'T22');
  b.join('T8', 'T13').join('B8', 'T19');
  output(b, 22);
  return b.done();
}

function cmosNand(): Circuit {
  const b = new Bench('NAND, the way chips do it', { battery: '9v', rails: true });
  input(b, 'A');
  input(b, 'B');
  // Two that pull up, side by side; two that pull down, one after the other.
  b.put('pmos', 'c9', {}, { id: 'upA' });
  b.put('pmos', 'c16', {}, { id: 'upB' });
  b.put('nmos', 'j9', {}, { id: 'downA' });
  b.put('nmos', 'j16', {}, { id: 'downB' });
  b.join('T10', 'B10').join('T17', 'B17').join('T4', 'T10').join('B4', 'B17');
  b.join('T11', '+').join('T18', '+').join('T9', 'T16');
  b.join('B9', '_-').join('B11', 'B16').join('B18', 'T16').join('T16', 'T21');
  output(b, 21);
  return b.done();
}

function latch(): Circuit {
  const b = new Bench('One bit of memory', { battery: '9v' });
  b.put('npn', 'c10', {}, { id: 'q1' });
  b.put('npn', 'c20', {}, { id: 'q2' });
  b.across('resistor', '+5', 'a5', { ohms: 1000 });
  b.across('led', 'e5', 'e6', { color: 'red' }, { id: 'red' });
  b.across('resistor', '+26', 'a26', { ohms: 1000 });
  b.across('led', 'e26', 'e27', { color: 'green' }, { id: 'green' });
  // Each transistor holds the other one's base down.
  b.across('resistor', 'h12', 'h16', { ohms: 47_000 });
  b.across('resistor', 'j22', 'j18', { ohms: 47_000 });
  b.put('button', 'e1', {}, { id: 'one' });
  b.put('button', 'e28', {}, { id: 'other' });
  // Holds this side down for a moment at power on, so that it always starts the same way.
  b.across('capacitor', 'h28', 'h30', { farads: 1e-7 });
  b.join('T10', '-').join('T20', '-');
  b.join('T6', 'T12').join('T27', 'T22');
  b.join('T12', 'B12').join('T22', 'B22').join('B16', 'T21').join('B18', 'T11');
  b.join('T1', '-').join('T3', 'T6').join('T30', '-').join('T28', 'T27');
  return b.done();
}

function digits(): Circuit {
  const b = new Bench('Numbers made of light', { battery: 'aa4', rails: true });
  b.put('display', 'g15', {}, { id: 'display' });
  // Upper legs: g f – a b. Lower legs: e d – c dp.
  b.across('resistor', '+20', 'a20', { ohms: 330 });
  b.join('T19', 'T20');
  b.across('resistor', '_+18', 'i18', { ohms: 330 });
  b.across('resistor', 'b18', 'b23', { ohms: 330 });
  b.across('switch', '+23', 'a23', { on: false }, { id: 'seven', label: '7' });
  b.across('resistor', 'b15', 'b11', { ohms: 330 });
  b.across('resistor', 'j16', 'j11', { ohms: 330 });
  b.across('switch', '+11', 'a11', { on: false }, { id: 'three', label: '3' });
  b.across('resistor', 'd8', 'd4', { ohms: 330 });
  b.across('switch', '+4', 'a4', { on: false }, { id: 'nine', label: '9' });
  b.across('resistor', 'h15', 'h8', { ohms: 330 });
  b.across('switch', '_+8', 'j8', { on: false }, { id: 'eight', label: '8' });
  b.join('T11', 'B11').join('B17', '_-').join('T16', 'T8');
  return b.done();
}

export const LOGIC: Scenario[] = [
  {
    id: 'not',
    title: 'NOT: the other way round',
    blurb: 'One transistor that always disagrees.',
    circuit: notGate,
    try: [
      'Switch on. The input A is at −, a *no*, and the light is on.',
      'Click the switch over to +, a *yes*. The light goes out.',
      'Point at the wire to the light, with A on one side and then on the other: 6.7 V, or next to nothing.',
    ],
    why: `Without current at its base, the transistor is closed, and the 470 Ω resistor pulls the output up. With current it opens and pulls the output down to 0 V. Volts in, none out; none in, volts out. This is the smallest [logic gate](logic).`,
    guide: ['logic', 'switching', 'npn'],
  },
  {
    id: 'nand',
    title: 'NAND: not both',
    blurb: 'Two transistors in a row. The light goes out only if both say yes.',
    circuit: nandGate,
    try: [
      'Switch on and click through all four ways to set A and B.',
      'Only with both at + is the light off, for only then is there a way down through both transistors.',
      'Think of a NOT gate made from this one. (What if A and B were joined?)',
    ],
    why: `The two transistors stand [in series](series) between the output and −, so both must open to pull it down. NAND is a famous gate: out of nothing but NANDs you can build all the others, and a whole computer.`,
    guide: ['logic', 'series', 'npn'],
  },
  {
    id: 'nor',
    title: 'NOR: neither',
    blurb: 'Two transistors side by side. Each of them can put the light out.',
    circuit: norGate,
    try: [
      'Switch on and click through all four ways to set A and B.',
      'The light is on only if *neither* of them is at +.',
      'Compare it with [NAND](scenario:nand). The parts are the same, only two wires go somewhere else.',
    ],
    why: `Here the two transistors stand [side by side](parallel), so each has its own way to pull the output down. The computer that guided the Apollo flights to the Moon was built out of NOR gates, thousands of them.`,
    guide: ['logic', 'parallel', 'npn'],
  },
  {
    id: 'cmos-nand',
    title: 'NAND, the way chips do it',
    blurb: 'Four MOSFETs: two to pull up, two to pull down, and nothing wasted.',
    circuit: cmosNand,
    try: [
      'Switch on and click through all four ways. It says the same as the [other NAND](scenario:nand).',
      "Take the light away and look at the battery's wire. Hardly anything flows, whatever A and B are.",
      'Look at it as a schematic (`2`). The two P-channel ones stand side by side, the two N-channel ones in a row.',
    ],
    why: `Whenever the upper pair pulls up, the lower pair is closed, and the other way round. So there is never a way straight from + to −, and it needs power only while it changes its mind. That is [CMOS](cmos), and it is how billions of transistors fit in a phone without setting it on fire.`,
    guide: ['cmos', 'nmos', 'pmos', 'logic'],
  },
  {
    id: 'latch',
    title: 'One bit of memory',
    blurb: 'Two transistors that remember which button was pressed last.',
    circuit: latch,
    try: [
      'Switch on. The green light is on.',
      'Press the button on the left, and let go. Red is on, and stays on.',
      'Press the one on the right. The circuit knows what happened last: that is one [bit of memory](memory).',
      'Look closely at the light that is *off*: it glows a little. That is the current which keeps the other transistor open.',
    ],
    why: `Each transistor gets its base current through the other one's light. When the left one is open, it takes that current away from the right one, which closes and so lets the left one have all it needs. Either way round, it holds itself. (The small capacitor only makes sure that it always starts with green.)`,
    guide: ['memory', 'feedback', 'npn'],
    moment: (lab) => lab.press('one').run(0.1).press('one', false).run(0.1),
  },
  {
    id: 'digits',
    title: 'Numbers made of light',
    blurb: 'Seven bars that can show any number, and four switches.',
    circuit: digits,
    try: [
      'Switch on: 1.',
      'Flip the switches called 7, 3, 9 and 8, one after the other. Each of them adds a bar or two.',
      'What would you have to change to show a 4? And a 2?',
    ],
    why: `Each bar of the [display](display) is an LED of its own, and they share one leg to −. Seven of them are enough for ten digits. In a clock, a chip decides which ones to light.`,
    guide: ['display', 'led', 'parallel', 'logic'],
    moment: (lab) => lab.set('seven', { on: true }).set('three', { on: true }).run(0.2),
  },
];
