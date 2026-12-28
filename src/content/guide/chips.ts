/** Chips. */
import { formatSI } from '../../engine';
import { DROPOUT, OPAMP, REGULATORS, TIMER } from '../../engine/parts/models';
import { loose, ohms, volts } from './figures';
import type { GuideEntry } from './types';

export const CHIPS: GuideEntry[] = [
  {
    id: 'regulator',
    title: 'Voltage regulator',
    part: 'regulator',
    also: '7805 7809 7812 78xx LDO linear dropout heatsink steady 5V',
    summary: 'It makes a steady voltage out of a higher one, and turns the rest into heat.',
    body: `
      Three legs: in, ground and out. A 7805 gives 5 V, a 7812 gives 12 V: the last two digits tell you. What comes in may wobble as it likes, and what goes out may take more or less current. The output stays where it is.

      - It needs some headroom, about 2 V more than it gives. A 7805 wants 7 V or more. Below that the output sinks along with the input.
      - What is too much turns into heat, inside the chip:

      > P = (V in − V out) × I

      From 12 V to 5 V with half an amp, that is 3.5 W. Without a piece of metal to cool it, it gets 50 °C hotter for every watt, so that is far too much. It doesn't break, though. At 155 °C it switches itself off, cools down, and tries again.

      Real ones want a small [capacitor](capacitor) at the input and one at the output, close to the legs, or they may start to swing. Here it works without.`,
    analogy: `The pressure valve where the water comes into a house. In the street the pressure goes up and down. Behind the valve it is always the same.`,
    hood: `
      Inside is one big transistor, and all of the current goes through it. A small circuit compares the output with a voltage of its own that hardly ever changes, and opens or closes the transistor a little: [negative feedback](feedback).

      It throws a lot away. From 9 V down to 5 V, only 56 % of the energy arrives. The power supplies in chargers do better. They chop the current into slices with a transistor and smooth it with a [coil](inductor).`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 9, limit: 3 }],
          U: ['regulator'],
          R: ['resistor', { ohms: 47, watts: 100 }],
        },
        'V.+ U.in',
        'U.gnd V.-',
        'U.out R.a',
        'R.b V.-',
      ),
      inside: 'U',
      knobs: [volts('V', [0, 25, 9], 'What comes in'), ohms('R', [10, 1000, 47], 'What it has to feed')],
    },
    table: () => ({
      head: ['Type', 'Gives', 'Wants at least', 'At most'],
      rows: Object.entries(REGULATORS).map(([key, m]) => [
        key,
        formatSI(m.volts, 'V'),
        formatSI(m.vmin, 'V'),
        `${m.vmax} V, ${formatSI(m.imax, 'A')}`,
      ]),
      note: `With little current ${DROPOUT.volts} V more than it gives are enough, with 1 A it takes ${DROPOUT.volts + DROPOUT.ohms} V.`,
    }),
    see: ['zener', 'feedback', 'heat', 'supply'],
  },
  {
    id: 'opamp',
    title: 'Op-amp (LM358)',
    part: 'opamp',
    also: 'operational amplifier comparator follower buffer LM358 inverting gain',
    summary: 'It compares two voltages, and multiplies the difference by a hundred thousand.',
    body: `
      Two inputs, + and −, and one output. If the + input is higher, the output goes up. If the − input is higher, it goes down. The gain is so enormous that a tenth of a thousandth of a volt is enough to send it all the way.

      - **Without feedback** it is a judge, a *comparator*: is it warmer than this? Is it darker than that?
      - **With the output wired to the − input** it is a *follower*. It gives exactly the voltage at its + input, but with strength behind it. Put one after a [divider](divider), and you may take current from it.
      - **With two resistors** it is an [amplifier](amplifying) with a gain you can choose: 1 + R1 ÷ R2.

      Two rules are enough for most circuits with [feedback](feedback): no current flows into the inputs, and the op-amp does whatever it takes to make them equal.

      There are two of them in this chip. They run on anything from 3 V to 32 V. The output gets down to 0 V, but up only to 1.5 V below the +.`,
    analogy: `Scales so delicate that a hair on one side sends them all the way down. They can't tell you how much heavier it is, only which side.`,
    hood: `
      It has its limits. The output can't move faster than 0.3 V in a millionth of a second. And the higher the gain, the slower it gets:

      > gain × frequency = 700,000 Hz

      At a gain of 100 it keeps up until about 7 kHz, at a gain of 10 until 70 kHz. For sound that is all right, for radio it isn't.

      The name is short for *operational amplifier*. The first ones did sums in analog computers, with voltages for numbers.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          P: ['supply', { volts: 2, limit: 1 }],
          N: ['supply', { volts: 2.5, limit: 1 }],
          U: ['opamp'],
          R: ['resistor', { ohms: 1000 }],
          L: ['led', { color: 'green' }],
        },
        'V.+ U.v+',
        'V.- U.v- P.- N.-',
        'P.+ U.in1+',
        'N.+ U.in1-',
        'U.out1 R.a',
        'R.b L.a',
        'L.k V.-',
      ),
      inside: 'U',
      knobs: [volts('P', [0, 5, 2], 'At the + input'), volts('N', [0, 5, 2.5], 'At the − input')],
    },
    table: () => ({
      head: ['What', 'How much'],
      rows: [
        ['Supply', `${OPAMP.vmin} V to ${OPAMP.vmax} V`],
        ['Gives', `up to ${formatSI(OPAMP.imax, 'A')}`],
        ['Multiplies by', '100,000'],
        ['Takes for itself', formatSI(OPAMP.iq, 'A')],
      ],
    }),
    see: ['feedback', 'amplifying', 'divider', 'regulator'],
  },
  {
    id: 'timer',
    title: '555 timer',
    part: 'timer',
    also: 'NE555 astable monostable blink pulse oscillator threshold trigger discharge',
    summary: 'It blinks, beeps and waits: the most popular chip of all time.',
    body: `
      The 555 watches a [capacitor](rc). When the voltage at **THR** climbs past two thirds of the supply, its output goes low, and **DIS** opens a drain to −. When the voltage at **TRIG** falls below one third, the output goes high again, and the drain shuts.

      Two ways to use it:

      - **It blinks by itself.** The capacitor fills through R1 and R2, and empties through R2 alone. That is how [Blinking by itself](scenario:blinks) is wired.

      > T = 0.69 × (R1 + 2 × R2) × C

      - **It answers with one pulse.** Pull TRIG down for a moment, and the output is high for a while: a light on the stairs that goes off by itself.

      > T = 1.1 × R × C

      It needs at least 4.5 V. The output gives up to 200 mA, enough for a small [relay](relay) or a [speaker](speaker) behind a capacitor.`,
    analogy: `An egg timer that turns itself over whenever the sand has run through.`,
    hood: `
      The thirds come from three equal resistors in a row inside: a [divider](divider). Since both limits move along with the supply, the time doesn't depend on the voltage. A battery that runs down doesn't slow it.

      Where does the 0.69 come from? To get from one third to two thirds the capacitor has to go half of the way that is left. That takes 0.69 [time constants](rc): the natural logarithm of 2.

      Hans Camenzind drew it in 1971, by hand. It has been made by the billion ever since.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          U: ['timer'],
          R1: ['resistor', { ohms: 10_000 }],
          R2: ['resistor', { ohms: 100_000 }],
          C: ['electrolytic', { farads: 1e-5, volts: 16 }],
          R: ['resistor', { ohms: 1000 }],
          L: ['led', { color: 'green' }],
        },
        'V.+ U.vcc U.reset R1.a',
        'V.- U.gnd C.- L.k',
        'R1.b U.dis R2.a',
        'R2.b U.thr U.trig C.+',
        'U.out R.a',
        'R.b L.a',
      ),
      inside: 'U',
      knobs: [ohms('R2', [10_000, 220_000, 100_000], 'R2')],
    },
    table: () => ({
      head: ['Leg', 'Name', 'What it does'],
      rows: [
        ['1', 'GND', 'to 0 V'],
        ['2', 'TRIG', 'below one third: output high'],
        ['3', 'OUT', `the output, up to ${formatSI(TIMER.imax, 'A')}`],
        ['4', 'RESET', 'at 0 V it holds everything still'],
        ['5', 'CTRL', 'moves the two limits, mostly left free'],
        ['6', 'THR', 'above two thirds: output low'],
        ['7', 'DIS', 'the drain for the capacitor'],
        ['8', 'VCC', `to +, ${TIMER.vmin} V to ${TIMER.vmax} V`],
      ],
    }),
    see: ['oscillator', 'rc', 'divider', 'memory'],
    scenarios: ['organ'],
  },
];
