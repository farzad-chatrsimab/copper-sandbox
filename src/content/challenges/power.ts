/** Volts and muscles: steady voltages, bigger signals, and something that moves. */
import { Bench } from '../../circuits/bench';
import { A, V } from '../words';
import { between, DARK } from './attempt';
import type { Challenge } from './types';

export const VOLTS: Challenge[] = [
  {
    id: 'muscle',
    title: 'More muscle',
    blurb: 'A small button, a hungry motor, and something that has to come between them.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('More muscle', { battery: 'aa2' });
      b.put('button', 'e4', {}, { id: 'button', label: 'BUTTON' });
      b.put('motor', 'f21', {}, { id: 'motor', label: 'MOTOR' });
      if (solved) {
        b.across('resistor', 'b6', 'b10', { ohms: 10_000 });
        b.put('nmos', 'a14', { model: 'IRLZ44N' });
        b.across('diode', 'i23', 'i19', { model: '1N5819' });
        // (The big transistor has its legs in another order than the small ones: G, D, S.)
        b.join('T4', '+').join('T6', 'T14').join('T10', '-').join('T16', '-');
        b.join('B21', '+').join('B23', 'T15').join('B19', 'B21');
      }
      return b.done();
    },
    goal: `Hold **BUTTON** down, and **MOTOR** has to get going: at least 5000 turns a minute after two seconds. But no more than 10 mA may go through BUTTON, and MOTOR takes more than an amp to get started. When you let go, it has to run down, and nothing may break.`,
    hints: [
      `BUTTON can't carry that current. It can only give the word, and something stronger has to do the work. A relay? The ones in the drawer won't move for 3 V. So take a transistor.`,
      `The gate of a MOSFET only wants to be filled, and that takes next to no current. The IRLZ44N is a big one that is wide awake with 3 V at its gate.`,
      `And when you let go? The gate stays full, and the motor runs on and on. A resistor of 10 kΩ from the gate to − empties it.`,
      `A motor is also a coil, and coils kick when they are cut off. This transistor can take it, but not everything can. A diode across the motor, with its stripe towards +, gives the current a way round.`,
    ],
    check: (t) => {
      const hand = t
        .press('button')
        .record(2, 0.05, (q) => Math.abs(q.amps('button.a1') + q.amps('button.a2')))
        .reduce((most, a) => Math.max(most, a), 0);
      const speed = (): number => Math.round(Math.abs(t.read('motor').rpm ?? 0) / 10) * 10;
      const rpm = speed();
      t.expect(
        rpm >= 5000,
        `After two seconds, MOTOR turns at ${rpm} rpm.`,
        rpm < 100
          ? "Press BUTTON, and MOTOR doesn't turn."
          : `After two seconds, MOTOR only turns at ${rpm} rpm.`,
      );
      t.expect(
        hand <= 0.01,
        hand < DARK ? 'Next to nothing goes through BUTTON.' : `BUTTON carries ${A(hand)} at most.`,
        `BUTTON has to carry ${A(hand)}. No more than 10 mA would be right.`,
      );
      if (rpm < 100) return;
      const later = (t.press('button', false).run(5), speed());
      t.expect(
        later <= 300,
        'Let go, and it runs down.',
        `Five seconds after letting go, it still turns at ${later} rpm.`,
      );
    },
    done: `A finger moves a button, the button moves next to nothing, and next to nothing moves a motor. The same circuit with a chip in place of the finger drives every fan, drill and toy car.`,
    guide: ['nmos', 'motor', 'switching', 'inductor'],
  },
  {
    id: 'five',
    title: 'Five, whatever happens',
    blurb: 'The supply wanders about. The output must not.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Five, whatever happens', { supply: { volts: 9, limit: 1 }, rails: true });
      b.put('flag', 'f20', {}, { id: 'out', label: 'OUT' });
      b.across('resistor', 'h20', 'h24', { ohms: 100, watts: 0.5 }, { id: 'load', label: 'LOAD' });
      b.join('B24', '_-');
      if (solved) {
        b.put('regulator', 'a10', { model: '7805' });
        b.across('capacitor', 'e8', 'e10', { farads: 3.3e-7 });
        b.across('capacitor', 'e12', 'e14', { farads: 1e-7 });
        b.join('T8', '-').join('T10', '+').join('T11', '-').join('T14', '-').join('T12', 'B20');
      }
      return b.done();
    },
    goal: `Keep **OUT** at 5 V, give or take a quarter of a volt, while the supply wanders between 7.5 and 12 V, and with the resistor **LOAD** as well as without it.`,
    hints: [
      `Two resistors that share the voltage won't do: when the supply rises, so does the middle.`,
      `Something has to push back. The 7805 does nothing else. It has three legs: one for what comes in, one for 0 V, and one for what comes out.`,
      `Or build one yourself: a Zener diode of 5.6 V holds the base of a transistor, and its emitter follows 0.7 V below that. 10 kΩ from OUT to − keep it busy when LOAD is gone.`,
      `The in leg of a 7805 to +, its middle leg to −, its out leg to OUT. (On a real bench, it wants a small capacitor on either side as well.)`,
    ],
    check: (t) => {
      const seen: { volts: number; there: boolean; out: number }[] = [];
      for (const there of [true, false])
        for (const volts of [7.5, 9, 12]) {
          t.without('load', !there).set('V', { volts }).settle();
          seen.push({ volts, there, out: t.volts('out.p', 'V.-') });
        }
      const all = seen.map((s) => s.out);
      const [low, high] = [Math.min(...all), Math.max(...all)];
      const off = (s: { out: number }): number => Math.abs(s.out - 5);
      const worst = seen.reduce((w, s) => (off(s) > off(w) ? s : w));
      t.expect(
        low >= 4.75 && high <= 5.25,
        V(low) === V(high) ? `OUT stays at ${V(low)}.` : `OUT stays between ${V(low)} and ${V(high)}.`,
        `With ${V(worst.volts)} from the supply and ${worst.there ? '' : 'without '}LOAD, OUT is at ${V(worst.out)}.`,
      );
    },
    done: `Inside, a regulator compares what comes out with a voltage of its own, and opens or closes a big transistor until they agree. What it takes away turns into heat, which is why the big ones have a metal back.`,
    guide: ['regulator', 'zener', 'npn'],
  },
  {
    id: 'ten-times',
    title: 'Ten times as much',
    blurb: 'Not nine and not eleven.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Ten times as much', { battery: '9v', rails: true });
      const wave = { wave: 'sine', hz: 100, vpp: 0.4, offset: 0.35 };
      b.beside('generator', -2, 10, wave, { id: 'signal' });
      b.put('flag', 'f4', {}, { id: 'in', label: 'IN' });
      b.put('flag', 'f22', {}, { id: 'out', label: 'OUT' });
      b.join('signal.+', 'B4').join('signal.-', '_-');
      if (solved) {
        b.put('opamp', 'f12');
        b.across('resistor', 'h13', 'h9', { ohms: 18_000 });
        b.across('resistor', 'i13', 'i17', { ohms: 2000 });
        b.join('T12', '+').join('B15', '_-').join('B9', 'B12').join('B17', '_-');
        b.join('B4', 'B14').join('B12', 'B22');
      }
      return b.done();
    },
    goal: `Whatever voltage there is at **IN**, there has to be ten times as much at **OUT**, give or take a twentieth. The generator makes something between 0.1 and 0.6 V, sometimes steady and sometimes a hundred waves a second.`,
    hints: [
      `An op-amp does whatever it takes to make its two inputs equal. Show it only a tenth of its own output, and it has to make the output ten times as big as the input.`,
      `Two resistors from the output to − share the voltage. Between them there has to be a tenth of it.`,
      `So one has to be nine times as big as the other: 18 kΩ and 2 kΩ, for example. The big one goes to the output.`,
      `IN to in1+. 18 kΩ from out1 to in1−, 2 kΩ from in1− to −, and out1 to OUT. And the chip wants its supply: v+ to +, v− to −.`,
    ],
    check: (t) => {
      const steady = [0.1, 0.35, 0.6].map((offset) => {
        t.set('signal', { vpp: 0, offset }).settle();
        return [t.volts('in.p', 'V.-'), t.volts('out.p', 'V.-')] as const;
      });
      const wrong = steady.find(([a, z]) => !between(z / a, 9.5, 10.5));
      const [a, z] = wrong ?? steady[1]!;
      const text = `${V(a)} at IN turn into ${V(z)} at OUT.`;
      if (!t.expect(!wrong, text, `${text} That is ${times(z / a)}.`)) return;
      t.set('signal', { vpp: 0.4, offset: 0.35 }).run(0.3).run(0.1);
      const size = (at: string): number => t.swing(at)[1] - t.swing(at)[0];
      const ratio = size('out.p') / size('in.p');
      t.expect(
        between(ratio, 9.5, 10.5),
        'And the waves are ten times as big, too.',
        `But the waves come out ${times(ratio)}.`,
      );
    },
    done: `The chip itself makes everything a hundred thousand times bigger, which is of no use to anybody. Two resistors tame it, and then only they count. That trick is called [feedback](feedback).`,
    guide: ['opamp', 'amplifying', 'feedback'],
  },
  {
    id: 'waves',
    title: 'Out of the waves',
    blurb: 'It goes up and down fifty times a second. Make it stop.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Out of the waves');
      b.beside('generator', -2, 9, { wave: 'sine', hz: 50, vpp: 20 }, { id: 'waves' });
      b.across('resistor', 'c22', 'c26', { ohms: 1000 }, { id: 'load', label: 'LOAD' });
      if (solved) {
        b.put('bridge', 'e5');
        b.put('electrolytic', 'e14', { farads: 2.2e-4, volts: 16 });
        b.join('waves.+', 'B5').join('waves.-', 'B7').join('T5', '+').join('T7', '-');
        b.join('T14', '+').join('T15', '-').join('T22', '+').join('T26', '-');
      }
      return b.done();
    },
    goal: `The generator goes from +10 V to −10 V and back, fifty times a second. Turn that into something steady for **LOAD**: never less than 6 V, always the same way round, and going up and down by no more than 1 V.`,
    hints: [
      `A diode lets current through in only one direction. That is the first half of the job.`,
      `A big capacitor beside LOAD fills up at the top of each wave, and keeps LOAD going until the next one.`,
      `How big? LOAD takes 9 mA. In the 20 ms from wave to wave, that takes 1 V out of 180 µF.`,
      `With a bridge rectifier, both halves of the wave count, and half the capacitor will do.`,
    ],
    check: (t) => {
      const volts = t.run(1).record(0.06, 2e-4, (q) => q.volts('load.a', 'load.b'));
      const [low, high] = [Math.min(...volts), Math.max(...volts)];
      const least = low * high <= 0 ? 0 : Math.min(Math.abs(low), Math.abs(high));
      if (high - low < 0.05 && least < 0.05) return void t.expect(false, '', 'LOAD gets no voltage at all.');
      if (low < -0.5 && high > 0.5)
        return void t.expect(
          false,
          '',
          `LOAD gets everything from ${V(low)} to ${V(high)}: both ways round.`,
        );
      t.expect(
        least >= 6,
        `LOAD always gets ${V(least)} or more.`,
        `At times, LOAD only gets ${V(least)}. It should be 6 V or more.`,
      );
      t.expect(
        high - low <= 1,
        `It goes up and down by ${V(high - low)}.`,
        `It goes up and down by ${V(high - low)}. No more than 1 V would be right.`,
      );
    },
    done: `Every old-fashioned power adapter has these parts inside, behind a transformer. A [regulator](regulator) after them takes away the rest of the ripple.`,
    guide: ['bridge', 'diode', 'electrolytic', 'waves'],
  },
];

const times = (x: number): string => `${x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)} times as much`;
