/** The ideas everything else rests on. */
import { A, R, V, W } from '../words';
import { choice, dial, lever, mat, ohms, volts } from './figures';
import type { GuideEntry } from './types';

export const IDEAS: GuideEntry[] = [
  {
    id: 'circuit',
    title: 'Circuit',
    icon: 'rotate',
    also: 'loop closed open contact',
    summary: 'A loop for electricity to run round. Open it anywhere, and everything stops.',
    body: `
      Electricity only flows in a loop: out of the battery's +, through wires and parts, and back in at its −. Such a loop is a **circuit**. While there is no gap in it, it is *closed*.

      Open it in any one place, and nothing flows anywhere. That is all a [switch](switch) does. It doesn't matter where in the loop it sits, before the bulb or after it.

      If something on your bench doesn't work, look for the gap first. Follow the way from + to − with your finger, hole by hole. Nearly always it is a leg that sits one hole off.`,
    analogy: `A bicycle chain. The pedals drive it, the wheel takes its strength, and the chain itself only goes round and round. Open a single link, and you pedal for nothing. No part of the chain gets used up on the way, and neither do the electrons.`,
    hood: `
      The battery doesn't make the electrons. They are in the metal of the wires all along, and all it does is push. So they all set off at practically the same moment, all the way round, and the light comes on at once.

      Each of them only crawls, though. With the 15 mA of an LED in an ordinary jumper wire, an electron needs the better part of an hour for one centimetre. There are just so very many of them.`,
    figure: {
      circuit: mat(
        { V: ['battery', 0, 2, { kind: 'aa4' }], S: ['switch', 6, 0], L: ['bulb', 13, 0, { kind: '6v' }] },
        ['V.+', [2, 2], [2, 0], 'S.a'],
        ['S.b', 'L.a'],
        ['L.b', [18, 0], [18, 7], [2, 7], [2, 5], 'V.-'],
      ),
      knobs: [lever('Close the switch', 'S', 'on', true)],
      say: (lab) =>
        lab.amps('L.a') > 1e-3
          ? `The loop is closed, and ${A(lab.amps('L.a'))} go round in it.`
          : 'The loop is open. Nothing flows, not even in the part before the gap.',
    },
    see: ['current', 'voltage', 'switch', 'short-circuit'],
  },
  {
    id: 'voltage',
    title: 'Voltage',
    icon: 'bolt',
    also: 'volt volts tension potential difference EMF Kirchhoff',
    summary: 'The push behind the current. It is always a difference between two places.',
    body: `
      Voltage is how hard electricity is pushed from one place to another. It is counted in **volts** (V). An AA cell pushes with 1.5 V, a square block battery with 9 V.

      It is always about *two* places. "This wire is at 5 V" is short for: 5 V above the place we agreed to call zero. On this bench that is the battery's −, unless you put a [ground](ground) symbol somewhere else.

      A voltage can be there without anything flowing. A battery in the drawer has its 9 V all the same, only nowhere to push. Along a wire the voltage hardly changes. Across a part that resists, it falls.`,
    analogy: `Height. A ball at the top of a slide rolls down, and the higher the slide, the harder it arrives. What counts is the difference between top and bottom, not how far both are above the sea. The view of the charges (\`3\`) takes this quite literally: there, height *is* voltage.`,
    hood: `
      One volt means that every coulomb of charge (some six billion billion electrons) takes one joule of energy along. A 9 V battery gives each coulomb nine joules, and the parts on the way take them out again, as light, warmth or motion.

      When a coulomb is back where it started, it has spent exactly what it was given. So round any loop, what the battery adds is what the parts take away. That is **Kirchhoff's voltage law**:

      > V battery = V1 + V2 + V3`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          R1: ['resistor', 4, 0, { ohms: 1000 }],
          R2: ['resistor', 11, 0, { ohms: 1000 }],
          R3: ['resistor', 18, 0, { ohms: 1000 }],
          F0: ['flag', 3, 0],
          F1: ['flag', 9.5, 0],
          F2: ['flag', 16.5, 0],
          F3: ['flag', 23, 0],
        },
        ['V.+', [2, 2], [2, 0], 'F0.p'],
        ['F0.p', 'R1.a'],
        ['R1.b', 'F1.p'],
        ['F1.p', 'R2.a'],
        ['R2.b', 'F2.p'],
        ['F2.p', 'R3.a'],
        ['R3.b', 'F3.p'],
        ['F3.p', [24, 0], [24, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [volts('V', [0, 12, 9])],
      say: (lab) => {
        const each = V(lab.volts('R1.a', 'R1.b'));
        return `Three equal resistors, three equal steps: ${each} + ${each} + ${each} = ${V(lab.volts('V.+'))}.`;
      },
    },
    see: ['current', 'ohms-law', 'ground', 'battery'],
  },
  {
    id: 'current',
    title: 'Current',
    icon: 'charges',
    also: 'amp amps ampere electrons flow direction conventional Kirchhoff',
    summary: 'How much electricity goes past, every second.',
    body: `
      Current is the amount of charge that goes by per second. It is counted in **amperes** (A), amps for short. On a breadboard you mostly meet thousandths of them, milliamps (mA). An LED is happy with 10 to 20 mA.

      In one loop the current is the same everywhere. What goes into a part comes out at its other end. An LED doesn't use up current: what it takes is energy, so there is less [voltage](voltage) after it. Where ways part, the current divides, and where they meet again, it adds up.

      To measure it, you have to be in its way: open the loop and put the [meter](meter) in the gap. Or lay a [clamp](clamp) round the wire, which feels the current from outside.`,
    analogy: `A river. What counts is how many litres pass under the bridge every second. A wide, slow river can carry as much as a narrow, fast one. And a mill on it takes none of the water, only some of its drop.`,
    hood: `
      One ampere is about 6.24 billion billion electrons per second. What comes to a fork leaves it again, for charge can't pile up there. That is **Kirchhoff's current law**:

      > I in = I1 + I2

      People had agreed to count current from + to − long before anybody knew of electrons. As it turned out, those go the other way: they are negative, so − pushes them off and + pulls them in. For everything you build it makes no difference. In the settings you can choose which of the two the moving dots show.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          R1: ['resistor', 11, 0, { ohms: 1000 }],
          R2: ['resistor', 11, 5, { ohms: 1000 }],
          all: ['clamp', 4.5, 2],
          one: ['clamp', 18, 0],
          two: ['clamp', 18, 5],
        },
        ['V.+', [8, 2]],
        [[8, 2], [8, 0], 'R1.a'],
        [[8, 2], [8, 5], 'R2.a'],
        ['R1.b', [21, 0], [21, 5]],
        ['R2.b', [21, 5]],
        [[21, 5], [21, 8], [2, 8], [2, 5], 'V.-'],
      ),
      knobs: [ohms('R2', [470, 10_000, 2000], 'Lower resistor')],
      say: (lab) =>
        `${A(lab.amps('R1.a'))} + ${A(lab.amps('R2.a'))} = ${A(lab.amps('V.-'))}: what comes to the fork leaves it again.`,
    },
    see: ['circuit', 'ohms-law', 'clamp', 'meter'],
  },
  {
    id: 'ohms-law',
    title: "Ohm's law",
    icon: 'resistor',
    also: 'V = I R formula calculate resistance',
    summary: 'Volts, amps and ohms: if you know two of them, you know the third.',
    body: `
      The current through a resistor is the voltage across it, divided by its resistance:

      > current = voltage ÷ resistance
      > I = V ÷ R

      Twice the push, twice the current. Twice the ohms, half of it. Turn it round, and it answers the two questions you'll ask most:

      - **Which resistor do I need?** R = V ÷ I. On a 9 V battery a red LED keeps about 2 V for itself, so 7 V are left for the resistor. For 15 mA that takes 7 V ÷ 0.015 A = 467 Ω. The nearest one you can buy is 470 Ω.
      - **How many volts does it take?** V = I × R. 20 mA through 100 Ω: that is 2 V.

      Here is a trick that saves counting zeros: volts divided by *kilo*ohms are *milli*amps.

      Not everything obeys. A [diode](diode) or an [LED](led) lets next to nothing through up to a certain voltage, and far too much above it. And a [bulb](bulb) resists ten times more when it is hot.`,
    analogy: `A garden hose. Open the tap further (more volts), and more water comes out. Pinch the hose (more ohms), and less does.`,
    hood: `
      Georg Ohm published it in 1827. In a metal the electrons are jostled by the heat all the time and bump into things after every tiny stretch. Between two bumps the voltage pulls them along a little. Pull twice as hard, and on average they drift twice as fast.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          R: ['resistor', 9, 0, { ohms: 1000, watts: 2 }],
          F: ['flag', 7, 0],
          I: ['clamp', 15.5, 0],
        },
        ['V.+', [2, 2], [2, 0], 'F.p'],
        ['F.p', 'R.a'],
        ['R.b', [18, 0], [18, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [volts('V', [0, 12, 9]), ohms('R', [100, 10_000, 1000])],
      say: (lab) =>
        `${V(lab.volts('R.a', 'R.b'))} ÷ ${R(Number(lab.part('R').props.ohms))} = ${A(lab.amps('R.a'))}`,
    },
    see: ['resistor', 'voltage', 'current', 'units'],
  },
  {
    id: 'series',
    title: 'In a row (series)',
    icon: 'wire',
    also: 'serial one after the other chain',
    summary: 'One path, one current, and the volts are shared out.',
    body: `
      Parts that follow one another on the same path are **in series**. There is only one way through, so the same current goes through all of them.

      What they share is the voltage. Their volts add up to the battery's. Resistors in a row act like a single big one:

      > R = R1 + R2 + R3

      So two of 1 kΩ make 2 kΩ, which is handy if you don't have the right value. Batteries add up as well: four AA cells in a row are 4 × 1.5 V = 6 V.

      The bad side of it is that one broken part opens [the loop](circuit) for all. That is why a single dead lamp used to put out a whole string of fairy lights.`,
    analogy: `Speed bumps on a one-way street. Every car has to get over every one of them, so each new bump slows down the whole street.`,
    hood: `
      The current I is the same in all of them, so the voltages are I × R1, I × R2 and so on. Added up that is I × (R1 + R2 + …), and from outside the whole row can't be told from one resistor with all the ohms together. A [voltage divider](divider) is nothing but such a row, with a wire to the middle.

      With [capacitors](capacitor) it is the other way round: two equal ones in a row have half the capacitance of one.`,
    figure: {
      circuit: mat(
        {
          V: ['battery', 0, 3, { kind: 'aa4' }],
          one: ['bulb', 5, 0, { kind: '6v' }],
          two: ['bulb', 14, 0, { kind: '6v' }],
          S: ['switch', 14, 5],
        },
        ['V.+', [2, 3], [2, 0], 'one.a'],
        ['one.b', [11, 0]],
        [[11, 0], 'two.a'],
        [[11, 0], [11, 5], 'S.a'],
        ['two.b', [19, 0], [19, 5]],
        ['S.b', [19, 5]],
        [[19, 5], [19, 8], [2, 8], [2, 6], 'V.-'],
      ),
      knobs: [lever('Lead the current round the second bulb', 'S', 'on')],
      say: (lab) =>
        `${V(lab.volts('one.a', 'one.b'))} + ${V(lab.volts('two.a', 'two.b'))} = ${V(lab.volts('V.+'))}, and ${A(lab.amps('one.a'))} go through ${
          lab.part('S').props.on ? 'the first' : 'both'
        }.`,
    },
    see: ['parallel', 'divider', 'ohms-law'],
  },
  {
    id: 'parallel',
    title: 'Side by side (parallel)',
    icon: 'split',
    also: 'branches next to each other',
    summary: 'Each on a path of its own: the same volts for all, and the currents add up.',
    body: `
      Parts that meet at both ends are **in parallel**. Each of them gets the full voltage, as if the others weren't there, and takes the current it needs. The battery has to deliver all of it together.

      Resistors side by side resist *less* than the smallest of them alone, for each is one more way through. Two equal ones make half:

      > R = R1 × R2 ÷ (R1 + R2)

      The sockets in a house are wired like this. Every lamp gets its full voltage, and you can switch off one and keep the others.

      Careful with LEDs side by side on *one* resistor. The one that is content with the least volts takes nearly all of the current. Give each a resistor of its own.`,
    analogy: `The checkouts in a supermarket. Open a second one, and twice as many people get through, although neither of the cashiers has become any quicker.`,
    hood: `
      What adds up is how well things let current through, which is one over the resistance:

      > 1 ÷ R = 1 ÷ R1 + 1 ÷ R2

      [Capacitors](capacitor) side by side simply add up: their plates together are one bigger plate.`,
    figure: {
      circuit: mat(
        {
          V: ['battery', 0, 3, { kind: 'aa4' }],
          one: ['bulb', 13, 0, { kind: '6v' }],
          two: ['bulb', 13, 5, { kind: '6v' }],
          S1: ['switch', 9, 0],
          S2: ['switch', 9, 5],
          all: ['clamp', 4.5, 3],
        },
        ['V.+', [7, 3]],
        [[7, 3], [7, 0], 'S1.a'],
        [[7, 3], [7, 5], 'S2.a'],
        ['S1.b', 'one.a'],
        ['S2.b', 'two.a'],
        ['one.b', [18, 0], [18, 5]],
        ['two.b', [18, 5]],
        [[18, 5], [18, 8], [2, 8], [2, 6], 'V.-'],
      ),
      knobs: [lever('Upper bulb', 'S1', 'on', true), lever('Lower bulb', 'S2', 'on', true)],
      say: (lab) =>
        `${A(lab.amps('one.a'))} + ${A(lab.amps('two.a'))} = ${A(lab.amps('V.-'))} from the battery. Whoever is on gets ${V(lab.volts('V.+'))}.`,
    },
    see: ['series', 'current', 'led'],
  },
  {
    id: 'divider',
    title: 'Voltage divider',
    icon: 'layers',
    also: 'potential divider split half Thévenin',
    summary: 'Two resistors in a row, and between them any voltage you like.',
    body: `
      Put two resistors in a row between + and −, and look at the place where they meet. The same current goes through both, so each keeps a share of the volts that matches its ohms:

      > V middle = V × R lower ÷ (R upper + R lower)

      Two equal ones give half. If the lower one is small, the middle is close to 0 V. If it is big, the middle is close to +.

      Let one of the two change by itself, and you have a sensor that speaks in volts. A [light sensor](ldr) or a [thermistor](ntc) needs just one more resistor. A [potentiometer](pot) is a whole divider with a knob.

      A divider is good for *telling* something, not for *feeding* it. Whatever you connect to the middle takes current too, and pulls the voltage down. It should resist at least ten times as much as the lower resistor. For a lamp or a motor, take a [regulator](regulator).`,
    analogy: `The landing on a staircase. How high it is depends only on how many steps there are below it and how many above.`,
    hood: `
      Seen from outside, a divider looks just like a battery with a resistor behind it: the voltage you worked out, behind both resistors side by side (**Thévenin's theorem**).

      Two of 10 kΩ on 9 V are like 4.5 V behind 5 kΩ. Connect something with 10 kΩ, and the voltage drops from 4.5 V to 3 V.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          up: ['resistor', 4, 0, { ohms: 10_000 }],
          low: ['resistor', 14, 0, { ohms: 10_000 }],
          F: ['flag', 12, 0],
          S: ['switch', 11, 5],
          load: ['resistor', 15, 5, { ohms: 10_000 }],
        },
        ['V.+', [2, 2], [2, 0], 'up.a'],
        ['up.b', [9, 0]],
        [[9, 0], 'F.p'],
        ['F.p', 'low.a'],
        ['low.b', [21, 0], [21, 5]],
        [[9, 0], [9, 5], 'S.a'],
        ['S.b', 'load.a'],
        ['load.b', [21, 5]],
        [[21, 5], [21, 8], [2, 8], [2, 5], 'V.-'],
      ),
      knobs: [
        ohms('up', [1000, 100_000, 10_000], 'Left resistor'),
        ohms('low', [1000, 100_000, 10_000], 'Right resistor'),
        lever('Connect something with 10 kΩ', 'S', 'on'),
      ],
      say: (lab) => {
        const [up, low] = [Number(lab.part('up').props.ohms), Number(lab.part('low').props.ohms)];
        const sum = `9 V × ${R(low)} ÷ (${R(up)} + ${R(low)}) = ${V((9 * low) / (up + low))}`;
        return lab.part('S').props.on
          ? `It should be ${V((9 * low) / (up + low))}, but the third resistor pulls it down to ${V(lab.volts('F.p'))}.`
          : sum;
      },
    },
    see: ['pot', 'ldr', 'ntc', 'series'],
  },
  {
    id: 'power',
    title: 'Power',
    icon: 'power',
    also: 'watt watts energy joule mAh capacity',
    summary: 'Volts times amps: how much energy goes over every second.',
    body: `
      > power = voltage × current
      > P = V × I

      Power is counted in **watts** (W). One watt is one joule of energy per second. A 9 V battery that gives 15 mA delivers 0.135 W, or 135 mW.

      What becomes of it depends on the part: light, sound, motion, and always some [heat](heat). In a resistor all of it turns into heat, and you can work it out from the volts or from the amps alone:

      > P = V² ÷ R = I² × R

      Mind the square. Twice the voltage is *four* times the heat.

      Every part can stand only so much. The usual small resistors are made for a quarter of a watt. So before you connect one straight to a battery, do the sum.`,
    analogy: `A water wheel. How strong it is depends on how much water comes (the current) and on how far it falls (the voltage). A little water from high up does as much as a lot of water from low down.`,
    hood: `
      Energy is power times time. The label on a battery counts it in milliampere-hours: an AA cell with 2500 mAh gives 25 mA for a hundred hours. At 1.5 V that is 3.75 watt-hours, or 13,500 joules: enough to lift a grown-up by almost twenty metres.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 5, limit: 1 }],
          R: ['resistor', 9, 0, { ohms: 220 }],
          F: ['flag', 7, 0],
          I: ['clamp', 15.5, 0],
        },
        ['V.+', [2, 2], [2, 0], 'F.p'],
        ['F.p', 'R.a'],
        ['R.b', [18, 0], [18, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [volts('V', [0, 15, 5])],
      say: (lab) => {
        const [v, i] = [lab.volts('R.a', 'R.b'), lab.amps('R.a')];
        const watts = v * i;
        return `${V(v)} × ${A(i)} = ${W(watts)}. ${
          lab.broken.length
            ? 'That was too much.'
            : watts > 0.25
              ? `That is ${(watts / 0.25).toFixed(1)} times what this resistor is made for.`
              : 'This resistor is made for 250 mW.'
        }`;
      },
    },
    see: ['heat', 'voltage', 'current', 'battery'],
  },
  {
    id: 'heat',
    title: 'Heat',
    icon: 'smoke',
    also: 'temperature hot burn burnt smoke overheat rating thermal cooling heatsink',
    summary: 'Where the lost energy goes, and why parts burn out.',
    body: `
      Every watt that doesn't leave a part as light, sound or motion stays in it as heat, and can only get out through its skin. So the part gets hotter, until as much heat leaves as comes in.

      How hot that is depends on its size. A quarter-watt resistor gets 340 °C hotter for every watt, a one-watt one only 85 °C.

      On this bench every part has a temperature. Above what it is made for, it starts to glow, and the bench warns you. Still hotter it smokes, and then it breaks. If it is only a little too much, that takes a while. If it is far too much, you hardly have time to look.

      What helps:

      - less current, with a bigger [resistor](resistor)
      - fewer volts
      - a part that is made for more [power](power)
      - several parts that share the load`,
    analogy: `A bath with the tap running and the plug pulled. The water rises until as much runs out as comes in. Open the tap further, and it settles higher, or it spills over the edge.`,
    hood: `
      > temperature = room + watts × °C per watt

      It gets there on the same curve as a [capacitor that fills up](rc): quickly at first, then ever more slowly. For a quarter-watt resistor the time constant is about six seconds.

      Real parts are a bit more complicated. Their silicon warms up in thousandths of a second, and the case around it in seconds. Here every part is one lump of heat, which gets the important things right: how hot it ends up, and that a gross overload kills at once.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          R: ['resistor', 9, 0, { ohms: 220 }],
          F: ['flag', 7, 0],
        },
        ['V.+', [2, 2], [2, 0], 'F.p'],
        ['F.p', 'R.a'],
        ['R.b', [18, 0], [18, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [
        volts('V', [0, 20, 9]),
        choice('Made for', 'R', 'watts', '0.25', [
          ['0.125', '⅛ W'],
          ['0.25', '¼ W'],
          ['0.5', '½ W'],
          ['1', '1 W'],
          ['2', '2 W'],
        ]),
      ],
      say: (lab) => {
        const { celsius = 25 } = lab.read('R');
        const watts = lab.volts('R.a', 'R.b') * lab.amps('R.a');
        if (lab.broken.length) return 'Above 350 °C its film gave out. Now it is an open gap in the loop.';
        return `${W(watts)} are heating it. It is at ${Math.round(celsius)} °C, and made for up to 110 °C.`;
      },
    },
    see: ['power', 'resistor', 'fuse', 'short-circuit'],
  },
  {
    id: 'polarity',
    title: 'Plus and minus',
    icon: 'battery',
    also: 'polarity wrong way round backwards reversed anode cathode orientation',
    summary: "Some parts don't care which way round they are. Others mind a great deal.",
    body: `
      **They don't mind:** resistors, small capacitors, coils, bulbs, fuses, switches, light sensors and thermistors. A motor just turns the other way.

      **They only block:** [diodes](diode), [LEDs](led) and buzzers. The wrong way round, nothing happens. Turn them round, and they work.

      **They break:** [electrolytic capacitors](electrolytic), which heat up and pop, and chips, which burn. Check those twice before you switch on.

      How to tell which end is which:

      - LED: the long leg is +. On the − side the rim is flat.
      - Diode: the stripe is on the − side, where current comes out.
      - Electrolytic: the stripe is on the − side.
      - Chips: a notch marks the end where leg 1 is.`,
    analogy: `Socks and shoes. A sock fits on either foot. A shoe doesn't.`,
    hood: `
      What minds is built differently at its two ends: two sorts of silicon that meet, or a skin of oxide on only one of two foils. What doesn't mind is the same all the way through, like the carbon in a resistor.`,
    figure: {
      circuit: mat(
        {
          G: ['generator', 0, 3, { wave: 'sine', hz: 1, vpp: 0, offset: 5 }],
          R: ['resistor', 5, 0, { ohms: 100 }],
          red: ['led', 13, 0, { color: 'red' }],
          // (Head down, so that its + is on the other side.)
          blue: ['led', 14, 4, { color: 'blue' }, 2],
        },
        ['G.+', [2, 3], [2, 0], 'R.a'],
        ['R.b', 'red.a'],
        ['red.a', 'blue.k'],
        ['red.k', [14, 2]],
        [[14, 2], 'blue.a'],
        [[14, 2], [18, 2], [18, 9], [2, 9], [2, 6], 'G.-'],
      ),
      knobs: [dial('Voltage', ['G', 'offset'], [-6, 6, 5], 'V')],
      say: (lab) => {
        const v = Number(lab.part('G').props.offset);
        const lit = lab.light('red') > 0.05 ? 'red' : lab.light('blue') > 0.05 ? 'blue' : '';
        if (!lit) return `At ${V(v)} neither of them has enough volts to shine.`;
        return `At ${V(v)} the ${lit} one is the right way round, and shines. The other one blocks.`;
      },
    },
    see: ['diode', 'led', 'electrolytic', 'bridge'],
  },
  {
    id: 'short-circuit',
    title: 'Short circuit',
    icon: 'warning',
    also: 'short shorted overload',
    summary: 'A way from + to − with next to nothing in it. The battery gives all it has.',
    body: `
      A bare wire from + to −, two legs that touch, one leg in the wrong hole: as soon as there is a way round everything that resists, all of the current takes it. Only the battery itself still holds it back, and not by much. The 9 V battery here gives more than 5 A, the pack of four AA cells almost 10 A.

      Everything else gets nothing: the voltage breaks down, and the lights go out. All the energy turns into [heat](heat), in the wires and in the battery.

      With real batteries, take it apart at once. Wires get hot enough to burn you, and a shorted lithium battery can catch fire. A [fuse](fuse), or a [bench supply](supply) with a low limit, saves you from that.

      Here it is a fine thing to try. Nobody gets hurt.`,
    analogy: `A burst water main. All the water rushes out there, and not a drop reaches the taps in the houses.`,
    hood: `
      What is left is the battery's own resistance, inside it. For the 9 V battery that is 1.7 Ω:

      > I = 9 V ÷ 1.7 Ω = 5.3 A
      > P = 9 V × 5.3 A = 48 W

      That is as much as a soldering iron, inside something that you can hide in your hand.`,
    figure: {
      circuit: mat(
        {
          V: ['battery', 0, 2, { kind: '9v' }],
          F: ['flag', 7, 0],
          R: ['resistor', 9, 0, { ohms: 470 }],
          L: ['led', 15, 0, { color: 'red' }],
          I: ['clamp', 8, 5],
          S: ['switch', 12, 5],
        },
        ['V.+', [4, 2]],
        [[4, 2], [4, 0], 'F.p'],
        ['F.p', 'R.a'],
        ['R.b', 'L.a'],
        ['L.k', [18, 0], [18, 5]],
        [[4, 2], [4, 5], 'S.a'],
        ['S.b', [18, 5]],
        [[18, 5], [18, 8], [2, 8], [2, 5], 'V.-'],
      ),
      knobs: [lever('Make a short circuit', 'S', 'on')],
      say: (lab) =>
        lab.part('S').props.on
          ? `${A(lab.amps('S.a'))} run through the switch, and only ${V(lab.volts('V.+'))} are left for the LED.`
          : `The LED takes ${A(lab.amps('L.a'))}, and the battery hardly notices.`,
    },
    see: ['fuse', 'battery', 'supply', 'heat'],
  },
];
