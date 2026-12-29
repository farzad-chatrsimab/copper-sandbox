/** Circuits to listen to. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import { astable } from './time';
import type { Scenario } from './types';

/** A speaker below the board, fed by the output of the 555 through a capacitor. */
export function speaker(b: Bench, label?: string): void {
  b.across('resistor', 'i12', 'i16', { ohms: 47 });
  b.put('electrolytic', 'h16', { farads: 1e-4, volts: 16 });
  b.beside('speaker', 21, 21, {}, { rot: 2, id: 'speaker', ...(label ? { label } : {}) });
  b.join('B17', 'speaker.b').join('speaker.a', '_-');
}

function organ(): Circuit {
  const b = new Bench('A tiny organ', { battery: '9v', rails: true });
  astable(b, 1000, ['capacitor', { farads: 1e-7 }]);
  speaker(b);
  // A chain of resistors: the further down it a key is, the more of them the current goes through.
  b.across('resistor', 'b15', 'b19', { ohms: 10_000 });
  b.across('resistor', 'c19', 'c23', { ohms: 2000 });
  b.across('resistor', 'b23', 'b27', { ohms: 3000 });
  b.put('button', 'e19', {}, { id: 'high' });
  b.put('button', 'e23', {}, { id: 'middle' });
  b.put('button', 'e27', {}, { id: 'low' });
  b.join('T11', 'T15').join('B21', 'B11').join('B21', 'B25').join('B25', 'B29');
  return b.done();
}

function playingTheLight(): Circuit {
  const b = new Bench('Playing the light', { battery: '9v', rails: true });
  astable(b, 1000, ['capacitor', { farads: 2.2e-7 }]);
  speaker(b);
  b.put('ldr', 'e17', { lux: 30 }, { id: 'sensor' });
  b.join('T11', 'T19').join('T12', 'T17');
  return b.done();
}

export const SOUND: Scenario[] = [
  {
    id: 'organ',
    title: 'A tiny organ',
    blurb: 'Three buttons, three notes, and a 555 that hums them.',
    circuit: organ,
    try: [
      'Switch on and hold down the buttons, one after the other. (No sound? See the settings.)',
      'Hold down two at once: the higher note wins.',
      'Change the 10 kΩ resistor to 20 kΩ. All three notes go down, for they all go through it.',
    ],
    why: `The chip fills and empties the small capacitor hundreds of times a second, and the cone of the [speaker](speaker) follows. The resistors stand in a row. The further down the row a key is, the more of them the current has to go through, so the slower it goes and the lower the note.`,
    guide: ['speaker', 'timer', 'waves', 'series'],
    moment: (lab) => lab.press('middle').run(0.05),
  },
  {
    id: 'light-tune',
    title: 'Playing the light',
    blurb: 'A tune that rises and falls with the light on a sensor.',
    circuit: playingTheLight,
    try: [
      'Switch on. Scroll over the light sensor, or select it and change its light: more light, higher notes.',
      'In the dark (1 lx) it growls, in daylight it whistles.',
      'Change the 220 nF capacitor to 1 µF, and it sings bass.',
    ],
    why: `It is the same circuit as [the blinking light](scenario:blinks), only hundreds of times quicker. The [light sensor](ldr) stands where the resistor was, so light sets the pace.`,
    guide: ['ldr', 'timer', 'speaker', 'waves'],
    moment: (lab) => lab.run(0.1),
  },
];
