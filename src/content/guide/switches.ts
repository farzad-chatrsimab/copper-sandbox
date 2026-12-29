/** Things that open and close the loop: by hand, by a magnet, or for good. */
import { formatSI } from '../../engine';
import { FUSES } from '../../engine/parts/models';
import { choice, DRAIN, hold, lever, loose, ohms } from './figures';
import type { GuideEntry } from './types';

/** A battery, a light, and something in the way. */
const lamp = (type: string, a: string, b: string) =>
  loose(
    {
      V: ['battery', { kind: '9v' }],
      S: [type],
      R: ['resistor', { ohms: 470 }],
      L: ['led', { color: 'green' }],
      D1: DRAIN,
    },
    `V.+ S.${a}`,
    `S.${b} R.a D1.a`,
    'R.b L.a',
    'L.k D1.b V.-',
  );

export const SWITCHES: GuideEntry[] = [
  {
    id: 'switch',
    title: 'Toggle switch',
    part: 'switch',
    also: 'on off SPST lever contact',
    summary: 'It closes the loop or opens it, and stays that way.',
    body: `
      Two contacts and a bridge of metal. Down, and current flows. Up, and there is a gap.

      It doesn't matter where in the [loop](circuit) it sits, as long as all of the current has to pass through it.

      You can also lay it across something, to lead the current past that. Just never across the battery: that would be a [short circuit](short-circuit).`,
    analogy: `A drawbridge. It only takes a small gap in the road, and nobody gets across.`,
    hood: `
      Air insulates surprisingly well: it takes about 3000 V to jump a gap of a millimetre. At the very moment a switch opens, though, the gap is still tiny, and a small spark can follow the contacts. If there is a [coil](inductor) in the loop, that spark gets a lot bigger, and with time it eats up the contacts.

      Real contacts also *bounce*. For a few thousandths of a second they open and close several times, like a ball that you drop. A lamp doesn't mind. A counter counts all of them.`,
    figure: {
      circuit: lamp('switch', 'a', 'b'),
      inside: 'S',
      knobs: [lever('Closed', 'S', 'on', true)],
    },
    see: ['circuit', 'slide', 'button', 'switching'],
    scenarios: ['no-resistor', 'zener'],
  },
  {
    id: 'slide',
    title: 'Slide switch',
    part: 'slide',
    also: 'SPDT changeover two-way selector common',
    summary: 'Its middle leg goes to the left or to the right, never to both.',
    body: `
      Three legs in a row. The middle one is the *common*: it is always connected to one of its neighbours, whichever side the slider is on.

      Good for:

      - a choice between two things: fast or slow, + or −, fill or empty
      - a plain on and off, if you leave one of the outer legs free
      - a light that two switches control, as on [the stairs](scenario:stairs)
      - two of them together turn a motor [forwards and backwards](scenario:both-ways)`,
    analogy: `The points on a railway. The train comes from one side, and the lever decides which of the two tracks it takes.`,
    hood: `
      While the slider is on its way, the middle leg touches neither side for a moment. That is on purpose. If it touched both at once, and one of them were + and the other −, every click would be a [short circuit](short-circuit).

      In catalogues you'll find it as SPDT: *single pole, double throw*. One line, two ways to go.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          S: ['slide'],
          R1: ['resistor', { ohms: 470 }],
          R2: ['resistor', { ohms: 470 }],
          L1: ['led', { color: 'red' }],
          L2: ['led', { color: 'green' }],
          D1: DRAIN,
          D2: DRAIN,
        },
        'V.+ S.c',
        'S.a R1.a D1.a',
        'S.b R2.a D2.a',
        'R1.b L1.a',
        'R2.b L2.a',
        'L1.k L2.k D1.b D2.b V.-',
      ),
      inside: 'S',
      knobs: [lever('Slide it to the right', 'S', 'right')],
    },
    see: ['switch', 'button', 'relay'],
  },
  {
    id: 'button',
    title: 'Push button',
    part: 'button',
    also: 'tactile switch momentary tact debounce pull-down',
    summary: 'It connects only for as long as you hold it down.',
    body: `
      Four legs, but only two contacts: the legs on the same side are joined inside, all the time. Put it across the gap of the breadboard, and use two legs that lie *diagonally* opposite. That works whichever way round it is.

      When nobody presses, the wire behind the button leads nowhere. A lamp is simply off then. But a [MOSFET](nmos) or a chip that listens to this wire hears nothing definite, and does what it likes. Put 10 kΩ from there to −, and it is a clear 0 until somebody presses.`,
    analogy: `A doorbell. It rings for as long as you press, and knows nothing about it afterwards.`,
    hood: `
      If a circuit should *remember* that a button was pressed, it needs a [memory](memory), or at least a [capacitor](rc) that lingers for a while.

      Like all switches, real buttons bounce. A short wait, or a small capacitor across the button, hides that.`,
    figure: {
      circuit: lamp('button', 'a1', 'b2'),
      inside: 'S',
      knobs: [hold('Hold it down', 'S')],
    },
    see: ['switch', 'slide', 'memory'],
    scenarios: ['light-touch', 'organ'],
  },
  {
    id: 'tilt',
    title: 'Tilt switch',
    part: 'tilt',
    also: 'ball tilt sensor vibration alarm',
    summary: 'A ball in a can: upright it conducts, tipped over it does not.',
    body: `
      Upright, a small metal ball lies on both contacts and joins them. Tilt the can, and the ball rolls off.

      It notices that something was picked up, opened or knocked over. Electric heaters have such a switch in their base, and go off when they fall over.

      It is a switch and no more: it can't tell you *how far* something leans.`,
    analogy: `The marble in a wooden maze. A little tilt, and it is somewhere else.`,
    hood: `
      The ball rattles about, so on the way the contact comes and goes many times. If that matters, let it fill a [capacitor](rc), and listen to that.

      To set off an alarm when something *stops* conducting, let the switch hold a transistor off. The moment it opens, a resistor switches the transistor on.`,
    figure: {
      circuit: lamp('tilt', 'a', 'b'),
      inside: 'S',
      knobs: [lever('Tilt it', 'S', 'tilted')],
    },
    see: ['reed', 'switch', 'switching'],
    scenarios: ['box-alarm'],
  },
  {
    id: 'reed',
    title: 'Reed switch',
    part: 'reed',
    also: 'magnetic contact door window sensor',
    summary: 'Two springy strips in a glass tube that snap together when a magnet is near.',
    body: `
      Nothing has to touch it. The magnet works through wood, plastic and air, from a finger's breadth away.

      You'll find it in the frames of doors and windows that belong to an alarm, with the magnet in the moving part. On a bicycle computer it counts the turns of the wheel. And it notices whether a lid is closed.

      Its contacts are tiny. They are fine for an LED or a signal, but not for a motor: too much current welds them together, and then the switch is on for ever. Let it steer a [transistor](switching) in that case.`,
    analogy: `Two blades of grass that lie side by side without touching. A breath from the side, and they do.`,
    hood: `
      The strips are of a metal that easily becomes a magnet itself. When a magnet comes near, their overlapping ends turn into a north and a south pole, and those attract each other. Take the magnet away, and the spring in the metal wins.

      The glass keeps out dust and damp, so the contacts stay clean for millions of clicks.`,
    figure: {
      circuit: lamp('reed', 'a', 'b'),
      inside: 'S',
      knobs: [lever('Bring a magnet', 'S', 'magnet')],
    },
    see: ['tilt', 'switch', 'relay'],
    scenarios: ['box-alarm'],
  },
  {
    id: 'fuse',
    title: 'Fuse',
    part: 'fuse',
    also: 'fast-blow protection overcurrent melt breaker',
    summary: 'The weakest spot in the circuit, on purpose.',
    body: `
      A thin wire that melts when too much current flows, before anything dearer gets hot.

      - Put it right next to the +, so that everything comes after it.
      - Choose one a bit above what the circuit normally takes.
      - Motors and light bulbs take several times more when they start. If a fuse goes every time you switch on, that is why.

      It takes its time over small overloads. At twice its rating it holds out for about a third of a second, at ten times for a hundredth.

      If a fuse has blown, find out why before you put in a new one. And never bridge it with a piece of wire. Then the *next* weakest spot is the fuse, and you don't know which one that is.`,
    analogy: `The weak link in a chain, put there deliberately, in a place where it is cheap to replace.`,
    hood: `
      > heat = I² × R

      The square makes it work. Twice the current heats the wire four times as much, ten times the current a hundred times.

      It protects your wires, your battery and your house. Transistors are usually quicker to die than a fuse to blow. For those, a [bench supply](supply) with a low limit is the better guard.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: 'aa4' }],
          F: ['fuse', { amps: 0.5 }],
          R: ['resistor', { ohms: 47, watts: 1000 }],
        },
        'V.+ F.a',
        'F.b R.a',
        'R.b V.-',
      ),
      inside: 'F',
      knobs: [
        ohms('R', [2.2, 100, 47], 'What it has to feed'),
        choice(
          'Rating',
          'F',
          'amps',
          '0.5',
          FUSES.map((f) => [String(f.amps), `${f.amps} A`]),
        ),
      ],
    },
    table: () => ({
      head: ['Rating', 'Resists when cold'],
      rows: FUSES.map((f) => [formatSI(f.amps, 'A'), formatSI(f.ohms, 'Ω')]),
    }),
    see: ['short-circuit', 'supply', 'heat', 'power'],
  },
];
