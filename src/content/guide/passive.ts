/** Resistors and friends. */
import { formatSI } from '../../engine';
import { heatSpec } from '../../engine/parts/heat';
import { choice, dial, lever, loose, ohms, volts } from './figures';
import type { GuideEntry } from './types';

export const PASSIVE: GuideEntry[] = [
  {
    id: 'resistor',
    title: 'Resistor',
    part: 'resistor',
    also: 'pull-up pull-down ohm carbon film quarter watt',
    summary: 'It holds the current back, and takes the volts that are left over.',
    body: `
      The most common part of all, and the simplest. The more volts across it, the more current it lets through, exactly in step: that is [Ohm's law](ohms-law). Neither end is + or −.

      What it is good for:

      - holding down the current of an [LED](led)
      - [dividing a voltage](divider)
      - pulling a wire gently to + or −, so that it isn't left hanging in the air: a *pull-up* or *pull-down*, usually of 10 kΩ
      - setting the pace for a [capacitor](rc)

      Its value is on it, in [coloured bands](colour-code).

      What it takes, it turns into [heat](heat). The small ones here are made for a quarter of a watt. If the sum says more than that, take a bigger one, or share the work between two.`,
    analogy: `A corridor full of people. The longer and the narrower it is, the harder it is to get through. And everybody gets warm on the way.`,
    hood: `
      > V = I × R
      > P = I² × R

      In a wire the electrons run into something every now and then, and lose what the voltage gave them: that is where the heat comes from. In the carbon film of a resistor they do so far more often than in copper.`,
    figure: {
      circuit: loose(
        { V: ['supply', { volts: 5, limit: 3 }], R: ['resistor', { ohms: 220 }] },
        'V.+ R.a',
        'R.b V.-',
      ),
      inside: 'R',
      knobs: [volts('V', [0, 20, 5]), ohms('R', [47, 10_000, 220])],
    },
    table: () => ({
      head: ['Made for', 'Gets hotter by', 'Full load is reached at 1 kΩ with'],
      rows: [0.125, 0.25, 0.5, 1, 2].map((w) => [
        `${{ 0.125: '⅛', 0.25: '¼', 0.5: '½' }[w] ?? w} W`,
        `${Math.round(heatSpec('resistor', { watts: w })!.rth)} °C per watt`,
        formatSI(Math.sqrt(w * 1000), 'V', 2),
      ]),
    }),
    see: ['ohms-law', 'colour-code', 'power', 'pot'],
  },
  {
    id: 'pot',
    title: 'Potentiometer',
    part: 'pot',
    also: 'knob variable resistor trimmer volume wiper taper logarithmic pot',
    summary: 'A knob that gives you any voltage between its two ends.',
    body: `
      The two outer legs are the ends of a strip of resistance. The middle one, the **wiper**, slides along it when you turn the knob.

      - With all three legs in use it is a [voltage divider](divider) with a knob: + at one end, − at the other, and the middle gives you everything in between.
      - With only two of them, one end and the middle, it is a resistor that you can turn.

      Mind the ends. Turned all the way, there is next to nothing between the wiper and that end. So put a fixed resistor in the same path if something like an [LED](led) hangs on it.

      For volume knobs there are *logarithmic* ones. Ears hear in multiples, so at half a turn such a knob only gives about a tenth.`,
    analogy: `A lift between the cellar and the roof. You can stop it at any height you like.`,
    hood: `
      > V wiper = V × how far it is turned

      That is true as long as next to nothing is taken from the wiper. If something draws current, only a part of the strip has to carry it, and that part can get [too hot](heat) although the knob as a whole is far from its quarter of a watt.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          K: ['pot', { ohms: 10_000, turn: 0.3 }],
          R: ['resistor', { ohms: 1e7 }],
        },
        'V.+ K.b',
        'K.a V.-',
        'K.w R.a',
        'R.b V.-',
      ),
      inside: 'K',
      knobs: [
        dial('Knob', ['K', 'turn'], [0, 1, 0.3], '%'),
        choice('Kind', 'K', 'taper', 'linear', [
          ['linear', 'Even (linear)'],
          ['log', 'For volume (logarithmic)'],
        ]),
      ],
    },
    see: ['divider', 'resistor', 'opamp'],
  },
  {
    id: 'capacitor',
    title: 'Capacitor',
    part: 'capacitor',
    also: 'condenser ceramic 104 decoupling bypass coupling farad',
    summary: 'It stores a little charge. Changes get through it, a steady current does not.',
    body: `
      Two plates that never touch. Push electrons onto one of them, and they drive just as many away from the other. That goes on until the plates have the same voltage as whatever pushes, and then nothing flows any more.

      What it is good for:

      - **Storing.** It gives back in an instant what it has taken.
      - **Smoothing.** 100 nF right next to a chip catch the short dips when the chip suddenly wants more.
      - **Letting only changes through.** A signal passes, the steady voltage underneath stays behind.
      - **Keeping time**, together with a [resistor](rc).

      One farad is huge, so you'll meet µF, nF and pF ([what is that?](units)). These little ones don't mind which way round they are. If you need more than some µF, take an [electrolytic](electrolytic), which does.

      The voltage on it is the most it can stand. Above that, a spark breaks through between the plates.`,
    analogy: `A pipe with a rubber sheet stretched across it. No water gets through. But push on one side, and it bulges out on the other. To and fro works very well. On and on doesn't.`,
    hood: `
      > charge = C × V
      > current = C × volts per second
      > energy = ½ × C × V²

      The current goes with how quickly the voltage *changes*. So a capacitor is an open gap for steady current, and nearly a piece of wire for very quick signals. In between it resists like this:

      > 1 ÷ (2 × π × f × C)

      100 nF are 1600 Ω at 1 kHz, and only 1.6 Ω at 1 MHz.`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 9, limit: 1 }],
          R: ['resistor', { ohms: 100_000 }],
          C: ['capacitor', { farads: 1e-5 }],
        },
        'V.+ R.a',
        'R.b C.a',
        'C.b V.-',
      ),
      inside: 'C',
      knobs: [volts('V', [0, 20, 9])],
    },
    see: ['electrolytic', 'rc', 'inductor', 'waves'],
    scenarios: ['organ'],
  },
  {
    id: 'electrolytic',
    title: 'Electrolytic capacitor',
    part: 'electrolytic',
    also: 'elco condenser can big storage smoothing ESR vent pop',
    summary: 'A lot of capacitance in a small can, with a + and a −.',
    body: `
      A [capacitor](capacitor) for the heavy work: smoothing the voltage of a power supply, keeping a light on for a while, waiting for whole seconds.

      It is only this small because one of its plates is a liquid, and the insulation is a skin of oxide, thinner than anything you could cut. That has its price. Mind two things:

      - **Which way round.** The stripe is on the − side, and the long leg is +. The wrong way round the skin dissolves. The capacitor lets current through, gets hot and boils, and in the end its top bursts open.
      - **How many volts.** Never go above the number on the can, and better stay well below. For 9 V, take one for 16 V.

      A big one keeps its charge long after the power is off. Think of that before you reach into a real circuit.`,
    analogy: `A rain butt. It fills up when there is plenty, and gives when nothing comes. How quickly depends on the pipes, and how long it lasts on its size.`,
    hood: `
      A capacitor holds more if its plates are larger and closer together. The foil inside is etched, full of tiny pits, so it has far more surface than you would think. And the oxide on it could hardly be thinner.

      Its liquid conducts, but not as well as metal. So it always has a bit of resistance in series, called ESR. For very quick changes a small ceramic one next to it does better.

      > 1000 µF × 1 kΩ = 1 s`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          S: ['slide', { right: true }],
          R: ['resistor', { ohms: 1000 }],
          C: ['electrolytic', { farads: 1e-3, volts: 16 }],
        },
        'V.+ S.b',
        'S.a V.-',
        'S.c R.a',
        'R.b C.+',
        'C.- V.-',
      ),
      inside: 'C',
      knobs: [lever('Fill it up', 'S', 'right', true)],
    },
    see: ['capacitor', 'rc', 'polarity', 'bridge'],
  },
  {
    id: 'inductor',
    title: 'Inductor (coil)',
    part: 'inductor',
    also: 'coil choke solenoid magnetic field henry flyback kick back-EMF spike',
    summary: 'A coil that keeps its current going, whatever it takes.',
    body: `
      It is only wire, wound around a core. For a steady current it is just that: wire. But it resists every *change*.

      - Switch on, and the current grows bit by bit, although the full voltage is there at once.
      - Switch off, and the current wants to go on. If there is no way for it, the coil raises the voltage until there is one: by a spark in the switch, or through a transistor that dies of it.

      That kick can be a hundred volts, out of a 9 V battery. So whatever has a coil in it, like a [relay](relay) or a [motor](motor), gets a [diode](diode) across it. The current can run round through that until it has died down.

      Where the kick is wanted, it is worth a lot. The chargers and power supplies in every household work with it. Together with a [capacitor](capacitor) a coil picks out one frequency from all of them, as in a radio.`,
    analogy: `A heavy roundabout on a playground. It takes a while to get it going, and then it wants to go on. Try to stop it all at once, and something gives.`,
    hood: `
      > voltage = L × amps per second

      10 mH, and 20 mA that stop within a millionth of a second: that makes 200 V.

      The energy sits in the magnetic field: ½ × L × I². A field can't vanish without leaving its energy somewhere, and that is the reason for all of this.

      It is the mirror image of a capacitor. That one keeps its *voltage*, a coil keeps its *current*.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: 'aa4' }],
          S: ['slide', { right: true }],
          R: ['resistor', { ohms: 47, watts: 2 }],
          L: ['inductor', { henries: 0.1 }],
        },
        'V.+ S.b',
        'S.a V.-',
        'S.c R.a',
        'R.b L.a',
        'L.b V.-',
      ),
      inside: 'L',
      speed: 1 / 500,
      knobs: [lever('Switch it on', 'S', 'right', true)],
    },
    see: ['relay', 'motor', 'diode', 'capacitor'],
  },
];
