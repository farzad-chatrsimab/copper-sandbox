/** Where the volts come from, and how to keep them steady. */
import { Bench } from '../../circuits/bench';
import type { Circuit } from '../../engine';
import { SLOT } from '../../styles/palette';
import { scopeLeads } from './leads';
import type { Scenario } from './types';

function fromTheWall(): Circuit {
  const b = new Bench('From waves to a steady voltage');
  b.beside('generator', -2, 9, { wave: 'sine', hz: 50, vpp: 20 }, { id: 'waves' });
  b.beside('ground', -3, 3, {}, { id: 'zero' });
  b.put('bridge', 'e5', {}, { id: 'bridge' });
  b.across('switch', '+12', 'a12', { on: false }, { id: 'switch' });
  b.put('electrolytic', 'e12', { farads: 1e-4, volts: 16 }, { id: 'capacitor' });
  b.across('resistor', '+20', 'a20', { ohms: 1000 });
  b.across('led', 'e20', 'e21', { color: 'green' }, { id: 'light' });
  b.join('waves.+', 'B5').join('waves.-', 'B7').join('T5', '+').join('T7', '-');
  b.join('T13', '-').join('T21', '-').join('zero.g', '-', SLOT.INK);
  scopeLeads(b, 20, { time: 5e-3, volts1: 2, zero1: -2, level: 4 }, '+');
  return b.done();
}

function fiveVolts(): Circuit {
  const b = new Bench('Always five volts', { supply: { volts: 9, limit: 1 } });
  b.put('regulator', 'a10', { model: '7805' }, { id: 'regulator' });
  b.across('capacitor', 'e8', 'e10', { farads: 3.3e-7 });
  b.across('capacitor', 'e12', 'e14', { farads: 1e-7 });
  // The rails at the bottom are the 5 V ones. Their minus is the same minus.
  b.join('T8', '-').join('T10', '+').join('T11', 'B11').join('B11', '_-').join('T14', '-');
  b.join('T12', '_+').join('-', '_-');
  b.across('resistor', '_+17', 'i17', { ohms: 330 });
  b.across('led', 'g17', 'g18', { color: 'yellow' }, { id: 'light' });
  b.join('B18', '_-');
  b.put('flag', '+22', {}, { id: 'in' });
  b.put('flag', '_+23', {}, { id: 'out' });
  return b.done();
}

function zenerHolds(): Circuit {
  const b = new Bench('A line in the sand', { battery: '9v', rails: true });
  b.across('resistor', '+5', 'a5', { ohms: 220, watts: 0.5 });
  b.across('zener', 'c9', 'c5', { volts: 5.1 }, { id: 'zener' });
  b.put('flag', 'd14', {}, { id: 'voltage' });
  b.across('switch', 'h8', 'h11', { on: false }, { id: 'small' });
  b.across('resistor', 'h11', 'h15', { ohms: 1000 });
  b.across('switch', 'h22', 'h25', { on: false }, { id: 'big' });
  b.across('resistor', 'i25', 'i29', { ohms: 100 });
  b.join('T9', '-').join('T5', 'T14').join('T5', 'B8').join('B8', 'B22');
  b.join('B15', '_-').join('B29', '_-');
  return b.done();
}

function sunMotor(): Circuit {
  const b = new Bench('Running on daylight');
  b.beside('solar', -2, 0, { lux: 80_000 }, { id: 'panel' });
  b.put('motor', 'f12', {}, { id: 'motor' });
  b.put('flag', '+22', {}, { id: 'voltage' });
  b.join('panel.+', '+').join('panel.-', '-').join('B12', '+').join('B14', '-');
  return b.done();
}

export const POWER: Scenario[] = [
  {
    id: 'waves-to-steady',
    title: 'From waves to a steady voltage',
    blurb: 'What an old-fashioned power adapter does, one step at a time.',
    circuit: fromTheWall,
    try: [
      'Switch on. What comes in goes up and down fifty times a second. The scope shows what comes out of the bridge: only humps, and all of them upwards.',
      'Flip the switch, which adds the capacitor. It fills at each hump and keeps things going in between.',
      'Make the capacitor 10 µF: too small. And 1000 µF? Smooth, but it takes longer to fill.',
    ],
    why: `The four diodes of the [bridge](bridge) send the current the same way round, whichever way it comes in. That costs the volts of two diodes. The [capacitor](electrolytic) fills the gaps, and what is left of the waves is called ripple.`,
    guide: ['bridge', 'waves', 'electrolytic', 'generator'],
    moment: (lab) => lab.run(0.1).run(0.03),
  },
  {
    id: 'five-volts',
    title: 'Always five volts',
    blurb: 'A regulator takes what it gets, and gives out 5 V.',
    circuit: fiveVolts,
    try: [
      'Switch on. The flags say 9 V on the upper rail and 5 V on the lower one.',
      'Scroll over the supply to turn it up, as far as you like. Five volts it stays.',
      "Now turn it down. Below about 6.2 V the regulator can't keep up: it needs a little more than it gives.",
    ],
    why: `The [7805](regulator) watches its own output, and all the time opens or closes the way a little. The volts it doesn't pass on become heat, so with a lot of current and many spare volts it gets hot.`,
    guide: ['regulator', 'supply', 'feedback', 'power'],
  },
  {
    id: 'zener',
    title: 'A line in the sand',
    blurb: 'A Zener diode that lets nothing rise above 5.1 V.',
    circuit: zenerHolds,
    try: [
      'Switch on. The flag says about 5.2 V, although the battery has nine.',
      'Flip the left switch. The 1 kΩ resistor takes 5 mA, the Zener makes do with 5 mA less, and the flag hardly moves.',
      'Flip the right one as well. The 100 Ω want more than there is. The Zener lets go, and the voltage drops to 2.6 V.',
    ],
    why: `Backwards, a [Zener diode](zener) conducts nothing up to its own voltage, and above it as much as you like. The 220 Ω resistor brings the current, and whatever nobody needs goes through the Zener.`,
    guide: ['zener', 'resistor', 'parallel'],
  },
  {
    id: 'sun-motor',
    title: 'Running on daylight',
    blurb: 'No battery at all: a solar panel and a motor.',
    circuit: sunMotor,
    try: [
      'Switch on. In the sun the motor does nearly 9000 turns a minute.',
      'Scroll over the panel to bring in the clouds. With half the light it runs at half the speed.',
      'Take the motor away and look at the flag. With nothing to drive, the panel gives almost 7 V.',
    ],
    why: `A [solar panel](solar) turns light into current: twice the light, twice the current. The motor takes all it can get, and its voltage is whatever comes of it.`,
    guide: ['solar', 'motor', 'power'],
  },
];
