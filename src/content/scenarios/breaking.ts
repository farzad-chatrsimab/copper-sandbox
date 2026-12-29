/** Things that go wrong, on purpose. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import type { Scenario } from './types';

function noResistor(): Circuit {
  const b = new Bench('What the resistor is for', { battery: '9v' });
  b.across('resistor', '+5', 'a5', { ohms: 470 });
  b.across('led', 'e5', 'e6', { color: 'green' }, { id: 'safe' });
  b.across('switch', '+16', 'a16', { on: false }, { id: 'switch' });
  b.across('led', 'e16', 'e17', { color: 'red' }, { id: 'bare' });
  b.join('T6', '-').join('T17', '-');
  return b.done();
}

function fuseFirst(): Circuit {
  const b = new Bench('The fuse goes first', { battery: 'aa4', rails: true });
  b.across('fuse', 'c3', 'c8', { amps: 0.5 }, { id: 'fuse' });
  b.put('bulb', 'e14', { kind: '6v' }, { id: 'lamp' });
  b.across('switch', 'h8', 'h10', { on: false }, { id: 'short' });
  b.join('+', 'T3').join('T8', 'T14').join('T16', '-').join('T8', 'B8').join('B10', '_-');
  return b.done();
}

function wrongWayRound(): Circuit {
  const b = new Bench('The wrong way round', { battery: '9v' });
  b.put('electrolytic', 'e6', { farads: 1e-4, volts: 16 }, { id: 'right' });
  b.join('T6', '+').join('T7', '-');
  b.put('electrolytic', 'e16', { farads: 1e-4, volts: 16 }, { id: 'wrong' });
  b.across('switch', '+17', 'a17', { on: false }, { id: 'switch' });
  b.join('T16', '-');
  return b.done();
}

function coilKick(): Circuit {
  const b = new Bench('The kick of a coil', { battery: '9v', rails: true });
  b.put('relay', 'e9', { volts: '9v' }, { id: 'relay' });
  b.across('resistor', 'b15', 'b19', { ohms: 470 });
  b.across('led', 'e19', 'e20', { color: 'blue' }, { id: 'light' });
  b.put('npn', 'h16', { model: '2N3904' }, { id: 'transistor' });
  b.across('resistor', 'j17', 'j23', { ohms: 1000 });
  b.put('button', 'e23', {}, { id: 'button' });
  // The diode sits across the coil, once the switch joins it to +.
  b.across('diode', 'h9', 'h5', { model: '1N4148' }, { id: 'diode' });
  b.across('switch', 'j5', '_+5', { on: false }, { id: 'switch' });
  b.join('+', 'T9').join('T11', '+').join('B13', 'T15').join('T20', '-');
  b.join('B9', 'B18').join('B16', '_-').join('T25', '+');
  return b.done();
}

export const BREAKING: Scenario[] = [
  {
    id: 'no-resistor',
    title: 'What the resistor is for',
    blurb: 'The same LED twice: once with a resistor, once without.',
    circuit: noResistor,
    try: [
      'Switch on. The green LED has its resistor, and a long life ahead of it.',
      "Now flip the switch, which gives the red one all nine volts. Watch closely, it won't take long.",
      'Press **Why?** to read what happened.',
      'Go back in time with `,` as often as you like, and see it again at a tenth of the speed.',
    ],
    why: `An LED hardly resists. As soon as it has its 1.9 V, the current shoots up: on a bare 9 V battery to more than an amp, sixty times what is good for it. The [resistor](resistor) takes the other seven volts and holds the current at 15 mA.`,
    guide: ['led', 'resistor', 'heat'],
    moment: (lab) => lab.run(0.5).set('switch', { on: true }).run(0.01).run(0.01),
  },
  {
    id: 'fuse-first',
    title: 'The fuse goes first',
    blurb: 'A part whose whole job is to break before the others do.',
    circuit: fuseFirst,
    try: [
      "Switch on. The bulb takes 0.15 A, and the 0.5 A fuse doesn't mind.",
      'Flip the switch. It makes a [short circuit](short-circuit), straight from + to −, and the fuse is gone in a hundredth of a second.',
      'Flip the switch back, open the list of problems below the bench, and press **Replace F1**. The light is on again.',
    ],
    why: `A fuse is a thin wire that melts when too much current goes through it. Without it, the battery would push all it can through the short, and the wires and the battery itself would get hot.`,
    guide: ['fuse', 'short-circuit', 'heat'],
    moment: (lab) => lab.run(1),
  },
  {
    id: 'wrong-way-round',
    title: 'The wrong way round',
    blurb: 'Some capacitors have a + and a −, and they mean it.',
    circuit: wrongWayRound,
    try: [
      'Switch on. The left capacitor fills up in no time and is happy at nine volts.',
      'Look at the right one: its striped side, the −, is on its way to +. Flip the switch, and wait a few seconds.',
      'Press **Why?**, and then **Turn C2 round**. Now it can stay.',
    ],
    why: `What keeps the plates of an [electrolytic capacitor](electrolytic) apart is a skin of oxide, far thinner than a hair. The right voltage keeps the skin healthy. The wrong one eats it away: the capacitor conducts, heats up, and the steam finds its way out.`,
    guide: ['electrolytic', 'polarity', 'heat'],
    moment: (lab) => lab.run(0.5).set('switch', { on: true }).run(1.5),
  },
  {
    id: 'coil-kick',
    title: 'The kick of a coil',
    blurb: "A relay doesn't like to be switched off, and it lets the transistor know.",
    circuit: coilKick,
    try: [
      'Switch on and hold the button down. The transistor switches the [relay](relay), and the relay switches the light: click.',
      'Let go. For a moment the coil pushes the voltage up to 60 V. Do it again and again: the ninth time or so, the transistor has had enough.',
      'Replace the transistor and flip the switch. That puts the diode across the coil. Now press the button as often as you like.',
    ],
    why: `A coil keeps its current going, whatever it takes. Cut it off, and the voltage rises until the current finds a way: here, by force, through the transistor. The diode offers it an easy way round, back into the coil, until it has died down.`,
    guide: ['inductor', 'diode', 'relay', 'npn'],
    moment: (lab) => lab.press('button').run(0.5),
  },
];
