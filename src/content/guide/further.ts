/** What can be built with those ideas: time, switching, amplifying, yes and no. */
import { findScenario } from '../scenarios';
import type { Lab } from '../lab';
import { A, R, V, W } from '../words';
import { choice, dial, hold, lever, mat, ohms } from './figures';
import type { GuideEntry, Table } from './types';

/** The circuit of one of the scenarios. */
const ready = (id: string) => (): ReturnType<ReturnType<typeof mat>> => findScenario(id)!.circuit();

const bit = (lab: Lab, id: string): string => (lab.part(id).props.right ? '1' : '0');

const GATES: Record<string, (a: number, b: number) => number> = {
  AND: (a, b) => a & b,
  OR: (a, b) => a | b,
  NAND: (a, b) => 1 - (a & b),
  NOR: (a, b) => 1 - (a | b),
  XOR: (a, b) => a ^ b,
};

const truth = (): Table => ({
  head: ['A', 'B', ...Object.keys(GATES)],
  rows: [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ].map(([a, b]) => [a!, b!, ...Object.values(GATES).map((f) => f(a!, b!))].map(String)),
  note: 'What each gate answers to every pair of inputs. Tables like this one are called truth tables.',
});

export const FURTHER: GuideEntry[] = [
  {
    id: 'rc',
    title: 'Resistor and capacitor (RC)',
    icon: 'clock',
    also: 'time constant delay filter low-pass high-pass charge discharge exponential',
    summary: 'How circuits tell the time: ohms times farads are seconds.',
    body: `
      A [capacitor](capacitor) fills up through a resistor, and the resistor decides how quickly. That is how most things that wait, fade or blink know how late it is.

      It doesn't fill evenly. The fuller it is, the less push is left, and the slower it goes. How long it takes is told by the **time constant**:

      > time constant = R × C
      > 10 kΩ × 100 µF = 1 s

      - after one of them it is at 63 %
      - after two at 86 %
      - after three at 95 %
      - after five at 99 %, which counts as full

      The same pair can tell quick from slow. The voltage at the capacitor can't follow quick wiggles, so only the slow ones get through: that is a **low-pass filter**. The voltage at the resistor is what is left over, the quick ones: a **high-pass filter**.`,
    analogy: `Two water butts joined by a thin hose at the bottom, one of them full and one empty. At first the water rushes across. The closer the two levels get, the slower it goes, and the last bit takes for ever.`,
    hood: `
      > V = V battery × (1 − e^(−t ÷ RC))

      That e is the number 2.718…, which turns up wherever something changes in step with how much of it is left: cooling coffee, falling air pressure, radioactivity. After one time constant, 1 ÷ e of the way is left, or 37 %.

      A filter gradually changes over around one frequency:

      > f = 1 ÷ (2 × π × R × C)

      For 10 kΩ and 100 nF that is 160 Hz: the rumble gets through, the whistle doesn't.`,
    figure: {
      circuit: ready('takes-its-time'),
      knobs: [lever('Fill it up', 'switch', 'right', true), ohms('resistor', [2200, 47_000, 10_000])],
      say: (lab) => {
        const ohm = Number(lab.part('resistor').props.ohms);
        const full = (100 * lab.volts('capacitor.+')) / 9;
        return `${R(ohm)} × 100 µF = ${(ohm * 1e-4).toFixed(2)} s. The capacitor is ${Math.round(Math.max(0, full))} % full.`;
      },
    },
    see: ['capacitor', 'oscillator', 'timer', 'waves'],
  },
  {
    id: 'switching',
    title: 'A transistor as a switch',
    icon: 'power',
    also: 'driver saturation low side high side load base resistor pull-down',
    summary: 'A small current tells a big one when to flow.',
    body: `
      A sensor or a chip has only a few milliamps to give, but a motor wants hundreds. So let the small current switch the big one. There is no job that transistors do more often.

      - **Bipolar:** the load goes between + and the collector of an [NPN](npn), the emitter to −, and the signal through a resistor into the base.
      - **MOSFET:** the load goes between + and the drain of an [N-channel MOSFET](nmos), the source to −, and the signal straight to the gate. Add 10 kΩ from the gate to −, so that it stays off as long as nobody says anything.

      A good switch is either open or shut. Half-way is the worst place to be: then the transistor has volts *and* amps, and that means [heat](heat). So give an NPN more base current than it needs. A tenth of the load's current is the usual rule.

      If the load has a coil in it, like a [motor](motor) or a [relay](relay), put a [diode](diode) across it, against the current. Otherwise its [kick](inductor) wears the transistor out.`,
    analogy: `Power steering. You turn the wheel with two fingers, and the strength for it comes from the engine.`,
    hood: `
      A transistor that gets more base current than it can use is *saturated*. Hardly any voltage is left across it, here a few hundredths of a volt. With 150 mA through it that is a few milliwatts.

      With 10 kΩ at its base the same transistor is only half open. It keeps 4.2 V, at 78 mA. That is 0.33 W, seventy times as much, and it gets hot.`,
    figure: {
      circuit: mat(
        {
          V: ['battery', 0, 2, { kind: 'aa4' }],
          B: ['resistor', 6, 2, { ohms: 390 }],
          Q: ['npn', 15, 8, { model: '2N2222' }],
          L: ['bulb', 17, 0, { kind: '6v' }],
        },
        ['V.+', [2, 2]],
        [[2, 2], 'B.a'],
        [[2, 2], [2, 0], 'L.a'],
        ['B.b', [13, 2], [13, 10], [16, 10], 'Q.B'],
        ['L.b', [21, 0], [21, 8], 'Q.C'],
        ['Q.E', [2, 8], [2, 5], 'V.-'],
      ),
      knobs: [ohms('B', [390, 47_000, 390], 'Base resistor')],
      say: (lab) => {
        const [v, i] = [lab.volts('Q.C', 'Q.E'), lab.amps('Q.C')];
        return `${A(lab.amps('Q.B'))} into the base, ${A(i)} through the bulb. The transistor itself has to get rid of ${W(v * i)}.`;
      },
    },
    see: ['npn', 'nmos', 'relay', 'amplifying'],
  },
  {
    id: 'amplifying',
    title: 'Amplifying',
    icon: 'zoomIn',
    also: 'amplifier gain signal clipping audio louder',
    summary: 'A small signal steers a big one, and the big one looks just the same.',
    body: `
      A microphone gives a few thousandths of a volt. A loudspeaker wants whole ones. In between sits an amplifier, and it makes a bigger copy.

      It doesn't *stretch* the small signal. All the power comes from the battery. The small signal only decides, at every moment, how much of it goes out.

      How much bigger the copy is, is called the **gain**: what comes out, divided by what goes in.

      The copy can't get bigger than the supply allows. If it wants to, its tops are cut off flat, which is called *clipping*. In music that sounds harsh.

      One [transistor](npn) is enough to amplify. If you want to know the gain exactly, take an [op-amp](opamp) and some [feedback](feedback).`,
    analogy: `A shadow puppet. Small hands near the lamp make a giant on the wall that copies every move. All the light comes from the lamp. The hands only decide where it goes.`,
    hood: `
      In a one-transistor amplifier the collector gets its current through a resistor. A small change of the base current changes the collector's current 150 times as much, and with it the voltage across that resistor.

      A signal goes up *and* down, though, and a transistor that is off can't get any more off. So it has to be half-way open when all is quiet. Setting that up is called *biasing*, and it is most of the work in building an amplifier.`,
    figure: {
      circuit: ready('times-eleven'),
      knobs: [dial('Signal, bottom to top', ['signal', 'vpp'], [0.05, 1, 0.3], 'V')],
      say: (lab) => {
        const [lo, hi] = lab.swing('chip.out1');
        const vpp = Number(lab.part('signal').props.vpp);
        return `${V(vpp)} go in, ${V(hi - lo)} come out: ${((hi - lo) / vpp).toFixed(1)} times as much.${
          lo < 0.05 ? " The bottom is cut off: the output can't go below 0 V." : ''
        }`;
      },
    },
    see: ['npn', 'opamp', 'feedback', 'speaker'],
  },
  {
    id: 'feedback',
    title: 'Feedback',
    icon: 'undo',
    also: 'negative positive control loop regulation gain hysteresis',
    summary: 'The output is led back to the input, and the circuit corrects itself, or runs away.',
    body: `
      Lead a bit of the output back to the input, and one of two things happens.

      **Negative feedback** works against every change, so things settle. An [op-amp](opamp) multiplies by a hundred thousand, which is no use to anybody as it is. But lead its output back to the − input, and it moves its output exactly as far as it takes to make both inputs equal. Two resistors then set the gain, and nothing else matters much. A [regulator](regulator) keeps its 5 V in the same way.

      **Positive feedback** helps every change along, so things run away to one side and stay there. That makes a [memory](memory). Add something that turns it round after a while, and you have an [oscillator](oscillator).`,
    analogy: `Negative: a thermostat. Too warm, and it turns the heating down. Too cold, and it turns it up. Positive: a microphone that hears its own loudspeaker, and howls.`,
    hood: `
      The feedback resistor and the one to 0 V are a [divider](divider), and the op-amp raises its output until the middle of it matches the input:

      > gain = 1 + R feedback ÷ R ground

      With 10 kΩ and 1 kΩ that makes 11. The real op-amp gets to 10.9988, because its own gain is a hundred thousand and not infinite. Double its own gain, and you couldn't tell the difference. That is the beauty of it.`,
    figure: {
      circuit: ready('times-eleven'),
      knobs: [ohms('feedback', [1000, 15_000, 10_000], 'Feedback resistor')],
      say: (lab) => {
        const rf = Number(lab.part('feedback').props.ohms);
        const [lo, hi] = lab.swing('chip.out1');
        return `1 + ${R(rf)} ÷ 1 kΩ = ${(1 + rf / 1000).toFixed(1)}. Out of 0.3 V it makes ${V(hi - lo)}.`;
      },
    },
    see: ['opamp', 'regulator', 'memory', 'oscillator'],
  },
  {
    id: 'oscillator',
    title: 'Oscillator',
    icon: 'reset',
    also: 'blink beep clock multivibrator resonance quartz crystal frequency',
    summary: 'A circuit that never settles: it blinks, beeps or ticks for as long as it has power.',
    body: `
      The blinking light, the beeping alarm, the clock in a computer: in all of them something goes to and fro by itself. It takes something that *waits*, something that *switches*, and a way back, so that every state brings about its own end.

      Three ways to build one:

      - A [555](timer) that watches a capacitor fill up and empty. Two resistors set the pace.
      - Two [transistors](npn) that switch each other off, over and over.
      - A [coil](inductor) and a capacitor that pass the same energy to and fro. That gives the smoothest of all waves, but it dies away unless something keeps pushing. Radios work with these.

      Watches and computers use a quartz crystal. It is a tiny tuning fork, and it keeps time to within some fifteen seconds a month.`,
    analogy: `The bamboo pipe in a Japanese garden. Water slowly fills it until it tips over, empties all at once and swings back, *clack*, and starts to fill again.`,
    hood: `
      For the 555 the time for one round is:

      > T = 0.69 × (R1 + 2 × R2) × C

      How often something comes round per second is its **frequency**, in hertz (Hz). The crystal in a watch swings 32,768 times a second. That is a 2 multiplied by itself fifteen times, so if you halve it fifteen times, you get exactly one tick.`,
    figure: {
      circuit: ready('blinks'),
      knobs: [ohms('pace', [4700, 220_000, 47_000], 'Pace')],
      say: (lab) => {
        const r2 = Number(lab.part('pace').props.ohms);
        const t = Math.LN2 * (10_000 + 2 * r2) * 1e-5;
        return `0.69 × (10 kΩ + 2 × ${R(r2)}) × 10 µF = ${t.toFixed(2)} s for one round.`;
      },
    },
    see: ['timer', 'rc', 'inductor', 'waves'],
  },
  {
    id: 'waves',
    title: 'Waves and signals',
    icon: 'wave',
    also: 'AC DC alternating direct sine square triangle hertz frequency amplitude RMS peak',
    summary: 'Voltages that keep changing, and the words for how they do it.',
    body: `
      A battery gives the same voltage all the time. That is **DC**, direct current. The sockets in the wall, a microphone or an aerial give a voltage that keeps changing, up and down around zero. That is **AC**, alternating current.

      Three words describe such a wave:

      - **Frequency:** how often it comes round per second, in hertz (Hz). Ears hear from about 20 Hz to 20,000 Hz.
      - **Peak to peak:** how far it is from its bottom to its top, in volts.
      - **Shape:** sine, square, triangle or ramp. A sine is the purest, a single plain tone. All the others are many sines at once, so they sound sharper.

      A [function generator](generator) makes waves, and an [oscilloscope](scope) shows them.`,
    analogy: `Waves that arrive at a beach. How many come in a minute is the frequency. How far it is from trough to crest is the voltage from peak to peak. The water itself only goes up and down.`,
    hood: `
      How strong is a voltage that is zero half of the time? What counts is how much heat it makes. That leads to its **RMS** value, and for a sine this is the peak divided by 1.41.

      So a sine between +10 V and −10 V heats a resistor just like 7.07 V from a battery. The 230 V of the mains are such a value as well. Their peaks go up to 325 V.`,
    figure: {
      circuit: mat(
        {
          G: ['generator', 0, 8, { wave: 'sine', hz: 2, vpp: 6 }],
          S: ['scope', 9, 6, { time: 0.1, volts1: 2, zero1: 0, level: 0, mode: 'auto' }],
        },
        ['G.+', [9, 8], 'S.1'],
        ['S.gnd', [13, 11], 'G.-'],
      ),
      knobs: [
        choice('Shape', 'G', 'wave', 'sine', [
          ['sine', 'Sine'],
          ['square', 'Square'],
          ['triangle', 'Triangle'],
          ['ramp', 'Ramp'],
        ]),
        dial('Frequency', ['G', 'hz'], [1, 20, 2], 'Hz', { log: true }),
        dial('Peak to peak', ['G', 'vpp'], [0.5, 15, 6], 'V'),
      ],
      say: (lab) => {
        const { hz, vpp } = lab.part('G').props as Record<string, number>;
        return `One wave takes 1 ÷ ${hz!.toPrecision(2)} Hz = ${(1 / hz!).toPrecision(2)} s. A square is 0.1 s wide and 2 V high, so it is ${(vpp! / 2).toFixed(1)} squares from bottom to top.`;
      },
    },
    see: ['generator', 'scope', 'speaker', 'bridge'],
  },
  {
    id: 'logic',
    title: 'Logic',
    icon: 'split',
    also: 'gate digital binary boolean AND OR NOT NAND NOR XOR truth table 0 1',
    summary: 'Only yes and no, and circuits that decide with them.',
    body: `
      Call a voltage near + a **1**, and one near 0 V a **0**, and forget about everything in between. That is *digital*. It doesn't matter any more if a voltage is a little off, so nothing adds up to an error, however many steps there are.

      A **gate** looks at its inputs and makes up its mind:

      - **NOT** says the opposite.
      - **AND** says 1 only if both inputs are 1.
      - **OR** says 1 if at least one of them is.
      - **NAND** and **NOR** are the opposites of AND and OR.
      - **XOR** says 1 if the two are different.

      NAND is the star among them. If you have enough NAND gates, you can build all the others from them, and with those, a whole computer. That is where [Silicon Sandbox](https://farzad-chatrsimab.github.io/silicon-sandbox/) begins, the sequel to this bench.`,
    analogy: `A safe with two keys is an AND: it only opens with both. A room with two doors is an OR: either of them lets you in.`,
    hood: `
      A NOT is one transistor. Its output is held up by a resistor. If the input is 1, the transistor conducts and pulls the output down to 0.

      Put two transistors one after the other, and it takes both to pull the output down: that is a NAND. Put them side by side, and either of them can do it: a NOR.`,
    figure: {
      circuit: ready('nand'),
      knobs: [lever('A', 'A', 'right'), lever('B', 'B', 'right')],
      say: (lab) =>
        `A = ${bit(lab, 'A')}, B = ${bit(lab, 'B')}: NAND says ${lab.light('OUT') > 0.2 ? '1, and the light is on' : '0'}.`,
    },
    table: truth,
    see: ['cmos', 'memory', 'switching', 'display'],
  },
  {
    id: 'cmos',
    title: 'CMOS',
    icon: 'chip',
    also: 'complementary MOSFET gate processor chip power consumption',
    summary: 'Two kinds of MOSFET that take turns: how every modern chip is made.',
    body: `
      A gate made of a transistor and a resistor has a flaw. Whenever its output is 0, current runs through the resistor for nothing. With a billion gates, that would be the end of the battery.

      **CMOS** puts a [P-channel MOSFET](pmos) in the place of the resistor. It switches *off* exactly when the [N-channel](nmos) one switches *on*. One of them pulls the output up, the other pulls it down, and never both. So as long as nothing changes, no current flows at all.

      The C stands for *complementary*: the two complete each other. Every phone and every computer runs on it.`,
    analogy: `A hallway with a door to the street and a door to the garden, joined by a rod, so that one opens when the other shuts. You can go out on either side, but there is never a draught straight through the house.`,
    hood: `
      Something does flow at every change. Each gate is a tiny capacitor that has to be filled or emptied:

      > power = C × V² × f

      Twice as fast is twice as hot. That is why processors take it easy when there is nothing to do. And because the volts count twice over, chips run on less and less of them: 5 V once, about 1 V today.`,
    figure: {
      circuit: ready('cmos-nand'),
      knobs: [lever('A', 'A', 'right'), lever('B', 'B', 'right')],
      say: (lab) => {
        const up = ['upA', 'upB'].filter((_, k) => !lab.part('AB'[k]!).props.right).length;
        return `A = ${bit(lab, 'A')}, B = ${bit(lab, 'B')}: ${
          up
            ? `${up === 2 ? 'both upper transistors pull' : 'one of the upper transistors pulls'} the output up to 1`
            : 'both lower transistors together pull the output down to 0'
        }.`;
      },
    },
    see: ['nmos', 'pmos', 'logic', 'memory'],
  },
  {
    id: 'memory',
    title: 'Memory',
    icon: 'memory',
    also: 'latch flip-flop bit SRAM DRAM bistable storage',
    summary: 'Two gates that hold each other in place can remember one bit.',
    body: `
      Take two NOT gates, and connect the output of each to the input of the other. If the left one says 1, the right one says 0, and that is just what the left one needs to hear to go on saying 1. Nothing changes by itself any more. The pair *remembers*.

      That is one **bit**: one yes or no. Give it a nudge from outside, by pressing a button, and it flips over and stays there. Its name is **latch**, or flip-flop.

      Switch off the power, and it has forgotten everything. That is why you have to save your work.`,
    analogy: `A see-saw with a ball in a groove along the top. The ball rolls to the lower end and holds it down, until somebody pushes the other end.`,
    hood: `
      This is [positive feedback](feedback): each transistor confirms the other. There is a third position, exactly in the middle, with both half open. Like a pencil on its tip, it doesn't last. The tiniest nudge decides which way it falls.

      The fast memory inside a processor (SRAM) is built like this, with six transistors to a bit. The large main memory (DRAM) has only a tiny [capacitor](capacitor) for every bit. That leaks, so it has to be topped up many times a second.`,
    figure: {
      circuit: ready('latch'),
      knobs: [hold('Left button', 'one'), hold('Right button', 'other')],
      say: (lab) =>
        `The ${lab.light('red') > lab.light('green') ? 'red' : 'green'} light is on, and it stays on until somebody presses the other button.`,
    },
    see: ['logic', 'feedback', 'capacitor', 'npn'],
  },
];
