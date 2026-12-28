/** Transistors and op-amps: something small moves something big. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import { scopeLeads } from './leads';
import type { Scenario } from './types';

function oppositeTwins(): Circuit {
  const b = new Bench('Opposite twins', { battery: '9v' });
  b.put('slide', 'e3', {}, { id: 'switch' });
  b.across('resistor', 'b4', 'b8', { ohms: 10_000 });
  b.across('resistor', 'h4', 'h8', { ohms: 10_000 });
  b.put('npn', 'c11', {}, { id: 'npn' });
  b.put('pnp', 'c21', {}, { id: 'pnp' });
  b.across('resistor', '+16', 'a16', { ohms: 470 });
  b.across('led', 'e16', 'e17', { color: 'red' }, { id: 'red' });
  b.across('resistor', 'e23', 'e27', { ohms: 470 });
  b.across('led', 'd27', 'd28', { color: 'green' }, { id: 'green' });
  b.join('T3', '-').join('T5', '+').join('T8', 'T12').join('T11', '-').join('T13', 'T17');
  b.join('T4', 'B4').join('B8', 'T22').join('T21', '+').join('T28', '-');
  return b.done();
}

function timesEleven(): Circuit {
  const b = new Bench('Eleven times bigger', { battery: '9v', rails: true });
  b.put('opamp', 'f12', {}, { id: 'chip' });
  b.across('resistor', 'h13', 'h9', { ohms: 10_000 }, { id: 'feedback' });
  b.across('resistor', 'i13', 'i17', { ohms: 1000 }, { id: 'ground' });
  b.beside('generator', -2, 10, { wave: 'sine', hz: 100, vpp: 0.3, offset: 0.3 }, { id: 'signal' });
  b.join('T12', '+').join('B15', '_-').join('B9', 'B12').join('B17', '_-');
  b.join('signal.+', 'B14').join('signal.-', '_-');
  scopeLeads(b, 16, { time: 5e-3, volts1: 0.2, zero1: 0, volts2: 2, zero2: -4, level: 0.3 }, 'B14', 'B12');
  return b.done();
}

function oneTransistor(): Circuit {
  const b = new Bench('Bigger with one transistor', { battery: '9v', rails: true });
  b.put('npn', 'c13', {}, { id: 'transistor' });
  b.across('resistor', '+9', 'a9', { ohms: 47_000 });
  b.across('resistor', 'b9', 'b5', { ohms: 10_000 });
  b.across('resistor', '+18', 'a18', { ohms: 4700 }, { id: 'collector' });
  b.across('resistor', 'h13', 'h17', { ohms: 1000 }, { id: 'emitter' });
  b.put('electrolytic', 'j9', { farads: 1e-5, volts: 16 }, { id: 'in' });
  b.beside('generator', -2, 10, { wave: 'sine', hz: 100, vpp: 0.6 }, { id: 'signal' });
  b.join('T5', '-').join('T9', 'T14').join('T15', 'T18').join('T13', 'B13').join('B17', '_-');
  b.join('B9', 'T9').join('signal.+', 'B10').join('signal.-', '_-');
  scopeLeads(b, 20, { time: 5e-3, volts1: 0.5, zero1: 2, volts2: 1, zero2: -7, level: 0 }, 'B10', 'T18');
  return b.done();
}

export const AMPLIFYING: Scenario[] = [
  {
    id: 'opposite-twins',
    title: 'Opposite twins',
    blurb: 'An NPN transistor, a PNP transistor, and one switch for both.',
    circuit: oppositeTwins,
    try: [
      "Switch on. The slide switch is at −, and the green LED shines: that is the PNP's.",
      "Click the switch over to +. Now it is the other one's turn.",
      'Point at the two base resistors. In one of them the current goes in, in the other it comes out.',
    ],
    why: `An [NPN](npn) switches on when its base goes up, a [PNP](pnp) when its base goes down. In every other way they are alike. Chips are full of such pairs: one to pull up, one to pull down.`,
    guide: ['npn', 'pnp', 'switching'],
  },
  {
    id: 'times-eleven',
    title: 'Eleven times bigger',
    blurb: 'An op-amp, and two resistors that tell it how much.',
    circuit: timesEleven,
    try: [
      'Switch on. Yellow is what goes in, violet is what comes out. Mind the scale: a square is 0.2 V for yellow and 2 V for violet.',
      "Change the 10 kΩ resistor to 22 kΩ: 23 times bigger, or it would be. The tops are cut off at 7.5 V, for the chip can't get closer to its + supply.",
      'Put the 10 kΩ back and change the 1 kΩ to 10 kΩ. Now it only doubles.',
    ],
    why: `An [op-amp](opamp) does whatever it takes to make its two inputs equal. The resistors show it only one eleventh of its own output, so it has to make the output eleven times the input.
    
> 1 + 10 kΩ ÷ 1 kΩ = 11`,
    guide: ['opamp', 'feedback', 'amplifying', 'generator'],
    moment: (lab) => lab.run(0.08),
  },
  {
    id: 'one-transistor',
    title: 'Bigger with one transistor',
    blurb: 'The oldest trick in the book: a wave goes in, a bigger one comes out, upside down.',
    circuit: oneTransistor,
    try: [
      'Switch on. Yellow goes in, violet comes out: about four and a half times bigger, and upside down.',
      'Turn the generator up to 3 V. Now the wave hits the ceiling and the floor, and gets flat ends.',
      "Point at the transistor's base. It sits at 1.5 V, about in the middle of what it can do, so that the wave has room both ways.",
    ],
    why: `The wave moves the base, the emitter follows, and so the current through the 1 kΩ resistor follows, too. The very same current goes through the 4.7 kΩ above, where it makes 4.7 times as many volts. More current pulls the collector *down*, so up becomes down.`,
    guide: ['amplifying', 'npn', 'ohms-law', 'scope'],
    moment: (lab) => lab.run(0.5),
  },
];
