/** What a circuit stands on, and what drives it. */
import { formatSI } from '../../engine';
import { BATTERIES } from '../../engine/parts/models';
import { findScenario } from '../scenarios';
import { A, V, W } from '../words';
import { choice, dial, lever, loose, mat, ohms, volts } from './figures';
import type { GuideEntry } from './types';

export const BOARDS: GuideEntry[] = [
  {
    id: 'breadboard',
    title: 'Breadboard',
    part: 'breadboard',
    also: 'protoboard rails strips holes solderless',
    summary: 'Springs of metal under plastic: circuits without soldering.',
    body: `
      Push a leg into a hole, and a metal spring below grips it. The holes are joined in groups, and it pays to know them by heart:

      - Each short column of **five holes** is one strip. Whatever sits in the same five is connected.
      - The **gap** in the middle keeps the upper half apart from the lower one. Chips go across it, with a row of legs on either side.
      - The long **rails** at the edges run along the whole board: the red one for +, the blue one for −.

      Point at a hole, and everything that is joined to it lights up.

      The most common mistake is a part with both of its legs in the same five holes. Then the metal is a short cut around it, and the part does nothing at all.`,
    analogy: `Extension leads with several sockets. Whatever is plugged into the same one hangs on the same wire. Two of them have nothing to do with each other, until you run a cable between them.`,
    hood: `
      The holes are 2.54 mm apart, a tenth of an inch, because that is how far the legs of chips are apart.

      On many long boards the rails are interrupted half-way, which has cost people whole evenings. You can choose that in the settings of the board.

      It is called a breadboard because radio amateurs used to build on one. They hammered nails into the wooden board from the kitchen and wound the wires around them.`,
    figure: {
      circuit: () => findScenario('two-in-a-row')!.circuit(),
      inside: 'board',
      knobs: [],
    },
    see: ['circuit', 'schematics', 'series', 'parallel'],
    scenarios: ['first-light', 'side-by-side'],
  },
];

const batteries = Object.entries(BATTERIES);

export const POWER: GuideEntry[] = [
  {
    id: 'battery',
    title: 'Battery',
    part: 'battery',
    also: 'cell AA 9V coin CR2032 internal resistance capacity mAh pack alkaline',
    summary: 'Chemistry that pushes current out of + and back into −, until it runs down.',
    body: `
      Three numbers tell you what a battery is good for:

      - Its **voltage** is how hard it pushes. A single AA cell has 1.5 V. For more, several cells stand [in a row](series): there are six little ones in a 9 V battery.
      - Its **internal resistance** is what the chemistry itself holds back. The more current you take, the more volts get lost inside. That is why the lights go dim when a motor starts, and why a coin cell will never drive one.
      - Its **capacity** is how long it lasts, in milliampere-hours (mAh). 500 mAh are 5 mA for a hundred hours, or 50 mA for ten.

      As it runs down, its voltage sags and its resistance grows. In the inspector you can choose how full it is.`,
    analogy: `A pump that drives water round and round. It doesn't make the water, it only pushes. Ask for more than its own narrow pipes let through, and the pressure drops.`,
    hood: `
      In an alkaline cell the zinc at the − side gives up electrons, and the manganese dioxide at the + side would love to have them. Between them is a paste that lets charged atoms through, but no electrons. Those have to take the long way round, through your circuit. When the zinc is used up, the battery is flat.

      > V = V empty − I × R inside

      (V empty is what it has with nothing connected.)`,
    figure: {
      circuit: loose(
        { V: ['battery', { kind: '9v' }], R: ['resistor', { ohms: 100, watts: 1000 }] },
        'V.+ R.a',
        'R.b V.-',
      ),
      inside: 'V',
      knobs: [
        choice(
          'Kind',
          'V',
          'kind',
          '9v',
          batteries.map(([key, b]) => [key, b.name]),
        ),
        ohms('R', [1, 1000, 100], 'What it has to feed'),
      ],
    },
    table: () => ({
      head: ['Kind', 'Volts', 'Resists inside', 'Capacity', 'At most'],
      rows: batteries.map(([, b]) => [
        b.name,
        formatSI(b.volts, 'V'),
        formatSI(b.rint, 'Ω'),
        `${b.mah} mAh`,
        formatSI(b.volts / b.rint, 'A', 2),
      ]),
      note: '"At most" is what a fresh one gives into a short circuit.',
    }),
    see: ['voltage', 'power', 'short-circuit', 'supply'],
    scenarios: ['first-light'],
  },
  {
    id: 'supply',
    title: 'Bench power supply',
    part: 'supply',
    also: 'lab PSU current limit constant voltage constant current CV CC',
    summary: 'Any voltage you like, and a limit that saves parts from your mistakes.',
    body: `
      It has two knobs. **Voltage** is what it gives. **Current limit** is where it stops being generous.

      As long as your circuit takes less than the limit, the voltage stays exactly where you set it. If the circuit wants more, the supply lowers the voltage until the current is just at the limit, and a red lamp comes on.

      So for a new circuit, set the limit a little above what you expect, say 30 mA. Then a mistake costs you nothing but a red lamp. Without a limit it costs you a part.`,
    analogy: `A car with cruise control. On the flat it holds its speed exactly. Up a steep hill it would rather go slower than wreck the engine.`,
    hood: `
      Inside, it watches its own output all the time, the volts and the amps, and turns itself up or down as needed: [feedback](feedback), and twice over. Electronics people call the two states CV (constant voltage) and CC (constant current).

      This one goes up to 30 V and 3 A. Better not put your tongue on it.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 5, limit: 0.015 }],
          F: ['flag', 5, 0],
          I: ['clamp', 11, 0],
          L: ['led', 16, 0, { color: 'green' }],
        },
        ['V.+', [2, 2], [2, 0], 'F.p'],
        ['F.p', 'L.a'],
        ['L.k', [20, 0], [20, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [
        volts('V', [0, 9, 5]),
        dial('Current limit', ['V', 'limit'], [0.002, 0.2, 0.015], 'A', { log: true }),
      ],
      say: (lab) =>
        lab.broken.length
          ? 'The limit was too high to save it. This LED has no resistor, so nothing else held the current back.'
          : lab.read('V').limiting
            ? `The LED would take far more. The supply stops at ${A(lab.amps('L.a'))}, and for that ${V(lab.volts('V.+'))} are enough.`
            : `The LED takes ${A(lab.amps('L.a'))}, less than the limit. The voltage stays at ${V(lab.volts('V.+'))}.`,
    },
    see: ['short-circuit', 'fuse', 'regulator', 'battery'],
    scenarios: ['five-volts'],
  },
  {
    id: 'solar',
    title: 'Solar panel',
    part: 'solar',
    also: 'photovoltaic PV sun light energy cell',
    summary: 'Turns light straight into current. The more light, the more amps.',
    body: `
      Light makes the *current*. In half the light a panel gives half the amps, while its voltage hardly falls. That is the opposite of a battery, which has fixed volts and lets you take the amps you like.

      This one is a 1 W panel. In full sun it has 6.9 V with nothing connected, and gives 180 mA into a short circuit. In between, at about 6 V and 170 mA, you get the most out of it.

      Don't expect much on your desk. Our eyes are so good at adapting that a room seems nearly as bright as the garden. In truth it has a hundredth of the light of a sunny day, and often less. In an office this panel gives less than a milliamp.

      If a motor wants more for its start than the sun has to give, the voltage breaks down, and the motor never gets going. A big [capacitor](electrolytic) next to it can help over that moment.`,
    analogy: `Rain on a roof. What comes out of the gutter depends on how hard it rains and how big the roof is, and not on how much you would like to have.`,
    hood: `
      A solar cell is a very large, flat [diode](diode). Light knocks electrons loose in it, and where its two layers meet, a field sweeps them to one side. If nobody takes them away, the voltage rises until they flow back through the diode itself. That happens at a bit more than half a volt, so twelve cells stand in a row here.

      > 12 × 0.575 V = 6.9 V`,
    figure: {
      circuit: loose(
        { V: ['solar', { lux: 50_000 }], R: ['resistor', { ohms: 47, watts: 5 }] },
        'V.+ R.a',
        'R.b V.-',
      ),
      inside: 'V',
      knobs: [
        dial('Light', ['V', 'lux'], [100, 100_000, 50_000], 'lx', { log: true }),
        ohms('R', [10, 10_000, 47], 'What it has to feed'),
      ],
      say: (lab) => {
        const [v, i] = [lab.volts('V.+', 'V.-'), lab.amps('R.a')];
        return `${V(v)} × ${A(i)} = ${W(v * i)}`;
      },
    },
    see: ['diode', 'phototransistor', 'electrolytic', 'power'],
  },
  {
    id: 'ground',
    title: 'Ground (0 V)',
    part: 'ground',
    also: 'GND earth zero reference mass',
    summary: 'The place that all voltages are measured from.',
    body: `
      A [voltage](voltage) is always a difference, so somebody has to say where zero is. This symbol does. Whatever it touches is at 0 V, by definition, and all the numbers on the bench count from there.

      Without one, the bench counts from the − of the battery. Nearly always that is just what you want, and you never need the symbol. It is useful if there are two batteries, one that goes above zero and one that goes below.

      All ground symbols are the same place, as if there were a wire between them. That keeps a [schematic](schematics) tidy.`,
    analogy: `Sea level. The heights on a map have to start somewhere. You could just as well count from the valley: the climb stays the same.`,
    hood: `
      The bench itself needs it as well. The laws of circuits only speak of differences, so without a fixed point there would be endlessly many right answers, all of them shifted by a few volts.

      The name comes from the real ground. The metal cases of machines are wired to a rod in the soil, so that a fault blows the [fuse](fuse) and nobody gets a shock from touching them.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          R1: ['resistor', 7, 0, { ohms: 1000 }],
          R2: ['resistor', 14, 0, { ohms: 1000 }],
          F0: ['flag', 5, 0],
          F1: ['flag', 12, 0],
          F2: ['flag', 19, 0],
          S: ['slide', 14, 4, { right: true }],
          G: ['ground', 15, 6],
        },
        ['V.+', [2, 2], [2, 0], 'F0.p'],
        ['F0.p', 'R1.a'],
        ['R1.b', 'F1.p'],
        ['F1.p', 'R2.a'],
        ['R2.b', 'F2.p'],
        ['F1.p', [12, 4], 'S.a'],
        ['S.b', [19, 4], 'F2.p'],
        ['S.c', 'G.g'],
        ['F2.p', [23, 0], [23, 9], [2, 9], [2, 5], 'V.-'],
      ),
      knobs: [lever('Count from the lowest point', 'S', 'right', true)],
      say: (lab) => {
        const [a, b, c] = ['F0.p', 'F1.p', 'F2.p'].map((at) => V(lab.volts(at)));
        return `The same circuit, counted from ${lab.part('S').props.right ? 'its lowest point' : 'the middle'}: ${a}, ${b} and ${c}. The steps between them stay the same.`;
      },
    },
    see: ['voltage', 'battery', 'schematics'],
  },
];
