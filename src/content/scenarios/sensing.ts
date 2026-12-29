/** Circuits that notice something: light, warmth, a door that opens. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import { meterLeads } from './leads';
import type { Scenario } from './types';

function nightLight(): Circuit {
  const b = new Bench('A light for the night', { battery: '9v' });
  b.across('resistor', '+4', 'a4', { ohms: 47_000 });
  b.put('ldr', 'e4', { lux: 300 }, { id: 'sensor' });
  b.put('npn', 'e11', {}, { id: 'transistor' });
  b.across('resistor', '+17', 'a17', { ohms: 470 });
  b.across('led', 'e17', 'e18', { color: 'white' }, { id: 'light' });
  b.join('T6', '-').join('T4', 'T12').join('T11', '-').join('T13', 'T18');
  return b.done();
}

function thermometer(): Circuit {
  const b = new Bench('A thermometer', { battery: 'aa2' });
  b.put('tmp36', 'e8', { celsius: 21 }, { id: 'sensor' });
  b.join('T8', '+').join('T10', '-');
  meterLeads(b, 18, { dial: 'vdc' }, 'T9');
  return b.done();
}

function lightMeter(): Circuit {
  const b = new Bench('A light meter', { battery: '9v' });
  b.put('phototransistor', 'e8', { lux: 500 }, { id: 'sensor' });
  b.across('resistor', 'c9', 'c13', { ohms: 300 }, { id: 'resistor' });
  b.join('T8', '+').join('T13', '-');
  meterLeads(b, 19, { dial: 'vdc' }, 'T9');
  return b.done();
}

function heatAlarm(): Circuit {
  const b = new Bench('Too hot!', { battery: '9v', rails: true });
  b.put('ntc', 'e16', { celsius: 21 }, { id: 'sensor' });
  b.across('resistor', 'b18', 'b22', { ohms: 10_000 });
  b.put('pot', 'h3', { ohms: 10_000, turn: 0.6 }, { id: 'limit' });
  b.put('opamp', 'f10', {}, { id: 'chip' });
  b.put('buzzer', 'i17', {}, { id: 'buzzer' });
  b.join('T16', '+').join('T22', '-').join('T18', 'B12');
  b.join('B3', '_-').join('B5', '_+').join('B4', 'B11');
  b.join('T10', '+').join('B13', '_-').join('B10', 'B17').join('B20', '_-');
  return b.done();
}

function doorAlarm(): Circuit {
  const b = new Bench('Who opened the box?', { battery: '9v' });
  b.across('resistor', '+5', 'a5', { ohms: 10_000 });
  b.across('reed', 'd5', 'd10', { magnet: true }, { id: 'lid' });
  b.put('tilt', 'g10', {}, { id: 'tilt' });
  b.put('npn', 'e13', {}, { id: 'transistor' });
  b.put('buzzer', 'e18', {}, { id: 'buzzer' });
  b.join('T10', 'B10').join('B11', '-').join('T5', 'T14').join('T13', '-');
  b.join('T18', '+').join('T21', 'T15');
  return b.done();
}

export const SENSING: Scenario[] = [
  {
    id: 'night-light',
    title: 'A light for the night',
    blurb: 'It switches itself on when it gets dark.',
    circuit: nightLight,
    try: [
      'Switch on. The room is light, so the LED stays dark.',
      'Scroll over the light sensor to turn the light down. Below about 40 lx, a dim living room, the LED comes on.',
      'Change the 47 kΩ resistor to 100 kΩ. Now it waits until it is darker still.',
    ],
    why: `Light makes the [sensor](ldr) conduct, and that pulls the base of the transistor down to nearly 0 V. In the dark it lets go. The base rises to 0.7 V, and the transistor [switches the LED on](switching).`,
    guide: ['ldr', 'divider', 'switching', 'npn'],
    moment: (lab) => lab.set('sensor', { lux: 2 }).run(0.5),
  },
  {
    id: 'thermometer',
    title: 'A thermometer',
    blurb: 'A sensor that says how warm it is, in volts.',
    circuit: thermometer,
    try: [
      'Switch on. The meter says 0.71 V. Take away 0.5, and every hundredth of a volt is one degree: 21 °C.',
      'Scroll over the sensor to warm it up. At 37 °C, body heat, the meter says 0.87 V.',
      'Now make it freeze. How low does it go?',
    ],
    why: `The [TMP36](tmp36) is a little chip that measures its own warmth and gives 10 mV for each degree. It starts from 0.5 V at 0 °C, so there is room below for the winter.`,
    guide: ['tmp36', 'meter', 'voltage'],
  },
  {
    id: 'light-meter',
    title: 'A light meter',
    blurb: 'About a thousandth of a volt for every lux.',
    circuit: lightMeter,
    try: [
      'Switch on. At 500 lx, a well-lit desk, the meter says 490 mV, half a volt.',
      'Scroll over the sensor until it gets 1000 lx. Twice the light, twice the volts.',
      'Go on to full daylight. Somewhere above 8 V it stops, for the battery has no more to give.',
    ],
    why: `In a [phototransistor](phototransistor) it is light that opens the way for the current: twice the light, twice the current. The 300 Ω resistor turns the current into a voltage for the meter, just as [Ohm's law](ohms-law) says.`,
    guide: ['phototransistor', 'ohms-law', 'meter'],
  },
  {
    id: 'heat-alarm',
    title: 'Too hot!',
    blurb: 'A buzzer that goes off above 35 °C.',
    circuit: heatAlarm,
    try: [
      'Switch on. At 21 °C all is quiet.',
      'Scroll over the sensor, the little brown bead, to warm it up. At about 35 °C the buzzer goes off.',
      'Turn the knob: it sets the limit.',
    ],
    why: `The [op-amp](opamp) compares two voltages: one from the sensor, which rises as it gets warmer, and one from the knob. The moment the first is higher, its output jumps up and the buzzer has its volts.`,
    guide: ['ntc', 'opamp', 'divider', 'buzzer'],
    moment: (lab) => lab.set('sensor', { celsius: 42 }).run(0.5),
  },
  {
    id: 'box-alarm',
    title: 'Who opened the box?',
    blurb: "A magnet in the lid, and a ball that mustn't roll away.",
    circuit: doorAlarm,
    try: [
      'Switch on. The lid is shut, so its magnet holds the [reed switch](reed) closed, and all is quiet.',
      'Click the reed switch: the lid opens, the magnet is gone, and the buzzer goes off.',
      'Shut the lid again, and then click the tilt switch. Nobody carries this box away.',
      'Cut one of the wires to the switches, as a clever thief would. That sets it off, too.',
    ],
    why: `The two switches hold the base of the transistor at 0 V. As soon as one of them opens, the 10 kΩ resistor pulls the base up, and the transistor switches the buzzer on. An alarm that listens for a *broken* loop notices cut wires as well.`,
    guide: ['reed', 'tilt', 'switching', 'buzzer'],
    moment: (lab) => lab.set('lid', { magnet: false }).run(0.5),
  },
];
