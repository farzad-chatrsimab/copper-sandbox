/** What you measure with, and what makes the signals to measure. */
import { formatSI } from '../../engine';
import { GENERATOR, METER } from '../../engine/parts/models';
import { A, R, V } from '../words';
import { choice, dial, loose, mat, ohms, volts } from './figures';
import type { GuideEntry } from './types';

export const INSTRUMENTS: GuideEntry[] = [
  {
    id: 'meter',
    title: 'Multimeter',
    part: 'meter',
    also: 'DMM voltmeter ammeter ohmmeter continuity beep measure probe leads',
    summary: 'Measures volts, ohms and amps, as long as its dial is in the right place.',
    body: `
      The black lead always goes to COM. Where the red one goes, and what you do with them, depends on the question:

      - **How many volts?** Dial to V, and touch two points while the circuit is running. The meter hardly takes anything, so you can touch whatever you like.
      - **How many amps?** Now the current has to go *through* the meter. Open the loop in one place and put the meter in the gap.
      - **How many ohms?** Take the power off first, and best take the part out as well. The meter sends a small current of its own through it.
      - **Is it connected?** On continuity (•))) it beeps if there is a good way from one lead to the other. No tool finds a loose wire faster.
      - **Is this diode all right?** On diode test (▶|) it shows the volts at which it starts to conduct.

      A minus sign only means that the leads are the other way round.

      The classic mistake: measure amps, and then forget to turn the dial and put the red lead back. On amps, a meter is next to a piece of wire. Touch the two ends of a battery with that, and its [fuse](fuse) is gone.`,
    analogy: `Volts are like taking somebody's temperature: you touch, and read. Amps are like counting the people who go through a door: you have to stand in the doorway.`,
    hood: `
      In truth it can only measure one thing: a small voltage. For amps it lets the current run through a very small resistor and measures the volts across it. For ohms it pushes a known current through your part and does the same.

      On volts it is a 10 MΩ resistor. If what you measure sits behind a few megaohms itself, the meter pulls it down, and shows less than there was before it came.`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 9, limit: 1 }],
          R: ['resistor', { ohms: 1000, watts: 1 }],
          M: ['meter', { dial: 'vdc' }],
        },
        'V.+ R.a',
        'R.b M.v',
        'M.com V.-',
      ),
      inside: 'M',
      knobs: [
        choice('Dial', 'M', 'dial', 'vdc', [
          ['vdc', 'Volts (V=)'],
          ['ma', 'Milliamps (mA)'],
          ['off', 'Off'],
        ]),
        volts('V', [0, 20, 9]),
      ],
    },
    table: () => ({
      head: ['Dial', 'What the meter is for your circuit'],
      rows: [
        ['Volts', formatSI(METER.volts, 'Ω')],
        ['Milliamps', `${formatSI(METER.milli, 'Ω')}, and a ${formatSI(METER.fuse, 'A')} fuse`],
        ['10 A jack', formatSI(METER.amps, 'Ω')],
        ['Continuity', `beeps below ${formatSI(METER.beep[0], 'Ω')}`],
      ],
    }),
    see: ['voltage', 'current', 'flag', 'scope'],
  },
  {
    id: 'scope',
    title: 'Oscilloscope',
    part: 'scope',
    also: 'oscilloscope trigger time base channel trace DSO',
    summary: 'Draws a voltage as it changes in time.',
    body: `
      A meter gives you a number. A scope gives you a picture, with time from left to right and volts from bottom to top. What is far too quick for your eyes stands still on its screen.

      - **Time per square** is how much time fits in. For a 100 Hz wave, 2 ms are a good start: five squares for each round.
      - **Volts per square** is how much it magnifies.
      - **The trigger** makes the picture stand still. The scope waits until the voltage climbs past the trigger level, and starts to draw just then, every time. So it always catches the wave at the same spot.
      - **Two channels** let you compare: what goes in, and what comes out.

      Clip channel 1 to the point you want to see, and the ground clip to 0 V. If you are lost, press **Auto**, and it finds the settings by itself.`,
    analogy: `The needle that draws an earthquake on a strip of moving paper. The needle goes up and down with the signal, and the paper is time.`,
    hood: `
      Each channel is a resistor of 1 MΩ to 0 V, so it takes a millionth of an amp for every volt. That hardly ever matters, except behind very big resistors.

      What happens only once, like the kick of a coil, needs the trigger mode **Normal**. Then the scope waits as long as it takes, and holds on to what it has caught.`,
    figure: {
      circuit: mat(
        {
          G: ['generator', 0, 8, { wave: 'triangle', hz: 10, vpp: 6 }],
          S: ['scope', 9, 6, { time: 0.02, volts1: 2, zero1: 0, level: 0, mode: 'auto' }],
        },
        ['G.+', [9, 8], 'S.1'],
        ['S.gnd', [13, 11], 'G.-'],
      ),
      knobs: [
        choice('Time per square', 'S', 'time', '0.02', [
          ['0.005', '5 ms'],
          ['0.01', '10 ms'],
          ['0.02', '20 ms'],
          ['0.05', '50 ms'],
        ]),
        choice('Volts per square', 'S', 'volts1', '2', [
          ['1', '1 V'],
          ['2', '2 V'],
          ['5', '5 V'],
        ]),
        dial('Trigger level', ['S', 'level'], [-4, 4, 0], 'V'),
      ],
      say: (lab) =>
        Math.abs(Number(lab.part('S').props.level)) > 3
          ? 'The wave never gets as far as the trigger level, so the scope no longer knows when to start.'
          : 'The wave comes round every 0.1 s. Count the squares, and multiply.',
    },
    see: ['waves', 'generator', 'meter', 'rc'],
  },
  {
    id: 'generator',
    title: 'Function generator',
    part: 'generator',
    also: 'signal wave sine square triangle ramp duty offset frequency 50 ohm',
    summary: 'Makes a voltage that goes up and down, as fast and as far as you like.',
    body: `
      It makes the [waves](waves) that you try out a circuit with. Send a known one in, and look with a [scope](scope) at what comes out.

      - **Shape:** sine, square, triangle or ramp.
      - **Frequency:** from one wave in a hundred seconds to a million a second.
      - **Bottom to top:** how high the wave is, 20 V at most.
      - **Middle:** moves the whole wave up or down. Without it, half of the wave is below zero, which many chips don't like.
      - **Time spent high:** for a square, how long it stays up. Quick squares like that can dim an LED.

      It isn't a power supply. There are 50 Ω inside, so anything that takes real current pulls its voltage down.`,
    analogy: `Somebody who moves a slider up and down for you, always in the same rhythm, and never gets tired.`,
    hood: `
      The 50 Ω are there on purpose. Very quick signals travel along a cable like a wave along a rope, and at the end they bounce back, unless there is something that swallows them. Cables for such signals are made for 50 Ω, and so is everything that is connected to them.

      The sum is that of a [divider](divider). With another 50 Ω connected, half of the voltage is left.`,
    figure: {
      circuit: mat(
        {
          G: ['generator', 0, 4, { wave: 'sine', hz: 0.5, vpp: 6, offset: 3 }],
          R: ['resistor', 8, 2, { ohms: 220 }],
          F: ['flag', 5, 2],
          L: ['led', 15, 2, { color: 'yellow' }],
        },
        ['G.+', [2, 4], [2, 2], 'F.p'],
        ['F.p', 'R.a'],
        ['R.b', 'L.a'],
        ['L.k', [18, 2], [18, 8], [2, 8], [2, 7], 'G.-'],
      ),
      knobs: [
        choice('Shape', 'G', 'wave', 'sine', [
          ['sine', 'Sine'],
          ['square', 'Square'],
          ['triangle', 'Triangle'],
          ['ramp', 'Ramp'],
        ]),
        dial('Frequency', ['G', 'hz'], [0.2, 10, 0.5], 'Hz', { log: true }),
        dial('Middle', ['G', 'offset'], [-3, 5, 3], 'V'),
      ],
      say: (lab) => {
        const { vpp, offset } = lab.part('G').props as Record<string, number>;
        const [lo, hi] = [offset! - vpp! / 2, offset! + vpp! / 2];
        return `It goes from ${V(lo)} to ${V(hi)}. The LED shines for as long as that is more than about 2 V.`;
      },
    },
    table: () => ({
      head: ['What', 'How much'],
      rows: [
        ['Frequency', `${formatSI(GENERATOR.hzMin, 'Hz')} to ${formatSI(GENERATOR.hzMax, 'Hz')}`],
        ['Bottom to top', `up to ${GENERATOR.vpp} V, never past ±${GENERATOR.peak} V`],
        ['Resists inside', `${GENERATOR.ohms} Ω`],
      ],
    }),
    see: ['waves', 'scope', 'amplifying', 'speaker'],
  },
  {
    id: 'flag',
    title: 'Voltage flag',
    part: 'flag',
    also: 'probe label test point marker',
    summary: 'Stick it on any point to see the voltage there. It takes nothing at all.',
    body: `
      A flag shows the voltage between the point it sticks in and 0 V. Put in as many as you like, and watch how they change together.

      It is a cheat, and a good one. No real bench has it. It reads the number straight out of the simulation, so it can't disturb the circuit, as a [meter](meter) does a little.

      If a voltage goes up and down too quickly to read, the flag shows how far it goes: \`0-4.9 V\` or \`±5 V\`.`,
    analogy: `The sign on a mountain path that tells you how high you are above the sea.`,
    hood: `
      Zero is where the [ground](ground) symbol is, or else the − of the battery. To know the volts *across* a part, take the difference between the flags at both of its ends, or just point at the part.`,
    figure: {
      circuit: mat(
        {
          V: ['supply', 0, 2, { volts: 9, limit: 1 }],
          // (On its side, with its legs to the right.)
          K: ['pot', 8, 5, { ohms: 1000, turn: 0.5 }, 3],
          F: ['flag', 14, 4],
        },
        ['V.+', [2, 2], [2, 0], [11, 0], [11, 3], 'K.b'],
        ['K.a', [11, 5], [11, 8], [2, 8], [2, 5], 'V.-'],
        ['K.w', 'F.p'],
      ),
      knobs: [dial('Knob', ['K', 'turn'], [0, 1, 0.5], '%')],
      say: (lab) => `The slider is at ${V(lab.volts('F.p'))}, somewhere between 0 V and 9 V.`,
    },
    see: ['voltage', 'meter', 'clamp', 'ground'],
    scenarios: ['zener', 'stairs'],
  },
  {
    id: 'clamp',
    title: 'Current clamp',
    part: 'clamp',
    also: 'clamp meter amps ammeter hall',
    summary: 'Put its jaws round a wire, and read the current in it without cutting anything.',
    body: `
      To measure amps, a [meter](meter) has to be in the way of the current. A clamp doesn't. Drop it on a wire, and it shows how much flows in there.

      It is the quickest way to find out what a circuit takes: put it on the wire from the battery's +, for all of the current has to come through there.

      A real clamp has to go round *one* wire. Round the way out and the way back together, it shows nothing, because the two cancel out. Real ones are also made for amps and not for milliamps. This one is better than life.`,
    analogy: `Counting cars from a bridge, and not from a barrier across the road. The traffic doesn't even notice.`,
    hood: `
      Every current has a magnetic field around it, in rings. The jaws are an iron ring that gathers it. If the current keeps changing, as in the mains, a coil on the ring is enough to feel it, just like in a transformer. For a steady current there is a little sensor in a gap of the ring.`,
    figure: {
      circuit: mat(
        {
          V: ['battery', 0, 2, { kind: '9v' }],
          I: ['clamp', 6, 0],
          R: ['resistor', 11, 0, { ohms: 470, watts: 2 }],
        },
        ['V.+', [2, 2], [2, 0], 'R.a'],
        ['R.b', [18, 0], [18, 6], [2, 6], [2, 5], 'V.-'],
      ),
      knobs: [ohms('R', [47, 10_000, 470])],
      say: (lab) =>
        `${V(lab.volts('R.a', 'R.b'))} through ${R(Number(lab.part('R').props.ohms))}: ${A(lab.amps('R.a'))}.`,
    },
    see: ['current', 'meter', 'flag', 'inductor'],
    scenarios: ['side-by-side'],
  },
];
