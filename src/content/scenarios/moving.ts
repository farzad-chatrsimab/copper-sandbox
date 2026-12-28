/** Motors and relays. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import type { Scenario } from './types';

function motorSwitch(): Circuit {
  const b = new Bench('A light touch', { battery: 'aa2' });
  b.put('button', 'e4', {}, { id: 'button' });
  b.across('resistor', 'b6', 'b10', { ohms: 10_000 });
  b.put('nmos', 'a14', { model: 'IRLZ44N' }, { id: 'transistor' });
  b.put('motor', 'f21', {}, { id: 'motor' });
  b.across('diode', 'i23', 'i19', { model: '1N5819' }, { id: 'diode' });
  // The big transistor has its legs in another order than the small ones: G, D, S.
  b.join('T4', '+').join('T6', 'T14').join('T10', '-').join('T16', '-');
  b.join('B21', '+').join('B23', 'T15').join('B19', 'B21');
  return b.done();
}

function relayTwo(): Circuit {
  const b = new Bench('A switch that moves a switch', { battery: '9v', rails: true });
  b.put('button', 'e4', {}, { id: 'button' });
  b.put('relay', 'e12', { volts: '9v' }, { id: 'relay' });
  b.across('diode', 'i10', 'i6', { model: '1N4148' }, { id: 'diode' });
  b.across('resistor', 'b16', 'b20', { ohms: 470 });
  b.across('led', 'e20', 'e21', { color: 'red' }, { id: 'resting' });
  b.across('resistor', 'i16', 'i20', { ohms: 470 });
  b.across('led', 'g20', 'g21', { color: 'green' }, { id: 'pulled' });
  b.join('T4', '+').join('T6', 'T12').join('B12', '_-').join('B10', '_-');
  b.join('T14', '+').join('T21', '-').join('B21', '_-');
  return b.done();
}

function bothWays(): Circuit {
  const b = new Bench('Forwards and backwards', { battery: 'aa2' });
  b.put('slide', 'e4', {}, { id: 'left' });
  b.put('slide', 'e12', { right: true }, { id: 'right' });
  b.put('motor', 'f21', {}, { id: 'motor' });
  b.join('T4', '-').join('T6', '+').join('T12', '-').join('T14', '+');
  b.join('T5', 'B21').join('T13', 'B23');
  return b.done();
}

export const MOVING: Scenario[] = [
  {
    id: 'light-touch',
    title: 'A light touch',
    blurb: 'The button carries next to nothing, and the motor gets more than an amp.',
    circuit: motorSwitch,
    try: [
      'Switch on and hold the button down.',
      "Point at the wires. The button's wire carries 0.3 mA. The motor takes more than an amp to get going, and far less once it is up to speed.",
      'Let go. The 10 kΩ resistor empties the gate, the transistor closes, and the motor coasts to a stop.',
    ],
    why: `A [MOSFET](nmos) opens when there are volts at its gate, and the gate takes no current at all. The 0.3 mA only go through the resistor that empties it again. The diode is there because a motor is a coil too, and [coils kick](scenario:coil-kick).`,
    guide: ['nmos', 'motor', 'switching', 'button'],
    moment: (lab) => lab.press('button').run(0.5),
  },
  {
    id: 'relay',
    title: 'A switch that moves a switch',
    blurb: 'An electromagnet that pulls a lever: click.',
    circuit: relayTwo,
    try: [
      'Switch on and press the button. The relay clicks, red goes out and green comes on.',
      'Select the relay and press `I` to look inside while you press the button.',
      'Point at the wires: 40 mA for the coil, and a current of its own for the light.',
    ],
    why: `The coil and the contacts of a [relay](relay) never touch, only the magnet's pull goes across. So a small circuit with a battery can switch something big that has nothing else to do with it.`,
    guide: ['relay', 'button', 'inductor'],
    moment: (lab) => lab.press('button').run(0.5),
  },
  {
    id: 'both-ways',
    title: 'Forwards and backwards',
    blurb: 'Two switches decide which way the motor turns.',
    circuit: bothWays,
    try: [
      'Switch on, and the motor turns.',
      'Click both switches over: now it turns the other way.',
      'Set both to the same side, and it stops at once.',
    ],
    why: `Each switch connects one end of the [motor](motor) to + or to −. One each way, and the current goes through it, in one direction or the other. With both on the same side, the ends are joined: the turning motor makes a current that brakes it.`,
    guide: ['motor', 'slide', 'polarity'],
  },
];
