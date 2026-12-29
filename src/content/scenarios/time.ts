/** Capacitors, coils and what they do with time. */
import { Bench } from '../../circuits/bench';
import type { Circuit, Props } from '../../engine';
import { SLOT } from '../../styles/palette';
import { scopeLeads } from './leads';
import type { Scenario } from './types';

function takesItsTime(): Circuit {
  const b = new Bench('A capacitor takes its time', { battery: '9v' });
  b.put('slide', 'e4', { right: false }, { id: 'switch' });
  b.across('resistor', 'b5', 'b9', { ohms: 10_000 }, { id: 'resistor' });
  b.put('electrolytic', 'e13', { farads: 1e-4, volts: 16 }, { id: 'capacitor' });
  b.join('T4', '-').join('T6', '+').join('T9', 'T13').join('T14', '-');
  scopeLeads(b, 5, { time: 0.5, volts1: 5, zero1: 0, volts2: 5, zero2: -4 }, 'T5', 'T9');
  return b.done();
}

function lingers(): Circuit {
  const b = new Bench('A light that lingers', { battery: '9v' });
  b.put('button', 'e3', {}, { id: 'button' });
  b.put('electrolytic', 'e9', { farads: 1e-4, volts: 16 }, { id: 'capacitor' });
  b.across('resistor', 'h5', 'h10', { ohms: 22_000 }, { id: 'drain' });
  b.put('npn', 'c16', {}, { id: 'transistor' });
  b.across('resistor', '+22', 'a22', { ohms: 470 });
  b.across('led', 'e22', 'e23', { color: 'yellow' }, { id: 'light' });
  b.join('+', 'T3').join('T5', 'T9').join('T10', '-').join('B10', 'T17');
  b.join('T16', '-').join('T18', 'T23');
  return b.done();
}

/** A 555 at f10, wired to go on and off by itself, except for what goes between DIS and THR. */
export function astable(b: Bench, r1: number, capacitor: [type: string, props: Props]): void {
  b.put('timer', 'f10', {}, { id: 'chip' });
  b.across('resistor', '+11', 'a11', { ohms: r1 });
  const [type, props] = capacitor;
  b.put(type, 'h4', props, { id: 'capacitor' });
  b.join('T10', '+').join('B10', '_-').join('B13', '_+');
  b.join('B11', 'B4')
    .join(type === 'capacitor' ? 'B6' : 'B5', '_-')
    .join('B11', 'T12');
}

function blinks(): Circuit {
  const b = new Bench('Blinking by itself', { battery: '9v', rails: true });
  astable(b, 10_000, ['electrolytic', { farads: 1e-5, volts: 16 }]);
  b.across('resistor', 'c12', 'c16', { ohms: 47_000 }, { id: 'pace' });
  b.across('resistor', 'i12', 'i17', { ohms: 470 });
  b.across('led', 'h17', 'h18', { color: 'green' }, { id: 'light' });
  b.join('T16', 'T11').join('B18', '_-');
  return b.done();
}

function takingTurns(): Circuit {
  const b = new Bench('Taking turns', { battery: 'aa4' });
  b.put('npn', 'c8', {}, { id: 'left' });
  b.put('npn', 'c20', {}, { id: 'right' });
  b.across('resistor', '+12', 'a12', { ohms: 33_000 });
  b.across('resistor', '+17', 'a17', { ohms: 33_000 });
  b.across('resistor', '+3', 'a3', { ohms: 270 });
  b.across('led', 'e3', 'e4', { color: 'red' }, { id: 'red' });
  b.across('resistor', '+26', 'a26', { ohms: 270 });
  b.across('led', 'e26', 'e27', { color: 'green' }, { id: 'green' });
  // Each collector pushes the other's base through a capacitor.
  b.put('electrolytic', 'j10', { farads: 2.2e-5, volts: 16 }, { id: 'c1' });
  b.put('electrolytic', 'j22', { farads: 2.2e-5, volts: 16 }, { id: 'c2' });
  b.join('T8', '-').join('T20', '-').join('T4', 'T10').join('T27', 'T22');
  b.join('T10', 'B10').join('T22', 'B22').join('B11', 'T17').join('B23', 'T12');
  b.join('T12', 'T9').join('T17', 'T21');
  return b.done();
}

function ringing(): Circuit {
  const b = new Bench('It keeps ringing', { battery: '9v' });
  b.put('button', 'e3', {}, { id: 'button' });
  b.across('resistor', 'b5', 'b9', { ohms: 100, watts: 1 });
  b.across('capacitor', 'd9', 'd13', { farads: 1e-6 }, { id: 'capacitor' });
  b.across('inductor', 'h9', 'h13', { henries: 0.01 }, { id: 'coil' });
  b.join('+', 'T3').join('T9', 'B9').join('B13', 'T13').join('T13', '-');
  scopeLeads(b, 9, { time: 5e-4, volts1: 5, zero1: 0, level: 0.5, slope: 'down', mode: 'normal' }, 'T9');
  b.note(15, 10, 'Slow the speed down to 1/1,000 before you let go of the button.', 15, 5, SLOT.AMBER);
  return b.done();
}

export const TIME: Scenario[] = [
  {
    id: 'takes-its-time',
    title: 'A capacitor takes its time',
    blurb: 'Flip the switch and watch a capacitor fill up, on the screen of an oscilloscope.',
    circuit: takesItsTime,
    try: [
      'Switch on, then click the slide switch. The violet line climbs, quickly at first and then ever more slowly.',
      'After one second it is at 63 %, after three at 95 %.',
      'Click the switch back. It empties in just the same way.',
      'Make the resistor 22 kΩ. Now everything takes about twice as long.',
    ],
    why: `The resistor limits how quickly charge can flow in. The fuller the [capacitor](capacitor), the less push is left, so it slows down. Ohms times farads is the time to get to 63 %: 10 kΩ × 100 µF make one second.`,
    guide: ['rc', 'electrolytic', 'scope'],
    moment: (lab) =>
      lab.run(1).set('switch', { right: true }).run(3).set('switch', { right: false }).run(1.4),
  },
  {
    id: 'lingers',
    title: 'A light that lingers',
    blurb: 'Let go of the button, and the light stays on for a while.',
    circuit: lingers,
    try: [
      'Switch on, press the button and let go. The light stays for about three seconds, and then slowly fades.',
      'Point at the wires. The LED takes 15 mA, but the capacitor gives less than half a milliamp: the [transistor](switching) does the rest.',
      'Put a 1000 µF capacitor in: it lasts ten times as long.',
    ],
    why: `The button fills the capacitor at once. Afterwards it can only empty through the 22 kΩ resistor into the transistor's base, and as long as anything flows there, the transistor lets many times as much through for the LED.`,
    guide: ['rc', 'npn', 'switching', 'button'],
    moment: (lab) => lab.press('button').run(0.3).press('button', false).run(1),
  },
  {
    id: 'blinks',
    title: 'Blinking by itself',
    blurb: 'A 555 timer, a capacitor and two resistors are all it takes.',
    circuit: blinks,
    try: [
      'Switch on. The LED blinks about 14 times in ten seconds.',
      'Change the 47 kΩ resistor to 10 kΩ, and it gets hectic. With 220 kΩ it takes three seconds for each blink.',
      "Select the chip and press `I` to look inside. Two comparators watch the capacitor go up and down between one third and two thirds of the battery's voltage.",
    ],
    why: `The capacitor fills through both resistors. At two thirds of the voltage the [555](timer) opens a drain, and the capacitor empties through the 47 kΩ. At one third the drain closes, and it all starts again.`,
    guide: ['timer', 'rc', 'oscillator'],
    moment: (lab) => lab.until((l) => l.light('light') > 0.9),
  },
  {
    id: 'taking-turns',
    title: 'Taking turns',
    blurb: 'Two transistors that switch each other off, for ever.',
    circuit: takingTurns,
    try: [
      'Switch on and watch them pass the light to and fro.',
      'Change one of the 22 µF capacitors to 100 µF. Now one light stays on much longer than the other.',
      'Make both of them 1 µF, and you only see a flicker.',
    ],
    why: `When one transistor switches on, it pulls down one side of its capacitor. The other side goes along, to below zero, and holds the other transistor off until the 33 kΩ resistor has filled it up again. Then they swap parts.`,
    guide: ['oscillator', 'npn', 'electrolytic', 'feedback'],
    moment: (lab) => lab.run(1.2),
  },
  {
    id: 'ringing',
    title: 'It keeps ringing',
    blurb: 'A coil and a capacitor pass the same energy to and fro.',
    circuit: ringing,
    try: [
      'Switch on, hold the button down, and let go. The scope catches what happens next: a wave that dies away.',
      'Set the speed to 1/1,000, and do it again. Now you can watch the current swing.',
      'Make the capacitor four times as big (4 µF). It rings half as fast.',
    ],
    why: `The capacitor empties into the [coil](inductor), the coil keeps the current going and fills the capacitor the other way round, and back it goes, 1600 times a second. The wire of the coil warms up a little each time, and so it fades. A pair like this can pick one radio station out of all of them.`,
    guide: ['inductor', 'capacitor', 'oscillator', 'scope'],
    moment: (lab) => lab.press('button').run(0.1).press('button', false).run(0.006),
  },
];
