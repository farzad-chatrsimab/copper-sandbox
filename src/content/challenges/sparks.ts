/** First sparks: lights, resistors, a knob and two switches. */
import { Bench } from '../../circuits/bench';
import { A, V } from '../words';
import { between, DARK } from './attempt';
import type { Challenge } from './types';

export const SPARKS: Challenge[] = [
  {
    id: 'light',
    title: 'Let there be light',
    blurb: 'An LED, a battery, and something missing.',
    level: 1,
    bench: (solved) => {
      const b = new Bench('Let there be light', { battery: '9v' });
      b.across('led', 'e14', 'e15', { color: 'red' }, { id: 'light', label: 'LIGHT' });
      if (solved) {
        b.across('resistor', '+14', 'a14', { ohms: 470 });
        b.join('T15', '-');
      }
      return b.done();
    },
    goal: `Make **LIGHT** shine, with between 5 and 20 mA going through it. The battery gives 9 V, which is far too much for an LED on its own.`,
    hints: [
      `Current only flows in a loop: out of the battery at +, through whatever is in its way, and back in at −. The battery's wires lead to the two long rails at the top.`,
      `Put a resistor into the loop, before the LED or after it. It keeps the current small.`,
      `LIGHT takes about 2 V, so 7 V are left for the resistor. 7 V ÷ 470 Ω makes 15 mA.`,
      `A 470 Ω resistor from the + rail to the column with the long leg, and a wire from the column with the short leg to the − rail.`,
    ],
    check: (t) => {
      const amps = t.settle(0.5).amps('light.a');
      t.expect(
        between(amps, 5e-3, 20e-3),
        `${A(amps)} go through LIGHT.`,
        amps < 1e-5
          ? 'No current gets through LIGHT.'
          : `${A(amps)} go through LIGHT. Between 5 and 20 mA would be right.`,
      );
    },
    done: `Something that pushes, something that does a job, and a resistor that keeps the current in check. Nearly every circuit has a corner that looks like this.`,
    guide: ['circuit', 'led', 'resistor', 'ohms-law'],
  },
  {
    id: 'own',
    title: 'Each on its own',
    blurb: 'Two lights, and one can go without taking the other along.',
    level: 1,
    bench: (solved) => {
      const b = new Bench('Each on its own', { battery: '9v' });
      b.across('led', 'e8', 'e9', { color: 'red' }, { id: 'red', label: 'RED' });
      b.across('led', 'e20', 'e21', { color: 'green' }, { id: 'green', label: 'GREEN' });
      if (solved)
        for (const x of [8, 20]) {
          b.across('resistor', `+${x}`, `a${x}`, { ohms: 470 });
          b.join(`T${x + 1}`, '-');
        }
      return b.done();
    },
    goal: `Make **RED** and **GREEN** shine, with 3 to 20 mA each. When one of them is pulled out, the other one has to go on shining as if nothing had happened.`,
    hints: [
      `In a row they share a single loop. Break it anywhere, and everything is dark. So they need a loop each.`,
      `Can they share a resistor? Try it. RED is content with fewer volts, and takes nearly all of the current.`,
      `From the + rail through 470 Ω to the long leg of RED, and from its short leg to the − rail. Then the same again for GREEN.`,
    ],
    check: (t) => {
      const both = { red: t.settle().amps('red.a'), green: t.amps('green.a') };
      const ok = between(both.red, 3e-3, 20e-3) && between(both.green, 3e-3, 20e-3);
      const got = `RED gets ${A(both.red)}, and GREEN ${A(both.green)}.`;
      if (!t.expect(ok, got, `${got} Between 3 and 20 mA each would be right.`)) return;
      for (const [out, stays] of [
        ['red', 'green'],
        ['green', 'red'],
      ] as const) {
        const amps = t.without(out).settle().amps(`${stays}.a`);
        t.without(out, false);
        const [Out, Stays] = [out.toUpperCase(), stays.toUpperCase()];
        t.expect(
          between(amps / both[stays], 0.8, 1.25),
          `With ${Out} pulled out, ${Stays} doesn't notice.`,
          amps < DARK
            ? `With ${Out} pulled out, ${Stays} goes dark.`
            : `With ${Out} pulled out, ${Stays} gets ${A(amps)}.`,
        );
      }
    },
    done: `Things side by side know nothing of each other. That is why the fridge keeps running when a lamp in the kitchen burns out.`,
    guide: ['parallel', 'series', 'led'],
  },
  {
    id: 'half',
    title: 'Half of it',
    blurb: 'Make 4.5 V out of 9 V, and keep it there.',
    level: 1,
    bench: (solved) => {
      const b = new Bench('Half of it', { battery: '9v', rails: true });
      b.put('flag', 'f14', {}, { id: 'out', label: 'OUT' });
      b.across('resistor', 'h14', 'h18', { ohms: 10_000 }, { id: 'load', label: 'LOAD' });
      b.join('B18', '_-');
      if (solved) {
        b.across('resistor', '_+14', 'j14', { ohms: 1000 });
        b.across('resistor', 'g14', 'g10', { ohms: 1000 });
        b.join('B10', '_-');
      }
      return b.done();
    },
    goal: `Bring **OUT** to half of the battery's voltage: 4.5 V, give or take a quarter of a volt. It has to be there with the resistor **LOAD**, and stay there when LOAD is pulled out.`,
    hints: [
      `Two resistors in a row from + to − share the voltage between them. If they are equal, there is half of it in the middle.`,
      `LOAD stands next to the lower one and takes some of the current, so the middle sinks. How far? Point at it.`,
      `The more current goes through your two resistors, the less LOAD matters. It wants 0.45 mA, so give them ten times as much.`,
      `Two of 1 kΩ will do: one from the + rail to the column of OUT, one from there to the − rail.`,
    ],
    check: (t) => {
      for (const there of [true, false]) {
        const volts = t.without('load', !there).settle().volts('out.p', 'V.-');
        const got = `${there ? 'With' : 'Without'} LOAD, OUT is at ${V(volts)}.`;
        t.expect(between(volts, 4.25, 4.75), got, `${got} 4.5 V would be right.`);
      }
    },
    done: `Give a divider ten times the current that is taken from its middle: that is the usual rule. When something wants more than that, it needs help from a [regulator](regulator) or an [op-amp](opamp).`,
    guide: ['divider', 'resistor', 'voltage'],
  },
  {
    id: 'dimmer',
    title: 'From dark to bright',
    blurb: 'A knob for a light, all the way down to nothing.',
    level: 1,
    bench: (solved) => {
      const b = new Bench('From dark to bright', { battery: '9v' });
      b.put('pot', 'e5', { ohms: 10_000, turn: 0.5 }, { id: 'knob', label: 'KNOB' });
      b.across('led', 'e18', 'e19', { color: 'yellow' }, { id: 'light', label: 'LIGHT' });
      if (solved) {
        b.across('resistor', 'b14', 'b18', { ohms: 470 });
        b.join('T5', '-').join('T7', '+').join('T6', 'T14').join('T19', '-');
      }
      return b.done();
    },
    goal: `**KNOB** has to decide how bright **LIGHT** is: dark with the knob all the way to one side, at least 5 mA with the knob all the way to the other, and something in between on the way.`,
    hints: [
      `A potentiometer is a resistor with a third leg that slides along it. With + on one outer leg and − on the other, the middle leg can have any voltage in between.`,
      `Do you use only two of its legs? Then no more than 10 kΩ can get in the way, and that still leaves 0.7 mA. LIGHT glows on.`,
      `All the way up, the middle leg is at 9 V. So LIGHT needs a resistor of its own.`,
      `The outer legs to + and −. From the middle leg through 470 Ω to the long leg of LIGHT, and from its short leg to −.`,
    ],
    check: (t) => {
      const turns = Array.from({ length: 11 }, (_, k) => k / 10);
      const amps = turns.map((turn) => t.set('knob', { turn }).settle(0.1).amps('light.a'));
      const [low, high] = [Math.min(amps[0]!, amps[10]!), Math.max(amps[0]!, amps[10]!)];
      const dark = t.expect(
        low <= DARK,
        'All the way to one side, LIGHT is dark.',
        `LIGHT never gets dark: ${A(low)} are the least it gets.`,
      );
      const bright = t.expect(
        high >= 5e-3,
        `All the way to the other side, LIGHT gets ${A(high)}.`,
        high <= DARK
          ? 'LIGHT stays dark, whichever way KNOB is turned.'
          : `LIGHT gets ${A(high)} at most. 5 mA would be right.`,
      );
      if (!dark || !bright) return;
      const some = amps.filter((a) => a > 3 * DARK && a < high * 0.9).length;
      t.expect(
        some >= 2,
        'On the way there is something in between.',
        'It is all or nothing, with nothing in between.',
      );
    },
    done: `The knob makes a voltage, and the resistor makes a current of it. The first part of the turn does nothing: below 1.6 V or so, a yellow LED doesn't stir.`,
    guide: ['pot', 'divider', 'led'],
  },
  {
    id: 'stairs',
    title: 'Upstairs, downstairs',
    blurb: 'One lamp, two switches, and neither of them is in charge.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Upstairs, downstairs', { battery: 'aa4' });
      b.put('slide', 'e5', {}, { id: 'down', label: 'DOWN' });
      b.put('slide', 'e14', {}, { id: 'up', label: 'UP' });
      b.put('bulb', 'e22', { kind: '6v' }, { id: 'lamp', label: 'LAMP' });
      if (solved) b.join('+', 'T6').join('T5', 'T14').join('T7', 'T16').join('T15', 'T22').join('T24', '-');
      return b.done();
    },
    goal: `A lamp on the stairs, and a switch at either end. Whichever you flick, **DOWN** or **UP**: if **LAMP** was off it goes on, and if it was on it goes off.`,
    hints: [
      `Two ordinary switches in a row won't do: when one of them is off, the other one is useless. But these two have three legs. The middle one is always joined to one of the outer two.`,
      `Offer the current two ways to get from one switch to the other. It only gets through when both of them point to the same one.`,
      `+ to the middle leg of DOWN, and its two outer legs to the two outer legs of UP. From the middle leg of UP to LAMP, and on to −.`,
    ],
    check: (t) => {
      const lit = (down: boolean, up: boolean): boolean | null => {
        const amps = Math.abs(
          t.set('down', { right: down }).set('up', { right: up }).settle().amps('lamp.a'),
        );
        return amps > 0.08 ? true : amps < 1e-3 ? false : null;
      };
      // Once round: every step is one flick of one switch.
      const seen = [
        lit(false, false),
        lit(true, false),
        lit(true, true),
        lit(false, true),
        lit(false, false),
      ];
      if (seen.some((s) => s === null))
        return void t.expect(false, '', 'LAMP only glimmers. It wants the full 6 V, and 150 mA.');
      const idle = [1, 2, 3, 4].filter((k) => seen[k] === seen[k - 1]);
      const who =
        idle.length === 1 || idle.every((k) => k % 2 === idle[0]! % 2) ? (idle[0]! % 2 ? 'DOWN' : 'UP') : '';
      t.expect(
        !idle.length,
        'Each flick of either switch turns LAMP on or off.',
        idle.length === 4
          ? `Whatever the switches do, LAMP stays ${seen[0] ? 'on' : 'off'}.`
          : `There are times when flicking ${who || 'a switch'} changes nothing.`,
      );
    },
    done: `Stairs and long corridors are wired like this. You could also say: two switches, and a circuit that notices whether they agree. A little further down, under *Yes and no*, that is called an XOR.`,
    guide: ['slide', 'switch', 'bulb'],
  },
];
