/** Things worth knowing that fit nowhere else. */
import { COLOR_NAMES } from '../../engine/units';
import type { GuideEntry } from './types';

export const KNOW: GuideEntry[] = [
  {
    id: 'units',
    title: 'Units and small letters',
    icon: 'info',
    also: 'milli micro nano pico kilo mega prefix SI farad henry hertz lux joule',
    summary: 'What mA, kΩ and µF mean, and who they are named after.',
    body: `
      The letter in front says how many zeros to put in, so that nobody has to count them:

      - **M** (mega): a million. 1 MΩ = 1,000,000 Ω
      - **k** (kilo): a thousand. 1 kΩ = 1000 Ω
      - **m** (milli): a thousandth. 1 mA = 0.001 A
      - **µ** (micro): a millionth. 1 µF = 0.000 001 F
      - **n** (nano): a thousandth of that. 1000 nF = 1 µF
      - **p** (pico): and once more. 1000 pF = 1 nF

      Mind big and small letters: between 1 mΩ and 1 MΩ there are nine zeros.

      In your head, these are the ones to know:

      > V ÷ kΩ = mA
      > kΩ × µF = ms
      > MΩ × µF = s`,
    analogy: `Grams and kilograms, metres and kilometres. It is the same trick, only that electronics needs it for much smaller things as well.`,
    hood: `
      Capital letters in a unit mean that it is named after somebody. Volta built the first battery, in 1800. Ohm found his law, Faraday the way from magnetism to electricity, and Hertz the radio waves.

      On paper, resistors are often written without the Ω, and with the letter in place of the point: 4k7 is 4.7 kΩ. A point is easily overlooked, a k isn't.`,
    table: () => ({
      head: ['What', 'Unit', 'Named after'],
      rows: [
        ['Voltage', 'volt (V)', 'Alessandro Volta'],
        ['Current', 'ampere (A)', 'André-Marie Ampère'],
        ['Resistance', 'ohm (Ω)', 'Georg Simon Ohm'],
        ['Power', 'watt (W)', 'James Watt'],
        ['Energy', 'joule (J)', 'James Prescott Joule'],
        ['Charge', 'coulomb (C)', 'Charles-Augustin de Coulomb'],
        ['Capacitance', 'farad (F)', 'Michael Faraday'],
        ['Inductance', 'henry (H)', 'Joseph Henry'],
        ['Frequency', 'hertz (Hz)', 'Heinrich Hertz'],
        ['Light on a surface', 'lux (lx)', 'the Latin word for light'],
      ],
    }),
    see: ['ohms-law', 'power', 'colour-code'],
  },
  {
    id: 'colour-code',
    title: 'Colour bands',
    icon: 'resistor',
    also: 'color code stripes resistor bands E12 E24 tolerance brown red orange',
    summary: "How to read a resistor's value from its stripes.",
    body: `
      Resistors are too small for numbers, so they wear stripes. Hold it so that the last band, the gold one, is on the right. Then read from the left:

      - the first two bands are two digits
      - the third says how many zeros come after them
      - the last one says how exact it is: gold means that it can be 5 % off, silver 10 %

      Yellow, violet, brown and gold: 4, 7, one zero. That is 470 Ω, give or take 5 %.

      More exact resistors have five bands. There the first *three* are digits, and the last one is mostly brown, for 1 %.

      If you can't make out the colours, there is no shame in it. Measure with a [meter](meter). Many people do so every time.`,
    analogy: `To remember the order: it starts in the dark with black and brown, goes once through the rainbow from red to violet, and fades out over grey to white.`,
    hood: `
      Why 47, and not 50? Since every resistor may be a bit off, it makes no sense to offer 100, 101 and 102 Ω. In the E12 series each value is about a fifth more than the one before, so that there are no gaps, and hardly any overlap, with parts that are 10 % off:

      > 10 12 15 18 22 27 33 39 47 56 68 82

      After that it starts over, with one more zero.`,
    figure: 'bands',
    table: () => ({
      head: ['Colour', 'Digit', 'Zeros'],
      rows: [
        ...COLOR_NAMES.map((name, k) => [name, String(k), k === 0 ? 'none' : String(k)]),
        ['gold', '', 'divide by 10'],
        ['silver', '', 'divide by 100'],
      ],
    }),
    see: ['resistor', 'units', 'meter'],
  },
  {
    id: 'schematics',
    title: 'Reading a schematic',
    icon: 'schematic',
    also: 'circuit diagram symbols drawing plan',
    summary: 'The map of a circuit: what is joined to what, and nothing else.',
    body: `
      The bench shows where things lie. A schematic shows what is *connected*, and leaves out everything else: how long the wires are, which hole you used, where the board ends. Press \`2\` on the bench, and it is drawn for you.

      - Lines are wires. Everything along one line is the same point.
      - Where lines join, there is a dot. Where they cross without one, they have nothing to do with each other.
      - High voltages are at the top and 0 V at the bottom, so current flows downwards.
      - Every [ground](ground) symbol is the same place, even if no line leads there.

      When you build from a schematic, go line by line, not part by part. Ask: which legs are on this line? Put all of those into the same strip of the [breadboard](breadboard).`,
    analogy: `The map of an underground railway. It doesn't show the distances or the streets above, only which stations are on which line, and where you can change.`,
    hood: `
      The app works it out from your wiring. It collects everything that is joined by metal into one *net*, puts the parts in order from high to low voltage, and then looks for the way with the fewest crossings.

      Some symbols tell you how the thing works. The arrow in a diode shows which way current can go. The gap in a capacitor is really there. And the gate of a MOSFET doesn't touch the rest.`,
    figure: 'symbols',
    see: ['circuit', 'ground', 'breadboard'],
  },
  {
    id: 'how-real',
    title: 'How real is this bench?',
    icon: 'eye',
    also: 'simulation accuracy limits SPICE tolerance model honest',
    summary: 'What the simulation takes into account, and what it leaves out.',
    body: `
      Nothing here is scripted. The bench solves the laws of electricity for *your* circuit, step by step, with the data of real parts. That includes the unpleasant bits: batteries sag and run down, coils kick, parts get hot and break, and a [meter](meter) disturbs what it measures.

      This is what it leaves out:

      - **Tolerances.** A 220 Ω resistor has 220 Ω here. A real one may be 5 % off.
      - **Bad contacts.** Wires and breadboards are perfect here. Real ones wobble.
      - **The surroundings.** There is no hum from the mains and no radio. An LED next to a light sensor doesn't shine on it: how bright it is, you decide.
      - **What heat does to values.** Parts warm up and burn. But apart from light bulbs, only the ones made to feel the temperature change their values with it.
      - **The insides of chips.** They behave like the real ones at their legs, but there are no transistors in there.
      - **Too much at an input.** The inputs of a chip put up with any voltage here, and so does the base of a transistor the wrong way round. Real ones break: stay between 0 V and the supply.
      - **Bounce.** Real switches chatter for a few thousandths of a second. These don't.`,
    analogy: `A flight simulator. It is good enough to learn how to fly, and you can crash as often as you like. It just doesn't smell of kerosene.`,
    hood: `
      Every part says how much current it lets through at which voltage. For every point of the circuit the bench then looks for the voltage at which as much current comes in as goes out. If something jumps, it goes on in steps of a millionth of a second or less. If nothing happens, a few thousandths are enough.

      Engineers call this *nodal analysis*, and programs of this kind *SPICE*, after the first famous one, from Berkeley in the 1970s.`,
    see: ['for-real', 'heat', 'current'],
  },
  {
    id: 'for-real',
    title: 'When you build it for real',
    icon: 'hand',
    also: 'safety danger mains electricity shock soldering static ESD lithium',
    summary: 'A few rules that real parts insist on, and so do fingers.',
    body: `
      What works here usually works on a real breadboard as well. A few things are different when there is no undo:

      - **Leave the mains alone.** What comes out of the wall can kill. Learn with batteries and with USB power, and never open anything that is plugged in.
      - **Take the battery off before you change anything.** Most parts die while somebody is just quickly moving a wire.
      - **Never short a battery**, least of all a lithium one. They catch fire.
      - **If it is hot or it smells, unplug first** and think afterwards. Don't touch it, and don't breathe in the smoke.
      - **Large capacitors stay charged** after the power is off.
      - **Look up the legs.** The same part from another maker can have them in another order. It is in the data sheet, on the first page or two.
      - **Your fingers carry static.** It can punch through the gate of a [MOSFET](nmos) without you feeling anything. Touch something metal and earthed first.
      - **Wear glasses** when you cut legs short. The ends fly.`,
    analogy: `Learning to drive on an empty car park. It is the same car and the same pedals. The road just doesn't forgive as much.`,
    hood: `
      Why is a 9 V battery harmless? Because skin resists, usually by many thousands of ohms. Nine volts drive far less than a milliamp through you, too little to feel. With the 230 V of the mains it is more than twenty-five times as much, and wet skin resists far less. A few hundredths of an ampere through the chest can stop a heart.`,
    see: ['how-real', 'short-circuit', 'fuse', 'polarity'],
  },
];
