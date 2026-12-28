/** Yes and no: switches that ask, and a light that answers. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import { baseInput, input, nandGate, norGate, output } from '../scenarios/logic';
import { gate, shines } from './attempt';
import type { Challenge, Table } from './types';

/** What there is at first: the switches, and a light that hangs on column 22. */
function start(name: string, inputs: string[]): Circuit {
  const b = new Bench(name, { battery: '9v', rails: true });
  for (const i of inputs) input(b, i as 'A' | 'B');
  output(b, 22);
  return b.done();
}

const out = (inputs: string[], rule: (...on: boolean[]) => boolean): Table => ({
  inputs,
  outputs: ['OUT'],
  rule: (...on) => [rule(...on)],
});

const two = ['A', 'B'];

/** Two diodes, two transistors: yes when only one of A and B says so. It comes out in column 22. */
function either(b: Bench): void {
  input(b, 'A');
  input(b, 'B');
  // One of them is enough to pull column 22 up…
  b.across('diode', 'a4', 'a8');
  b.across('diode', 'j4', 'j8');
  b.across('resistor', 'b8', 'b12', { ohms: 470 });
  b.join('B8', 'T8').join('T12', 'T22');
  // …but both together pull it down.
  b.across('resistor', 'c4', 'c9', { ohms: 10_000 });
  b.across('resistor', 'i4', 'i9', { ohms: 10_000 });
  b.put('npn', 'c14');
  b.put('npn', 'c18');
  b.join('T14', '-').join('T16', 'T18').join('T20', 'T22').join('T9', 'T15').join('B9', 'T19');
}

export const YES_AND_NO: Challenge[] = [
  {
    id: 'or',
    title: 'Build an OR',
    blurb: 'One yes is enough.',
    level: 1,
    bench: (solved) => {
      if (!solved) return start('Build an OR', two);
      const b = new Bench('Build an OR', { battery: '9v', rails: true });
      input(b, 'A');
      input(b, 'B');
      b.across('diode', 'b4', 'b8');
      b.across('diode', 'i4', 'i8');
      b.join('T8', 'T22').join('B8', 'T22');
      output(b, 22);
      return b.done();
    },
    goal: `**OUT** should shine when **A** says yes, when **B** says yes, and when both of them do. A switch says yes when its middle leg is at +. OUT hangs on column 22, at the top.`,
    ...gate(out(two, (a, b) => a || b)),
    hints: [
      `Just two wires, from A and from B to column 22? When one says yes and the other says no, that is a short circuit.`,
      `Current may go from each switch to OUT, but never from one switch into the other. What lets it through in only one direction?`,
      `A diode from the middle leg of A to column 22, with its stripe towards OUT. And another one from B.`,
    ],
    done: `Two diodes are all it takes. The catch: each costs 0.7 V. After a few such gates in a row, not much is left of a yes. Transistors make a fresh one every time.`,
    guide: ['logic', 'diode'],
  },
  {
    id: 'and',
    title: 'Build an AND',
    blurb: 'Both have to agree.',
    level: 1,
    bench: (solved) => {
      if (!solved) return start('Build an AND', two);
      const b = new Bench('Build an AND', { battery: '9v', rails: true });
      input(b, 'A');
      input(b, 'B');
      b.across('resistor', '+22', 'a22', { ohms: 1000 });
      b.across('diode', 'b8', 'b4');
      b.across('diode', 'i8', 'i4');
      b.join('T8', 'T22').join('B8', 'T22');
      output(b, 22);
      return b.done();
    },
    goal: `**OUT** should shine only when **A** and **B** both say yes.`,
    ...gate(out(two, (a, b) => a && b)),
    hints: [
      `Think of it the other way round: OUT is on, unless one of the switches pulls it down.`,
      `Let a resistor of 1 kΩ pull column 22 up to +. Now A and B only need a way to pull it down, without getting in each other's way.`,
      `A diode from column 22 to the middle leg of A, with its stripe towards A. And another one to B.`,
    ],
    done: `The same two diodes as in an OR, turned round, and a resistor. When A is at −, it swallows all the current that OUT could have had.`,
    guide: ['logic', 'diode'],
  },
  {
    id: 'not',
    title: 'Build a NOT',
    blurb: 'Whatever A says, it says the opposite.',
    level: 2,
    bench: (solved) => {
      if (!solved) return start('Build a NOT', ['A']);
      const b = new Bench('Build a NOT', { battery: '9v', rails: true });
      baseInput(b, 'A');
      b.put('npn', 'c12');
      b.across('resistor', '+22', 'a22', { ohms: 470 });
      b.join('T8', 'T13').join('T12', '-').join('T14', 'T22');
      output(b, 22);
      return b.done();
    },
    goal: `**OUT** should shine when **A** says no, and be dark when A says yes.`,
    ...gate(out(['A'], (a) => !a)),
    hints: [
      `A yes has to turn into a no. That takes something that is worked by one current and switches another: a transistor.`,
      `Let a resistor of 470 Ω pull column 22 up to +. When A says yes, the transistor has to pull it down to −.`,
      `From the middle leg of A through 10 kΩ to the base of an NPN transistor. Its emitter to −, its collector to column 22.`,
    ],
    done: `The smallest gate there is, and the only one with a mind of its own. Put it behind an OR or an AND, and you have a NOR or a NAND.`,
    guide: ['logic', 'npn', 'switching'],
  },
  {
    id: 'nor',
    title: 'Build a NOR',
    blurb: 'Yes, but only if nobody else does.',
    level: 2,
    bench: (solved) => (solved ? { ...norGate(), name: 'Build a NOR' } : start('Build a NOR', two)),
    goal: `**OUT** should shine only when neither **A** nor **B** says yes.`,
    ...gate(out(two, (a, b) => !(a || b))),
    hints: [
      `It is a NOT with two switches. Each of them has to be able to pull column 22 down on its own.`,
      `So take two transistors side by side: both collectors to column 22, both emitters to −.`,
      `A through 10 kΩ to the base of one, B through 10 kΩ to the base of the other. And 470 Ω from + to column 22.`,
    ],
    done: `The computer that flew to the Moon with Apollo did all its thinking with NOR gates: thousands of them, and no other kind.`,
    guide: ['logic', 'npn', 'parallel'],
  },
  {
    id: 'nand',
    title: 'Build a NAND',
    blurb: 'Yes, unless both of them do.',
    level: 2,
    bench: (solved) => (solved ? { ...nandGate(), name: 'Build a NAND' } : start('Build a NAND', two)),
    goal: `**OUT** should shine, unless **A** and **B** both say yes.`,
    ...gate(out(two, (a, b) => !(a && b))),
    hints: [
      `Again a NOT with two switches. But now it takes both of them to pull column 22 down.`,
      `Two transistors in a row only let current through when both are on.`,
      `The collector of the upper one to column 22, its emitter to the collector of the lower one, and the emitter of that one to −. A and B through 10 kΩ each to the bases, and 470 Ω from + to column 22.`,
    ],
    done: `This one is enough for everything. If you have plenty of NANDs, you can build every other gate, and with those a whole computer.`,
    guide: ['logic', 'npn', 'series'],
  },
  {
    id: 'xor',
    title: 'Build an XOR',
    blurb: 'One or the other, but not both.',
    level: 3,
    bench: (solved) => {
      if (!solved) return start('Build an XOR', two);
      const b = new Bench('Build an XOR', { battery: '9v', rails: true });
      either(b);
      output(b, 22);
      return b.done();
    },
    goal: `**OUT** should shine when only one of **A** and **B** says yes. When they agree, it should be dark.`,
    ...gate(out(two, (a, b) => a !== b)),
    hints: [
      `It is an OR with one exception. So build the OR first, and then think about what has to happen when both say yes.`,
      `Two transistors in a row only let current through when both are on. They can pull column 22 down.`,
      `So that this doesn't turn into a short circuit, the current from the two diodes has to go through 470 Ω on its way to column 22.`,
    ],
    done: `There is a sneaky way, too. Current only flows between A and B when they disagree, sometimes one way and sometimes the other. A [bridge rectifier](bridge) always turns it the right way round for OUT, and that is all it takes.`,
    guide: ['logic', 'npn', 'diode'],
  },
  {
    id: 'latch',
    title: 'Something to remember',
    blurb: 'Two buttons, and a light that knows which one was the last.',
    level: 3,
    bench: (solved) => {
      const b = new Bench('Something to remember', { battery: '9v', rails: true });
      b.put('button', 'e1', {}, { id: 'set', label: 'SET' });
      b.put('button', 'e5', {}, { id: 'reset', label: 'RESET' });
      if (solved) {
        b.put('npn', 'c10');
        b.put('npn', 'c16');
        b.across('resistor', '+12', 'a12', { ohms: 1000 });
        b.across('resistor', '+18', 'a18', { ohms: 470 });
        // Each transistor holds the other one's base.
        b.across('resistor', 'h12', 'h17', { ohms: 10_000 });
        b.across('resistor', 'j18', 'j11', { ohms: 10_000 });
        b.join('T10', '-').join('T16', '-').join('T12', 'B12').join('B17', 'T17');
        b.join('T18', 'B18').join('B11', 'T11').join('T18', 'T22');
        b.join('T1', '-').join('T3', 'T17').join('T5', '-').join('T7', 'T11');
      }
      output(b, 22);
      return b.done();
    },
    goal: `Press **SET**, and **OUT** shines, and goes on shining when you let go. Press **RESET**, and it goes dark and stays dark. The circuit has to remember which button was the last.`,
    hints: [
      `A light that keeps itself on: something it does has to be the reason why it goes on doing it.`,
      `Take two NOTs, and let each of them tell the other one what to do. When one is on, it holds the other one off, and the other way round. Both ways are stable.`,
      `Two NPN transistors with a resistor from + to each collector. From each collector 10 kΩ to the base of the other one. Column 22 hangs on one of the collectors.`,
      `Now each button only has to pull one of the bases down to − for a moment. The transistor there goes off, and everything tips over.`,
    ],
    check: (t) => {
      const push = (id: 'set' | 'reset'): (boolean | null)[] => {
        t.press(id).settle();
        const now = shines(t, 'OUT');
        t.press(id, false).settle(1);
        return [now, shines(t, 'OUT')];
      };
      const steps = (['set', 'reset', 'reset', 'set', 'set'] as const).map((id) => ({ id, seen: push(id) }));
      const wrong = steps.find(({ id, seen }) => seen.some((s) => s !== (id === 'set')));
      if (!wrong)
        return void t.expect(
          true,
          'OUT always knows which button was the last, also when they are let go.',
          '',
        );
      const [name, want] = [wrong.id.toUpperCase(), wrong.id === 'set'];
      const [held, after] = wrong.seen;
      t.expect(
        false,
        '',
        held !== want
          ? `Press ${name}, and OUT ${held === null ? 'only glimmers' : held ? 'goes on shining' : 'stays dark'}.`
          : `Let go of ${name}, and OUT ${after === null ? 'only glimmers' : after ? 'shines again' : 'goes dark again'}.`,
      );
    },
    done: `That is one bit of memory. The fastest memory in every computer works like this, with six transistors for each bit, and there are millions of them on a single chip.`,
    guide: ['memory', 'npn', 'feedback'],
  },
  {
    id: 'adder',
    title: 'One plus one',
    blurb: 'Two bits go in, and their sum comes out.',
    level: 3,
    bench: (solved) => {
      const b = new Bench('One plus one', { battery: '9v', rails: true });
      if (solved) {
        either(b);
        // Both of them: two diodes that can hold column 22 of the bottom half down.
        b.across('resistor', '_+22', 'j22', { ohms: 1000 });
        b.across('diode', 'h22', 'h18');
        b.across('diode', 'g22', 'g14');
        b.join('B18', 'T4').join('B14', 'B4');
      } else {
        input(b, 'A');
        input(b, 'B');
      }
      output(b, 22, 'SUM');
      output(b, 22, 'CARRY', 'B');
      return b.done();
    },
    goal: `Add two bits. **SUM** should shine when only one of **A** and **B** says yes, **CARRY** only when both do. Read the lights as a binary number: CARRY counts 2, SUM counts 1. Both hang on column 22, SUM at the top and CARRY at the bottom.`,
    ...gate({
      inputs: two,
      outputs: ['CARRY', 'SUM'],
      rule: (a, b) => [a! && b!, a !== b],
    }),
    hints: [
      `You know both of them already: SUM is an XOR, and CARRY is an AND.`,
      `They can share the switches. Build one, try it out, then build the other one next to it.`,
      `Is there no room left? The top and the bottom half of the board know nothing of each other. That makes 30 columns twice.`,
    ],
    done: `1 + 1 = 10, in binary. This is called a half adder. Two of them and an OR add a column with a carry coming in, and a row of those adds numbers of any size. Where this leads you can see in [Silicon Sandbox](https://farzad-chatrsimab.github.io/silicon-sandbox/): there you build whole computers, and can look into their processor until you see its gates.`,
    guide: ['logic', 'cmos', 'memory'],
  },
];
