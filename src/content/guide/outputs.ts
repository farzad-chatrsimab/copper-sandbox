/** What a circuit does in the world: light, sound, motion. */
import { formatSI } from '../../engine';
import { BULBS, LEDS, RELAYS, SEGMENTS } from '../../engine/parts/models';
import { choice, dial, DRAIN, loose, ohms, volts } from './figures';
import type { Demo, GuideEntry } from './types';

/** The bars of every digit. */
export const DIGITS = [
  'abcdef',
  'bc',
  'abged',
  'abgcd',
  'fgbc',
  'afgcd',
  'afgedc',
  'abc',
  'abcdefg',
  'abcdfg',
];

const digitFigure: Demo = {
  circuit: loose(
    {
      V: ['battery', { kind: 'aa4' }],
      D: ['display'],
      ...Object.fromEntries(
        SEGMENTS.flatMap((s) => [
          [`S${s}`, ['switch', {}]],
          [`R${s}`, ['resistor', { ohms: 330 }]],
        ]),
      ),
    },
    `V.+ ${SEGMENTS.map((s) => `S${s}.a`).join(' ')}`,
    ...SEGMENTS.flatMap((s) => [`S${s}.b R${s}.a`, `R${s}.b D.${s}`]),
    'D.com V.-',
  ),
  inside: 'D',
  knobs: [
    dial('Number', ['', ''], [0, 9, 3], '', {
      step: 1,
      set: (n) =>
        Object.fromEntries(SEGMENTS.map((s) => [`S${s}`, { on: DIGITS[Math.round(n)]!.includes(s) }])),
    }),
  ],
};

export const OUTPUTS: GuideEntry[] = [
  {
    id: 'led',
    title: 'LED',
    part: 'led',
    also: 'light emitting diode lamp colour forward voltage wavelength',
    summary: 'A diode that turns current into light.',
    body: `
      **The long leg goes to +.** The other way round it stays dark.

      **Never without a resistor.** An LED doesn't limit its own current. A red one lets next to nothing through at 1.5 V, just the right amount at 1.9 V, and far too much at 2.5 V. On a bare 9 V battery it is dead in a few hundredths of a second. The [resistor](resistor) takes the volts that are left over:

      > R = (V battery − V LED) ÷ I
      > (9 V − 2 V) ÷ 15 mA = 467 Ω, so take 470 Ω

      10 to 20 mA are bright, and 30 mA are the limit. If it is only meant to tell you that something is on, 2 mA will do.

      How many volts it wants depends on the colour. Blue and white need more than 3 V, so two AA cells are hardly enough for them.`,
    analogy: `A waterfall that glows. Every drop falls from the same height, and the height gives the colour. More water makes it brighter, but never bluer.`,
    hood: `
      Every electron that crosses the junction falls into a gap, and what it loses comes out as one bit of light, a photon. The bigger the fall, the bluer the light, and the more volts it takes to lift the electrons up there:

      > volts = 1240 ÷ wavelength in nm
      > 1240 ÷ 630 nm = 2.0 V (red)
      > 1240 ÷ 470 nm = 2.6 V (blue)

      A real one needs a little more or less than that. Blue took thirty years longer than red, and in 2014 its three inventors got the Nobel Prize for it. White LEDs are blue ones under a yellow powder.`,
    figure: {
      circuit: loose(
        { V: ['battery', { kind: '9v' }], R: ['resistor', { ohms: 470, watts: 5 }], L: ['led'] },
        'V.+ R.a',
        'R.b L.a',
        'L.k V.-',
      ),
      inside: 'L',
      knobs: [
        ohms('R', [47, 22_000, 470], 'Its resistor, on 9 V'),
        choice(
          'Colour',
          'L',
          'color',
          'red',
          Object.entries(LEDS).map(([key, l]) => [key, l.name]),
        ),
      ],
    },
    table: () => ({
      head: ['Colour', 'Volts at 20 mA', 'Wavelength'],
      rows: Object.values(LEDS).map((l) => [l.name, formatSI(l.vf, 'V'), l.nm ? `${l.nm} nm` : 'a mixture']),
    }),
    see: ['resistor', 'ohms-law', 'diode', 'rgb'],
  },
  {
    id: 'rgb',
    title: 'RGB LED',
    part: 'rgb',
    also: 'colour mixing common cathode red green blue',
    summary: 'Red, green and blue in one lens. Mixed, they make nearly any colour.',
    body: `
      Three LEDs that share their − leg, which is the longest one. Each of the others is the + of one colour, and each needs a [resistor](resistor) of its own.

      - red and green make yellow
      - green and blue make turquoise
      - blue and red make pink
      - all three make white

      Red is content with 1.9 V, green and blue want about 3 V. So on the same battery and with the same resistor, red gets more current than the others. For a proper white, give red a bigger one.`,
    analogy: `Three spotlights, aimed at the same spot of a stage. Dim one of them, and the colour changes.`,
    hood: `
      This only works because of your eyes. They have three kinds of cells for colours: some for the reddish, some for the greenish and some for the bluish light. Real yellow light tickles the first two. Red and green together do the same, and you can't tell the difference.

      So there is no yellow light at all in the yellow of a screen.`,
    figure: {
      circuit: loose(
        {
          r: ['supply', { volts: 6, limit: 1 }],
          g: ['supply', { volts: 4, limit: 1 }],
          b: ['supply', { volts: 0, limit: 1 }],
          Rr: ['resistor', { ohms: 330 }],
          Rg: ['resistor', { ohms: 330 }],
          Rb: ['resistor', { ohms: 330 }],
          D: ['rgb'],
        },
        'r.+ Rr.a',
        'g.+ Rg.a',
        'b.+ Rb.a',
        'Rr.b D.r',
        'Rg.b D.g',
        'Rb.b D.b',
        'D.com r.- g.- b.-',
      ),
      inside: 'D',
      knobs: [volts('r', [0, 9, 6], 'Red'), volts('g', [0, 9, 4], 'Green'), volts('b', [0, 9, 0], 'Blue')],
    },
    see: ['led', 'parallel', 'display'],
  },
  {
    id: 'display',
    title: '7-segment display',
    part: 'display',
    also: 'digit number segments common cathode seven clock',
    summary: 'Seven bars of light and a dot that can show any digit.',
    body: `
      Each bar is an [LED](led) with a leg of its own, and all of them share the −. They are called **a** to **g**, starting at the top and going round clockwise, with g in the middle. The dot is **dp**.

      Every bar needs its own [resistor](resistor). With a single one for all, a 1 would be bright and an 8 dim, because the current would be shared by more and more bars.

      To light the right bars for a number you need some [logic](logic). In a clock or a pocket calculator, a chip does that.`,
    analogy: `Digits laid out of matches. Seven matches are enough for an 8, and all the others are an 8 with some of them missing.`,
    hood: `
      Displays with many digits use a trick to save wires. They light one digit at a time, and go through all of them a hundred times a second or more. Your eye is too slow to notice, and sees them all at once.

      For the letters A to F seven bars will do as well, if you mix capitals and small letters: A, b, C, d, E, F.`,
    figure: digitFigure,
    table: () => ({
      head: ['Digit', 'Bars'],
      rows: DIGITS.map((bars, n) => [String(n), [...bars].sort().join(' ')]),
    }),
    see: ['led', 'logic', 'parallel'],
  },
  {
    id: 'bulb',
    title: 'Light bulb',
    part: 'bulb',
    also: 'lamp incandescent filament tungsten torch',
    summary: 'A wire so hot that it glows.',
    body: `
      A thread of tungsten, thinner than a hair, coiled up in a glass without oxygen. Current heats it to more than 2000 °C, and things that hot give light. It has no + and no −, and it needs no resistor: it is one.

      Give it the volts that are printed on it. With fewer it is dim and reddish, but lives nearly for ever. With more it is brilliant for a short time. The 6 V bulb here burns through at about 10 V.

      Most of what it takes becomes warmth. Only a few percent of it become light, and that is why [LEDs](led) have taken over.`,
    analogy: `The wires in a toaster, only much thinner and much hotter.`,
    hood: `
      The hotter the wire, the harder it is for electrons to get through. Cold, this bulb has less than a tenth of the resistance that it has when it shines. So for an instant, when you switch it on, it takes more than ten times its normal current. That is also when most old bulbs die.

      It corrects itself, too. More current makes it hotter, hotter means more ohms, and that holds the current back. Engineers have used bulbs as regulators just for that.`,
    figure: {
      circuit: loose(
        { V: ['supply', { volts: 6, limit: 3 }], L: ['bulb', { kind: '6v' }] },
        'V.+ L.a',
        'L.b V.-',
      ),
      inside: 'L',
      knobs: [volts('V', [0, 12, 6])],
    },
    table: () => ({
      head: ['Bulb', 'Takes', 'Resists when it shines'],
      rows: Object.values(BULBS).map((b) => [
        formatSI(b.volts, 'V'),
        formatSI(b.amps, 'A'),
        formatSI(b.volts / b.amps, 'Ω', 2),
      ]),
    }),
    see: ['led', 'heat', 'ohms-law', 'fuse'],
    scenarios: ['stairs', 'fuse-first'],
  },
  {
    id: 'motor',
    title: 'DC motor',
    part: 'motor',
    also: 'back-EMF stall rpm brushed spin torque generator',
    summary: 'It turns current into motion, and pushes back while it does.',
    body: `
      More volts, and it turns faster. More load on its axle, and it takes more current. Swap + and −, and it turns the other way.

      The surprise is how much the current changes. Running freely on 3 V, this little motor takes 0.15 A. Hold it still, and it takes 2.1 A, fourteen times as much, and it burns out in less than half a minute. For an instant that also happens at every start.

      So plan for the start and not for the running. A chip can't drive a motor at all. Put a [transistor](switching) in between, and a [diode](diode) across the motor, for it has a coil in it, and that [kicks](inductor).`,
    analogy: `Riding a bicycle. Getting going takes all your strength. Once it rolls, hardly any. And if somebody holds the wheel, you push as hard as you can, and all you get is hot.`,
    hood: `
      While it spins, every motor is a generator as well, and the voltage it makes works *against* the battery. It is called **back-EMF**. The faster it turns, the less is left to push current through the wire:

      > I = (V battery − V back) ÷ 1.4 Ω

      Without a load it speeds up until the two are nearly equal. If you brake it, it turns more slowly, makes less voltage, and so takes more current, just as much more as it needs. It looks after itself.`,
    figure: {
      circuit: loose({ V: ['supply', { volts: 3, limit: 3 }], M: ['motor'] }, 'V.+ M.a', 'M.b V.-'),
      inside: 'M',
      knobs: [volts('V', [0, 6, 3]), dial('Load on the axle', ['M', 'load'], [0, 1, 0], '%')],
    },
    see: ['switching', 'inductor', 'relay', 'power'],
    scenarios: ['light-touch'],
  },
  {
    id: 'relay',
    title: 'Relay',
    part: 'relay',
    also: 'coil contact COM NO NC normally open electromagnet click',
    summary: 'A switch worked by a magnet: one circuit switches another without touching it.',
    body: `
      Two parts in one box, with no wire between them.

      - **The coil.** Give it its voltage, and it is a magnet.
      - **The contacts.** COM is the middle one. At rest it lies on **NC** (*normally closed*). When the coil pulls, it goes over to **NO** (*normally open*): click.

      So a few milliamps on 5 V can switch something of a completely different kind: more volts, more amps, or AC.

      A transistor does it faster, without a sound and for longer. A relay does it without the two circuits having anything to do with each other, and that is what makes it safe.

      Its coil [kicks](inductor) when you switch it off. So a [diode](diode) belongs across it, with the stripe to +.`,
    analogy: `A butler. You ring a little bell, and in another room he turns on the light for you.`,
    hood: `
      It takes more to pull the lever in than to hold it, because the closer it is, the harder the magnet pulls. This 5 V relay pulls in at 3.8 V, and only lets go below 0.7 V. In between it stays as it is. If a voltage goes up and down a little, the relay doesn't chatter.

      Computers were once built out of relays, thousands of them. In 1947 a moth got stuck in one at Harvard, and somebody taped it into the logbook: "First actual case of bug being found."`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 5, limit: 1 }],
          K: ['relay', { volts: '5v' }],
          W: ['battery', { kind: '9v' }],
          R1: ['resistor', { ohms: 470 }],
          R2: ['resistor', { ohms: 470 }],
          L1: ['led', { color: 'red' }],
          L2: ['led', { color: 'green' }],
          D1: DRAIN,
          D2: DRAIN,
        },
        'V.+ K.c1',
        'K.c2 V.- W.-',
        'W.+ K.com',
        'K.nc R1.a D1.a',
        'K.no R2.a D2.a',
        'R1.b L1.a',
        'R2.b L2.a',
        'L1.k L2.k D1.b D2.b W.-',
      ),
      inside: 'K',
      knobs: [volts('V', [0, 6, 5], 'Voltage at the coil')],
    },
    table: () => ({
      head: ['Coil', 'Resists', 'Takes'],
      rows: Object.values(RELAYS).map((r) => [
        formatSI(r.volts, 'V'),
        formatSI(r.ohms, 'Ω'),
        formatSI(r.volts / r.ohms, 'A', 2),
      ]),
    }),
    see: ['inductor', 'switching', 'diode', 'reed'],
  },
  {
    id: 'buzzer',
    title: 'Buzzer',
    part: 'buzzer',
    also: 'beeper alarm active piezo sound',
    summary: 'It beeps as soon as it gets power. One note, and no other.',
    body: `
      Two legs, + and −, and that is all there is to it. The long leg is +. The other way round it stays quiet.

      It starts to beep at about 2 V, and gets louder with more. It takes some ten to fifty milliamps, so a [transistor](switching) or an [op-amp](opamp) can drive it.

      It can only do its one note. If you want tunes, take a [speaker](speaker), and make the tone yourself.`,
    analogy: `A kettle with a whistle. As long as there is steam, it sounds, and always the same.`,
    hood: `
      It has an [oscillator](oscillator) of its own inside, which drives a small disc to and fro a couple of thousand times a second. In shops it is called an *active* buzzer. A *passive* one has no such circuit, and only clicks when you connect it to a battery.`,
    figure: {
      circuit: loose({ V: ['supply', { volts: 5, limit: 1 }], Z: ['buzzer'] }, 'V.+ Z.+', 'Z.- V.-'),
      inside: 'Z',
      knobs: [volts('V', [0, 9, 5])],
    },
    see: ['speaker', 'oscillator', 'switching'],
    scenarios: ['box-alarm', 'heat-alarm'],
  },
  {
    id: 'speaker',
    title: 'Speaker',
    part: 'speaker',
    also: 'loudspeaker audio sound cone 8 ohm tone',
    summary: 'A coil that shoves a paper cone, and the cone shoves the air.',
    body: `
      It makes a sound when its current *changes*. Current one way pushes the cone out, the other way pulls it in, and your ear hears every move. 440 times to and fro in a second is the A that an orchestra tunes to.

      Steady current only pushes the cone to one side and holds it there. All you hear is a click, and then it gets hot. Its coil has just 8 Ω, so straight on a 9 V battery it burns out in about a second.

      So put a [capacitor](capacitor) in its way, which lets only the changes through, or a resistor. To make tones, take a [555](timer) or a [function generator](generator).`,
    analogy: `Your hand on a door that you shake to and fro. The whole room feels the air move. Hold the door still, and nobody notices.`,
    hood: `
      The coil sits in the gap of a strong magnet. A wire that carries current is pushed sideways there: the same force that turns a [motor](motor).

      It works backwards as well. Speak against the cone, and the coil gives a tiny voltage. That is a microphone.

      Twice as many waves per second are one octave higher. From one key of a piano to the next they go up by 6 %.`,
    figure: {
      circuit: loose(
        {
          G: ['generator', { wave: 'sine', hz: 1, vpp: 10 }],
          S: ['speaker'],
        },
        'G.+ S.a',
        'S.b G.-',
      ),
      inside: 'S',
      knobs: [
        dial('Frequency (slow enough to watch)', ['G', 'hz'], [0.3, 6, 1], 'Hz', { log: true }),
        dial('Strength', ['G', 'vpp'], [0, 20, 10], 'V'),
      ],
    },
    see: ['waves', 'oscillator', 'timer', 'buzzer'],
    scenarios: ['organ', 'light-tune'],
  },
];
