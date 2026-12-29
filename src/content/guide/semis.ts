/** Diodes and transistors. */
import { formatSI } from '../../engine';
import { BJTS, DIODES, MOSFETS, ZENER_VOLTAGES } from '../../engine/parts/models';
import { choice, dial, loose, volts } from './figures';
import type { GuideEntry } from './types';

/** What is lost across each diode, with 10 mA and with as much as it is made for. */
const DIODE_DROP: Record<string, [at10mA: string, atFull: string]> = {
  '1N4148': ['0.7 V', '1 V at 0.2 A'],
  '1N4001': ['0.7 V', '1 V at 1 A'],
  '1N5819': ['0.2 V', '0.4 V at 1 A'],
};

const minus = (v: number): string => formatSI(v, 'V').replace('-', '−');

export const SEMIS: GuideEntry[] = [
  {
    id: 'diode',
    title: 'Diode',
    part: 'diode',
    also: 'rectifier 1N4148 1N4001 1N5819 Schottky anode cathode flyback junction',
    summary: 'A one-way street for current.',
    body: `
      Current gets from the anode to the cathode, the end with the stripe, and not the other way. It asks a toll for that: about 0.7 V, nearly the same for a small current as for a large one.

      What it is good for:

      - It keeps a circuit alive when somebody puts the battery in backwards.
      - Four of them turn AC into DC: a [bridge rectifier](bridge).
      - Across a [coil](inductor), pointing against the current, it catches the kick when the coil is switched off.

      A diode doesn't limit the current, it only sets the direction. So something else in the loop has to, mostly a [resistor](resistor).

      The 1N5819 is a *Schottky* diode. It is quicker, and its toll is only 0.2 to 0.4 V.`,
    analogy: `A cat flap that opens one way only. The cat has to give it a little push, and that is the 0.7 V.`,
    hood: `
      One half of the crystal has electrons to spare, the other half has gaps for them. Where they meet, they fill each other up, and an empty zone is left that nothing crosses. Push from the right side, and you squeeze that zone away. Push from the other side, and it only gets wider.

      The current grows about tenfold with every further tenth of a volt. That is why the voltage looks as if it were fixed at 0.7 V: a little less, and hardly anything flows, a little more, and it is far too much.

      Backwards it holds until its limit. Beyond that it breaks down, and the current that comes then usually kills it.`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 14, limit: 1 }],
          W: ['supply', { volts: 9, limit: 1 }],
          D: ['diode', { model: '1N4148' }],
          R: ['resistor', { ohms: 470, watts: 2 }],
          G: ['ground'],
        },
        'V.- W.-',
        'V.+ D.a',
        'D.k R.a',
        // (Counted from the second supply's +, so that the voltage can go below zero.)
        'R.b W.+ G.g',
      ),
      inside: 'D',
      knobs: [dial('Voltage', ['V', 'volts'], [-9, 9, 5], 'V', { set: (x) => ({ V: { volts: 9 + x } }) })],
    },
    table: () => ({
      head: ['Type', 'Toll at 10 mA', 'With much current', 'Backwards up to'],
      rows: Object.entries(DIODES).map(([key, d]) => [key, ...DIODE_DROP[key]!, formatSI(d.bv, 'V')]),
    }),
    see: ['led', 'zener', 'bridge', 'inductor'],
  },
  {
    id: 'zener',
    title: 'Zener diode',
    part: 'zener',
    also: 'reference clamp breakdown avalanche voltage limiter',
    summary: 'A diode that gives way backwards, at a voltage you can choose.',
    body: `
      Forwards it is a [diode](diode) like any other. Backwards it blocks as well, but only up to its Zener voltage. There it lets through as much as it takes to stay at that voltage.

      So this one is meant to be used the wrong way round, with its stripe towards +.

      - **A steady voltage:** a resistor from +, and a Zener diode to −. The resistor takes the volts that are too much. That is fine for small things. For anything that takes more, use a [regulator](regulator).
      - **A guard:** from the gate of a [MOSFET](nmos) to its source, it keeps the voltage there from ever getting dangerous.

      It needs a few milliamps to do its work. If your circuit takes all that the resistor lets through, nothing is left for the Zener, and the voltage drops.`,
    analogy: `The overflow of a bathtub. Below it nothing happens. Once the water is that high, just as much runs off as comes in, and the level stays where it is.`,
    hood: `
      The heat is the Zener voltage times the current. The ones here are made for half a watt, so a 5.1 V one can take almost 100 mA for good, and a 12 V one only 40.

      Below about 5 V electrons slip straight through the very thin empty zone: that is the effect which Clarence Zener described. Above it, a few fast electrons knock others loose, and those knock loose some more, like an avalanche. The name is the same for both.`,
    figure: {
      circuit: loose(
        {
          V: ['supply', { volts: 9, limit: 1 }],
          R: ['resistor', { ohms: 470, watts: 2 }],
          Z: ['zener', { volts: 5.1 }],
        },
        'V.+ R.a',
        'R.b Z.k',
        'Z.a V.-',
      ),
      inside: 'Z',
      knobs: [
        volts('V', [0, 15, 9]),
        choice(
          'Zener voltage',
          'Z',
          'volts',
          '5.1',
          ZENER_VOLTAGES.map((v) => [String(v), `${v} V`]),
        ),
      ],
    },
    see: ['diode', 'regulator', 'nmos', 'divider'],
  },
  {
    id: 'bridge',
    title: 'Bridge rectifier',
    part: 'bridge',
    also: 'rectifier AC DC full wave Graetz four diodes ripple',
    summary: 'Four diodes in a square: whichever way round it comes in, + comes out at +.',
    body: `
      The two legs marked ~ are the way in, and it doesn't matter which is which. Whichever of them is higher at the moment, the current finds its way: out through one diode to +, and back through another one from −.

      That turns AC into a voltage that never changes sides. It still comes in humps, two for every wave. A big [capacitor](electrolytic) behind the bridge fills the gaps between them, as you can see in [From waves to a steady voltage](scenario:waves-to-steady).

      At the entrance of a gadget, a bridge makes it impossible to connect the battery the wrong way round.

      There are always two diodes in the way, so it costs you about 1.4 V, twice the toll of one.`,
    analogy: `A hand pump that lifts water when you push the handle down, and again when you pull it up. You move to and fro, and the water only ever comes out.`,
    hood: `
      Each input has two diodes: one that lets current *out* to the + leg, and one that lets it *in* from the − leg. At any moment two of the four conduct, and the other two hold back the full voltage.

      How deep the gaps are with a capacitor behind it, you can estimate:

      > ripple = current ÷ (2 × f × C)

      With 10 mA, 50 Hz and 100 µF, that is 1 V.`,
    figure: {
      circuit: loose(
        {
          G: ['generator', { wave: 'sine', hz: 0.4, vpp: 18 }],
          B: ['bridge'],
          R: ['resistor', { ohms: 220, watts: 2 }],
        },
        'G.+ B.~1',
        'G.- B.~2',
        'B.+ R.a',
        'R.b B.-',
      ),
      inside: 'B',
      knobs: [dial('Frequency', ['G', 'hz'], [0.2, 2, 0.4], 'Hz', { log: true })],
    },
    see: ['diode', 'electrolytic', 'waves', 'regulator'],
  },
  {
    id: 'npn',
    title: 'NPN transistor',
    part: 'npn',
    also: 'BJT bipolar 2N3904 2N2222 base collector emitter gain hFE beta saturation',
    summary: 'A small current into its base lets a big one flow from collector to emitter.',
    body: `
      Three legs: **base**, **collector** and **emitter**. A small current that goes in at the base and out at the emitter opens the way for one that is up to 150 times as big, from the collector to the emitter.

      - As a [switch](switching): no base current, and it is shut. Plenty of it, and it is wide open.
      - As an [amplifier](amplifying): somewhere in between, where every little change at the base makes a big one at the collector.

      Two things to remember. Below 0.6 V nothing happens at the base at all. And above it the base takes whatever it can get, for between base and emitter there is a [diode](diode). So it always needs a resistor:

      > R base = (V signal − 0.7 V) ÷ I base

      To switch 100 mA, give it a tenth of that, 10 mA. From 5 V that takes 430 Ω.`,
    analogy: `A lock gate that opens when a trickle of water runs over a little wheel. The trickle hardly matters, but a whole river follows it.`,
    hood: `
      The base is a very thin layer between two others that are full of electrons. Electrons from the emitter that dare to enter it are across before they notice, and the collector pulls them in. Only about one in 150 gets lost in the base. That one is your base current.

      How many times bigger the current gets is called the *gain*. Here it is 150 for each NPN. Real ones differ a lot, even from the same bag: for a 2N3904 the data sheet promises something between 100 and 300. So build circuits that work with any of them.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          B: ['supply', { volts: 1.5, limit: 1 }],
          RB: ['resistor', { ohms: 10_000 }],
          RC: ['resistor', { ohms: 470 }],
          L: ['led', { color: 'green' }],
          Q: ['npn'],
        },
        'B.- V.-',
        'B.+ RB.a',
        'RB.b Q.B',
        'V.+ RC.a',
        'RC.b L.a',
        'L.k Q.C',
        'Q.E V.-',
      ),
      inside: 'Q',
      knobs: [volts('B', [0, 5, 1.5], 'Voltage behind the 10 kΩ at its base')],
    },
    table: () => ({
      head: ['Type', 'Kind', 'Current', 'Volts', 'Heat'],
      rows: Object.entries(BJTS).map(([key, m]) => [
        key,
        m.polarity.toUpperCase(),
        formatSI(m.icmax, 'A'),
        formatSI(m.vceo, 'V'),
        formatSI(m.pmax, 'W'),
      ]),
      note: 'The most that each of them is made for.',
    }),
    see: ['switching', 'amplifying', 'pnp', 'nmos'],
  },
  {
    id: 'pnp',
    title: 'PNP transistor',
    part: 'pnp',
    also: 'BJT bipolar 2N3906 2N2907 high side switch',
    summary: 'The mirror image of an NPN: pull its base down, and it lets current through.',
    body: `
      Everything is the other way round. The emitter goes to +, and the load sits between the collector and −. It opens when the base is *lower* than the emitter by 0.6 to 0.7 V, and the base current flows *out* of it.

      Use it if you want to switch the + side of something, with the other side fixed to −. An [NPN](npn) is better at the − side.

      There is a trap in it. To shut it, the base has to go all the way up to the emitter's voltage. A chip that runs on 5 V can't do that for a load on 12 V. Let the chip switch an NPN, and the NPN pull down the base of the PNP.`,
    analogy: `Scissors for left-handers. They cut just as well, only everything is mirrored.`,
    hood: `
      What moves in an NPN are electrons. In a PNP it is the gaps between them, called *holes*. A gap in a row of chairs moves when somebody sits down in it: the people go left, and the gap goes right. Holes behave like positive charges, and they are a bit slower than electrons.

      Pairs of an NPN and a PNP that work hand in hand drive most loudspeakers: one pushes, the other pulls.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          B: ['supply', { volts: 1.5, limit: 1 }],
          RB: ['resistor', { ohms: 10_000 }],
          RC: ['resistor', { ohms: 470 }],
          L: ['led', { color: 'green' }],
          Q: ['pnp'],
        },
        'B.+ V.+',
        'B.- RB.a',
        'RB.b Q.B',
        'V.+ Q.E',
        'Q.C L.a',
        'L.k RC.a',
        'RC.b V.-',
      ),
      inside: 'Q',
      knobs: [volts('B', [0, 5, 1.5], 'How far the base is pulled down, behind 10 kΩ')],
    },
    see: ['npn', 'switching', 'pmos'],
  },
  {
    id: 'nmos',
    title: 'N-channel MOSFET',
    part: 'nmos',
    also: 'FET 2N7000 IRLZ44N gate drain source threshold logic level static ESD body diode',
    summary: 'A voltage on its gate opens the way. It takes no current for that at all.',
    body: `
      **Gate**, **drain** and **source**. If the gate is some volts above the source, a channel opens from the drain to the source. The gate itself lies behind a layer of glass, so nothing ever flows into it. A signal that has no strength at all can switch a motor.

      - Don't leave the gate hanging. It keeps whatever charge it had last, and the MOSFET is on, off or something in between. 10 kΩ to the source settles it.
      - Look at how many volts it needs. An IRLZ44N is wide open at 5 V. A 2N7000 starts at 2 V, but only lets much through with more.
      - Too many volts punch a hole through the glass: 20 V for most, 16 V for the IRLZ44N. The static on your fingers has thousands.
      - Backwards, from source to drain, it always conducts. There is a [diode](diode) in it that comes with the way it is made.`,
    analogy: `A sluice held open by a bucket of water that hangs on it. Fill the bucket once, and the sluice stays open without using another drop. To close it, you have to empty the bucket.`,
    hood: `
      The gate and the channel are the two plates of a [capacitor](capacitor). + on the gate attracts electrons to the other side of the glass, until there are enough of them to make a bridge between source and drain. Switching it means filling and emptying that capacitor. For the small ones that is over in a few billionths of a second.

      When it is wide open, it is simply a small resistor. That is why large ones stay so cool:

      > P = I² × R on

      2 A through the 0.022 Ω of an IRLZ44N make less than a tenth of a watt.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          G: ['supply', { volts: 2.4, limit: 1 }],
          R: ['resistor', { ohms: 470 }],
          L: ['led', { color: 'green' }],
          Q: ['nmos'],
        },
        'G.- V.-',
        'G.+ Q.G',
        'V.+ R.a',
        'R.b L.a',
        'L.k Q.D',
        'Q.S V.-',
      ),
      inside: 'Q',
      knobs: [volts('G', [0, 5, 2.4], 'Voltage at the gate')],
    },
    table: () => ({
      head: ['Type', 'Kind', 'Opens from', 'Current', 'Volts', 'Gate up to'],
      rows: Object.entries(MOSFETS).map(([key, m]) => [
        key,
        `${m.polarity.toUpperCase()}-channel`,
        minus(m.polarity === 'n' ? m.vth : -m.vth),
        formatSI(m.idmax, 'A'),
        formatSI(m.vdsmax, 'V'),
        `±${m.vgsmax} V`,
      ]),
    }),
    see: ['switching', 'pmos', 'cmos', 'npn'],
  },
  {
    id: 'pmos',
    title: 'P-channel MOSFET',
    part: 'pmos',
    also: 'FET BS250 IRF9540 high side switch gate drain source',
    summary: 'It opens when its gate is pulled below its source.',
    body: `
      The mirror image of the [N-channel](nmos) one. The source goes to +, the load sits between the drain and −, and it opens when the gate is some volts *below* the source. With the gate at +, it is shut.

      That makes it the simplest switch for the + side. A resistor of 10 kΩ from the gate to + keeps it shut, and a button to − opens it.

      Like all MOSFETs it takes no current at the gate, minds static, and conducts backwards.`,
    analogy: `A blind with a spring. By itself it is up. Pull the cord down, and it moves.`,
    hood: `
      Here holes make the bridge, and they are slower than electrons. So a P-channel MOSFET resists two or three times as much as an N-channel one of the same size. That is why people take N-channel ones wherever they can.

      Together, the two kinds make up [CMOS](cmos), and with it nearly every chip there is.`,
    figure: {
      circuit: loose(
        {
          V: ['battery', { kind: '9v' }],
          G: ['supply', { volts: 2.6, limit: 1 }],
          R: ['resistor', { ohms: 470 }],
          L: ['led', { color: 'green' }],
          Q: ['pmos'],
        },
        'G.+ V.+',
        'G.- Q.G',
        'V.+ Q.S',
        'Q.D L.a',
        'L.k R.a',
        'R.b V.-',
      ),
      inside: 'Q',
      knobs: [volts('G', [0, 6, 2.6], 'How far the gate is below the source')],
    },
    see: ['nmos', 'cmos', 'pnp', 'switching'],
  },
];
