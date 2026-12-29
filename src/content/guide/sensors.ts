/** What a circuit can feel. */
import { formatSI } from '../../engine';
import { ldrOhms, ntcOhms, PHOTO, TMP36 } from '../../engine/parts/models';
import { dial, loose } from './figures';
import type { GuideEntry } from './types';

export const SENSORS: GuideEntry[] = [
  {
    id: 'ldr',
    title: 'Light sensor (LDR)',
    part: 'ldr',
    also: 'photoresistor light dependent resistor cadmium sulphide lux brightness',
    summary: 'A resistor that gives way to light.',
    body: `
      In the dark it hardly lets anything through. The brighter it is, the more it does. Neither end is + or −.

      On its own it only changes ohms. Put a fixed resistor in a row with it, and you have a [divider](divider) that turns light into volts:

      - LDR on the + side: the voltage in the middle *rises* with the light.
      - LDR on the − side: it *falls*, and rises in the dark. That is what [a night light](scenario:night-light) needs.

      For the fixed resistor, take about what the LDR has at the brightness where something should happen.`,
    analogy: `A door that opens wider the brighter it gets, with a crowd waiting to go through.`,
    hood: `
      In the dark, nearly all electrons in the cadmium sulphide are tied to their atoms. Light knocks them loose. It takes a while until they are caught again, so an LDR is slow: it needs some hundredths of a second to notice that the light went out. For anything quicker, take a [phototransistor](phototransistor).

      Cadmium is poisonous. In Europe most new devices may no longer contain it, but every hobby shop still has a drawer full of LDRs.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          P: ['ldr', { lux: 300 }],
          R: ['resistor', { ohms: 1000 }],
        },
        'V.+ P.a',
        'P.b R.a',
        'R.b V.-',
      ),
      inside: 'P',
      knobs: [dial('Light', ['P', 'lux'], [0.1, 10_000, 300], 'lx', { log: true })],
    },
    table: () => ({
      head: ['Where', 'Light', 'It resists'],
      rows: (
        [
          ['A dark room', 1],
          ['A living room in the evening', 100],
          ['An office', 500],
          ['A window seat', 1000],
        ] as const
      ).map(([where, lux]) => [where, formatSI(lux, 'lx'), formatSI(ldrOhms(lux), 'Ω', 2)]),
    }),
    see: ['divider', 'phototransistor', 'ntc'],
    scenarios: ['night-light', 'light-tune'],
  },
  {
    id: 'phototransistor',
    title: 'Phototransistor',
    part: 'phototransistor',
    also: 'light sensor infrared SFH309 photodiode light barrier remote',
    summary: 'A transistor that light switches on.',
    body: `
      Its collector goes to + and its emitter to −, with a resistor in the same path. The more light falls into its window, the more current it lets through: here 2.8 mA in a bright room of 1000 lx, and practically nothing in the dark.

      It is much quicker than an [LDR](ldr), and the current goes evenly with the light. So it is the better one for measuring, for light barriers and for signals.

      Most of them see infrared light better than you do. That is how a television sees the remote control.`,
    analogy: `A water tap that turns itself on in the sun.`,
    hood: `
      It is built like an [NPN transistor](npn), but nothing is connected to its base. Light knocks electrons loose there, and that works just like a small base current: the transistor makes many times as much out of it.

      It has a limit all the same. Above 15 mA it gets too hot, so don't forget the resistor.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          Q: ['phototransistor', { lux: 500 }],
          R: ['resistor', { ohms: 1000 }],
        },
        'V.+ Q.C',
        'Q.E R.a',
        'R.b V.-',
      ),
      inside: 'Q',
      knobs: [dial('Light', ['Q', 'lux'], [1, 10_000, 500], 'lx', { log: true })],
    },
    table: () => ({
      head: ['Light', 'It lets through'],
      rows: [10, 100, 500, 1000, 5000].map((lux) => [
        formatSI(lux, 'lx'),
        formatSI(lux * PHOTO.perLux, 'A', 2),
      ]),
    }),
    see: ['ldr', 'npn', 'solar'],
  },
  {
    id: 'tmp36',
    title: 'Temperature sensor (TMP36)',
    part: 'tmp36',
    also: 'thermometer celsius analog sensor LM35',
    summary: 'It tells the temperature as a voltage: 10 mV for every degree.',
    body: `
      Three legs: supply, output, ground. The output is 0.5 V at 0 °C, and 0.01 V more for every degree:

      > °C = (V − 0.5 V) × 100

      So 0.75 V are 25 °C. The half volt at the start is there so that it can go below zero as well.

      Give it anything from 2.7 V to 5.5 V. It takes next to nothing for itself, a twentieth of a milliamp, and it can't give much more than that either. Read it with a [meter](meter) or an [op-amp](opamp), and don't hang an LED on it.

      Mind which leg is which. The wrong way round it gets so hot that you burn your finger on it.`,
    analogy: `A thermometer that somebody reads out to you all the time, in volts.`,
    hood: `
      The volts that a transistor needs between base and emitter go down as it gets warmer, by about 2 mV per degree. That alone would be a rough thermometer. This chip compares two transistors of different sizes. The *difference* between them grows perfectly evenly with the temperature, and the rest of the chip turns it into round numbers.`,
    figure: {
      circuit: loose(
        { V: ['battery', { kind: 'aa2' }], T: ['tmp36', { celsius: 25 }], R: ['resistor', { ohms: 1e6 }] },
        'V.+ T.v+',
        'T.gnd V.-',
        'T.out R.a',
        'R.b V.-',
      ),
      inside: 'T',
      knobs: [dial('Temperature', ['T', 'celsius'], [-40, 125, 25], '°C')],
    },
    table: () => ({
      head: ['Temperature', 'Output'],
      rows: [-40, 0, 20, 37, 100].map((c) => [
        `${String(c).replace('-', '−')} °C`,
        formatSI(TMP36.offset + c * TMP36.slope, 'V'),
      ]),
    }),
    see: ['ntc', 'meter', 'opamp'],
  },
  {
    id: 'ntc',
    title: 'Thermistor (NTC)',
    part: 'ntc',
    also: 'temperature sensor resistor heat negative coefficient',
    summary: 'A resistor that gives way to warmth.',
    body: `
      The warmer it is, the fewer ohms it has. This one has 10 kΩ at 25 °C. Neither end is + or −.

      As with the [LDR](ldr), a fixed resistor in a row with it makes a [divider](divider) that turns warmth into volts. Compare that with the voltage of a [knob](pot), using an [op-amp](opamp), and you have a thermostat or an [alarm](scenario:heat-alarm).

      It is cheap, small and sensitive, and so it is everywhere: in ovens, in batteries, in 3D printers, in cars. It is just not even. From 0 to 10 °C it changes by more than 13 kΩ, from 50 to 60 °C by not much more than 1 kΩ.`,
    analogy: `Honey. Cold, it hardly flows. Warm it up, and it runs.`,
    hood: `
      > R = 10 kΩ × e^(3950 × (1 ÷ T − 1 ÷ 298))

      T is the temperature counted from absolute zero, −273 °C. The 3950 is on the data sheet, and is called B.

      NTC stands for *negative temperature coefficient*: more warmth, fewer ohms. In metals it is the other way round, as you can see in a [bulb](bulb). There are plenty of electrons there, and heat only gets in their way. Here heat is what sets them free.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          T: ['ntc', { celsius: 25 }],
          R: ['resistor', { ohms: 10_000 }],
        },
        'V.+ T.a',
        'T.b R.a',
        'R.b V.-',
      ),
      inside: 'T',
      knobs: [dial('Temperature', ['T', 'celsius'], [-20, 120, 25], '°C')],
    },
    table: () => ({
      head: ['Temperature', 'It resists'],
      rows: [-20, 0, 25, 50, 100].map((c) => [
        `${String(c).replace('-', '−')} °C`,
        formatSI(ntcOhms(c), 'Ω', 2),
      ]),
    }),
    see: ['tmp36', 'divider', 'opamp', 'bulb'],
  },
];
