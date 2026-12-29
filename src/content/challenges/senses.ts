/** Time and senses: circuits that wait, blink, hum, and notice what goes on around them. */
import { Bench } from '../../circuits/bench';
import { A } from '../words';
import { astable } from '../scenarios/time';
import { speaker } from '../scenarios/sound';
import { DARK, LIT } from './attempt';
import type { Challenge } from './types';

export const SENSES: Challenge[] = [
  {
    id: 'fridge',
    title: 'Shut the door!',
    blurb: 'Somebody has left the fridge open.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Shut the door!', { battery: '9v' });
      b.put('ldr', 'e5', { lux: 100 }, { id: 'eye', label: 'EYE' });
      b.put('buzzer', 'e20', {}, { id: 'buzzer', label: 'BUZZER' });
      if (solved) {
        b.put('npn', 'e13', {}, { id: 'transistor' });
        b.across('resistor', 'b14', 'b10', { ohms: 10_000 });
        b.join('T5', '+').join('T7', 'T14').join('T10', '-').join('T13', '-');
        b.join('T15', 'T23').join('T20', '+');
      }
      return b.done();
    },
    goal: `As long as the fridge is shut, it is pitch-dark in there and **BUZZER** has to be quiet. Open the door, the light in the fridge falls on **EYE**, and it beeps.`,
    hints: [
      `EYE is a resistor that depends on the light: 1 MΩ in the dark, 2 kΩ in the light of a fridge. Select it and slide its light up and down.`,
      `That is too much in the way of a buzzer. But the base of a transistor needs only a little current, and then the transistor does the rest.`,
      `Does it still murmur in the dark? A few µA find their way through EYE, and the transistor makes 150 times as much of them. Give them an easier way out: 10 kΩ from the base to −.`,
      `EYE from + to the base of an NPN transistor. 10 kΩ from the base to −, and the emitter to −. BUZZER from + to the collector.`,
    ],
    check: (t) => {
      const amps = (lux: number): number => t.set('eye', { lux }).settle().amps('buzzer.+');
      const shut = amps(0);
      t.expect(
        shut <= DARK,
        'With the door shut, it is quiet.',
        `With the door shut, BUZZER still gets ${A(shut)}.`,
      );
      const open = amps(100);
      t.expect(
        open >= 5e-3,
        'With the door open, BUZZER beeps.',
        open <= DARK
          ? "With the door open, BUZZER doesn't make a sound."
          : `With the door open, BUZZER gets ${A(open)}. That is too little to be heard in the living room.`,
      );
    },
    done: `Something in the world changes a resistor, the resistor changes a voltage, and a transistor does something about it. Swap EYE and the 10 kΩ, and it beeps in the dark.`,
    guide: ['ldr', 'npn', 'switching', 'buzzer'],
  },
  {
    id: 'leaving',
    title: 'Time to get out',
    blurb: 'A light that waits until you have found the door.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Time to get out', { battery: '9v' });
      b.put('button', 'e3', {}, { id: 'button', label: 'BUTTON' });
      b.across('led', 'e22', 'e23', { color: 'yellow' }, { id: 'light', label: 'LIGHT' });
      if (solved) {
        b.put('electrolytic', 'e9', { farads: 1e-4, volts: 16 });
        b.across('resistor', 'h5', 'h10', { ohms: 22_000 });
        b.put('npn', 'c16');
        b.across('resistor', '+22', 'a22', { ohms: 470 });
        b.join('+', 'T3').join('T5', 'T9').join('T10', '-').join('T9', 'B5').join('B10', 'T17');
        b.join('T16', '-').join('T18', 'T23');
      }
      return b.done();
    },
    goal: `Press **BUTTON** for a moment, and **LIGHT** shines. When you let go, it has to go on for at least 3 more seconds, with 3 mA or more. Half a minute later it has to be dark.`,
    hints: [
      `Something has to keep the light going when the button is open again. A big capacitor can: the button fills it in no time.`,
      `But an LED empties it in no time as well: 10 mA take 5 V out of 100 µF within 50 ms. The base of a transistor needs a hundred times less.`,
      `So let the capacitor feed only the base, through a big resistor. The bigger the two are, the longer it lasts.`,
      `BUTTON from + to the + leg of 100 µF, and its − leg to −. From the + leg through 22 kΩ to the base of an NPN transistor, emitter to −. LIGHT and a 470 Ω resistor go from + to the collector.`,
    ],
    check: (t) => {
      const amps = t.press('button').settle(0.5).amps('light.a');
      t.press('button', false);
      if (
        !t.expect(
          amps >= 3e-3,
          `Press BUTTON, and LIGHT gets ${A(amps)}.`,
          amps <= DARK
            ? "Press BUTTON, and LIGHT doesn't shine."
            : `Press BUTTON, and LIGHT gets only ${A(amps)}.`,
        )
      )
        return;
      const later = t.settle(3).amps('light.a');
      t.expect(
        later >= 3e-3,
        `Three seconds after that, it still gets ${A(later)}.`,
        `Three seconds after that, it gets ${later <= DARK ? 'nothing any more' : `only ${A(later)}`}.`,
      );
      const end = t.settle(27).amps('light.a');
      t.expect(
        end <= DARK,
        'Half a minute later, it is dark.',
        `Half a minute later, it still gets ${A(end)}.`,
      );
    },
    done: `A big resistor and a big capacitor: that is a clock that runs down. Multiply them and you know roughly how long it takes: 22 kΩ × 100 µF make 2.2 seconds, and after five times that the capacitor is as good as empty.`,
    guide: ['rc', 'electrolytic', 'npn', 'button'],
  },
  {
    id: 'clockwork',
    title: 'Once a second',
    blurb: 'A light that keeps time.',
    level: 2,
    bench: (solved) => {
      const b = new Bench('Once a second', { battery: '9v', rails: true });
      b.across('led', 'h21', 'h22', { color: 'green' }, { id: 'light', label: 'LIGHT' });
      if (solved) {
        astable(b, 10_000, ['electrolytic', { farads: 1e-5, volts: 16 }]);
        b.across('resistor', 'c12', 'c16', { ohms: 68_000 });
        b.across('resistor', 'i12', 'i17', { ohms: 470 });
        b.join('T16', 'T11').join('B17', 'B21').join('B22', '_-');
      }
      return b.done();
    },
    goal: `**LIGHT** has to go on and off by itself, once a second, give or take a tenth.`,
    hints: [
      `Something has to fill up and run empty, again and again. The 555 timer was made for that. [This circuit](scenario:blinks) blinks a bit too fast, but you can see how it is done.`,
      `One capacitor and two resistors set the pace. On and off together take 0.7 × C × (R1 + 2 × R2).`,
      `With 10 µF for C and 10 kΩ for R1, 68 kΩ for R2 are just right.`,
    ],
    check: (t) => {
      // (The first one is always longer: the capacitor starts empty.)
      const step = 0.01;
      const lit = t.run(2.5).record(6, step, (q) => q.amps('light.a'));
      if (!lit.some((a) => a >= LIT)) return void t.expect(false, '', 'LIGHT stays dark.');
      if (!lit.some((a) => a <= DARK))
        return void t.expect(false, '', 'LIGHT shines, but it never goes off.');
      const starts: number[] = [];
      let on = lit[0]! >= LIT;
      lit.forEach((a, k) => {
        if (!on && a >= LIT) starts.push(k * step);
        if (a >= LIT || a <= DARK) on = a >= LIT;
      });
      if (starts.length < 2)
        return void t.expect(
          false,
          '',
          'LIGHT changes, but far too slowly: it takes more than three seconds.',
        );
      const every = (starts.at(-1)! - starts[0]!) / (starts.length - 1);
      const pace = `LIGHT comes on every ${every < 0.1 ? `${Math.round(every * 1000)} ms` : `${every.toFixed(2)} s`}.`;
      t.expect(every > 0.9 && every < 1.1, pace, `${pace} Between 0.9 and 1.1 s would be right.`);
    },
    done: `Every clock, watch and computer has something inside that goes back and forth at a steady pace. Most of them use a sliver of quartz, which is a good deal steadier than a capacitor.`,
    guide: ['timer', 'rc', 'oscillator'],
  },
  {
    id: 'concert-pitch',
    title: 'Concert pitch',
    blurb: 'An A for the orchestra, please.',
    level: 3,
    bench: (solved) => {
      const b = new Bench('Concert pitch', { battery: '9v', rails: true });
      if (solved) {
        astable(b, 1000, ['capacitor', { farads: 1e-7 }]);
        b.across('resistor', 'c12', 'c16', { ohms: 16_000 });
        b.join('T16', 'T11');
        speaker(b, 'SPEAKER');
      } else b.beside('speaker', 21, 21, {}, { rot: 2, id: 'speaker', label: 'SPEAKER' });
      return b.done();
    },
    goal: `Make **SPEAKER** hum the note that orchestras tune to: an A of 440 Hz, give or take 10. And it must not get too hot.`,
    hints: [
      `A 555 again, only much faster than for a light. [The tiny organ](scenario:organ) shows how a speaker is connected to one.`,
      `Never leave a speaker on a steady voltage: its coil gets hot. An electrolytic capacitor of 100 µF in the line lets only the changes through.`,
      `0.7 × C × (R1 + 2 × R2) has to be one 440th of a second, which is 2.3 ms. With 100 nF and 1 kΩ, that leaves 16 kΩ for R2.`,
      `Or put a potentiometer there and tune it by ear. The scope tells you the frequency.`,
    ],
    check: (t) => {
      const { hz = 0, loud = 0 } = t.run(1).read('speaker');
      if (!hz || loud < 0.02) return void t.expect(false, '', "There isn't a sound from SPEAKER.");
      const note = `SPEAKER hums at ${hz < 1000 ? Math.round(hz) : Math.round(hz / 10) * 10} Hz.`;
      const [low, high] = [430, 450];
      const text = `${note} That is ${hz < low ? 'too low' : 'too high'}.`;
      if (!t.expect(hz >= low && hz <= high, note, text)) return;
      // (Long enough for a coil to get hot.)
      t.run(3);
    },
    done: `Twice as fast is the same note one octave higher, and each key on a piano is 6 % faster than the one before. So the rest of the piano is only a matter of resistors.`,
    guide: ['speaker', 'timer', 'waves', 'capacitor'],
  },
  {
    id: 'warm',
    title: 'Getting warm',
    blurb: 'A light that comes on when it is too warm.',
    level: 3,
    bench: (solved) => {
      const b = new Bench('Getting warm', { battery: '9v', rails: true });
      b.put('ntc', 'e16', { celsius: 25 }, { id: 'sensor', label: 'SENSOR' });
      b.across('led', 'h22', 'h23', { color: 'red' }, { id: 'light', label: 'LIGHT' });
      if (solved) {
        b.across('resistor', 'b18', 'b22', { ohms: 10_000 });
        b.put('pot', 'h3', { ohms: 10_000, turn: 0.61 });
        b.put('opamp', 'f10');
        b.across('resistor', 'i17', 'i22', { ohms: 1000 });
        b.join('T16', '+').join('T22', '-').join('T18', 'B12');
        b.join('B3', '_-').join('B5', '_+').join('B4', 'B11');
        b.join('T10', '+').join('B13', '_-').join('B10', 'B17').join('B23', '_-');
      }
      return b.done();
    },
    goal: `**LIGHT** has to be dark as long as **SENSOR** is at 30 °C or less, and shine with at least 3 mA when it is 40 °C or more.`,
    hints: [
      `SENSOR is a resistor that gets smaller as it gets warmer: 8 kΩ at 30 °C, and 5.3 kΩ at 40 °C.`,
      `Together with an ordinary resistor it makes a voltage that rises with the temperature. With 10 kΩ from there to −, it goes from 5 V to 5.9 V.`,
      `Something has to compare that with a fixed voltage. An op-amp does just that when nothing goes back from its output to its inputs.`,
      `The middle of SENSOR and 10 kΩ to in1+. The middle leg of a potentiometer between + and − to in1−. From out1 through 1 kΩ to LIGHT. Then set SENSOR to 35 °C, and turn the knob until LIGHT is just about to change.`,
    ],
    check: (t) => {
      const amps = (celsius: number): number => t.set('sensor', { celsius }).settle(0.5).amps('light.a');
      for (const celsius of [15, 30]) {
        const a = amps(celsius);
        t.expect(
          a <= DARK,
          `At ${celsius} °C it is dark.`,
          `At ${celsius} °C, LIGHT gets ${A(a)}. It should be dark.`,
        );
      }
      for (const celsius of [40, 60]) {
        const a = amps(celsius);
        t.expect(
          a >= 3e-3,
          `At ${celsius} °C it shines.`,
          `At ${celsius} °C, LIGHT gets ${a <= DARK ? 'nothing' : `only ${A(a)}`}. It should shine.`,
        );
      }
    },
    done: `An op-amp without feedback only knows two answers: this input is higher, or that one is. Put a relay in place of the light and a heater behind it, swap the inputs, and you have a thermostat.`,
    guide: ['ntc', 'opamp', 'divider'],
  },
];
