/** Chips, drawn as what they do: the few things inside that matter, and the numbers at that moment. */
import { formatSI, meterDisplay } from '../../engine';
import {
  DIALS,
  DROPOUT,
  METER,
  OPAMP,
  REGULATORS,
  SHUTDOWN,
  TMP36,
  type RegulatorModel,
} from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { num } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { degrees, ohmsText } from './metals';
import { clamp, H, OFF, still, W, way, type CloseUp, type Inside, type Pen, type Pt } from './stage';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, BRICK, SKY, LIME, MAT } = SLOT;

const COOKED = 'It got so hot that it melted. Nothing in here answers any more.';
const ASLEEP = 'There is too little voltage between its supply legs to wake it up.';

/** A triangle that points to the right: how amplifiers and comparators are drawn everywhere. */
function amplifier(p: Pen, x: number, y: number, w: number, h: number, slot: number, edge: number): void {
  for (let k = 0; k < w; k++) {
    const half = Math.round(((w - k) / w) * (h / 2));
    p.rect(x + k, y - half, 1, 2 * half + 1, k === 0 ? edge : slot);
    p.rect(x + k, y - half, 1, 1, edge);
    p.rect(x + k, y + half, 1, 1, edge);
  }
}

// ------------------------------------------------------------------ 555

/** Its voltages, counted from its GND leg, and where its marks are. */
function timerOf(s: Inside) {
  const low = s.v('gnd');
  const supply = s.v('vcc') - low;
  const mark = s.v('ctrl') - low;
  return {
    supply,
    awake: s.on && !s.damage && supply > 1.5,
    mark,
    thr: s.v('thr') - low,
    trig: s.v('trig') - low,
    reset: s.v('reset') - low < 0.7,
    high: s.r.high === 1,
  };
}

const timer: CloseUp = {
  title: 'Two lookouts, a memory and a switch',
  about:
    'Three equal resistors cut the supply into thirds. One lookout calls when the voltage at THR climbs past two thirds, the other when the one at TRIG falls below one third. The memory keeps the last call, and sets the output.',
  now(s) {
    if (s.damage) return COOKED;
    if (!s.on) return OFF;
    const t = timerOf(s);
    if (!t.awake) return ASLEEP;
    if (t.reset) return 'Something holds RESET down, so the output stays off, whatever the lookouts see.';
    if (s.busy)
      return `It switches many times a second, too quickly to follow. The voltage at its lookouts goes up and down between ${voltsText(t.mark / 2)} and ${voltsText(t.mark)}.`;
    if (t.high) return `The output is on, until the voltage at THR climbs past ${voltsText(t.mark)}.`;
    const drains = s.wired('dis') ? ' Meanwhile the transistor at DIS lets charge run off to GND.' : '';
    return `The output is off, until the voltage at TRIG falls below ${voltsText(t.mark / 2)}.${drains}`;
  },
  sum(s) {
    const t = timerOf(s);
    if (!t.awake) return '';
    const thirds = Math.abs(t.mark - (t.supply * 2) / 3) < 0.02 * t.supply;
    return thirds
      ? `The marks: ⅔ × ${voltsText(t.supply)} = ${voltsText(t.mark)}, and ⅓ × ${voltsText(t.supply)} = ${voltsText(t.mark / 2)}`
      : `CTRL has been moved to ${voltsText(t.mark)}: that is the upper mark now, and half of it, ${voltsText(t.mark / 2)}, the lower one`;
  },
  signs: ['electron', 'current'],
  draw(p, s) {
    const t = timerOf(s);
    const [top, foot] = [13, 73];
    const share = (volts: number): number => clamp(volts / Math.max(t.supply, 0.1));
    const at = (part: number): number => Math.round(foot - (foot - top) * part);
    const upper = t.awake ? share(t.mark) : 2 / 3;
    const [high, over, under] = [
      t.awake && t.high,
      t.awake && t.thr > t.mark,
      t.awake && t.trig < t.mark / 2,
    ];
    // The two supply rails, and everything between them.
    p.wire(way(0, 10, 112, 10), s.hue('vcc'), 3);
    p.wire(way(W, 76, 0, 76), s.hue('gnd'), 3);
    p.rect(54, 12, 1, 63, STEEL);
    for (let k = 0; k < 3; k++) {
      p.block(52, 15 + 20 * k, 5, 13, INK, FOG);
      for (let j = 0; j < 3; j++) p.rect(52, 17 + 20 * k + 4 * j, 5, 1, STEEL);
    }
    p.say('5k', 59, 19, STEEL);
    // What the lookouts look at: how high the voltage stands at their legs.
    p.rect(24, 39, 10, 1, s.on ? s.hue('thr') : STEEL);
    p.rect(24, 65, 20, 1, s.on ? s.hue('trig') : STEEL);
    for (const [leg, x, volts] of [
      ['thr', 34, t.thr],
      ['trig', 44, t.trig],
    ] as const) {
      p.block(x, top, 5, foot - top, VOID);
      if (s.on) p.rect(x, at(share(volts)), 5, foot - at(share(volts)), s.hue(leg));
    }
    for (const [x, part, tap, lit] of [
      [31, upper, 31, over],
      [41, upper / 2, 51, under],
    ] as const) {
      const y = at(part);
      p.rect(x, y, 11, 1, lit ? AMBER : BONE);
      p.line(x + 11, y, 54, tap, lit ? AMBER : FOG);
    }
    // The lookouts, the memory, and the lines between them.
    for (const [y, to, lit] of [
      [31, 39, over],
      [51, 45, under],
    ] as const) {
      const slot = lit ? AMBER : STEEL;
      p.line(76, y, 80, y, slot);
      p.line(80, y, 80, to, slot);
      p.line(80, to, 84, to, slot);
      amplifier(p, 66, y, 11, 12, lit ? AMBER : SLATE, lit ? BONE : STEEL);
      p.rect(57, y, 9, 1, lit ? AMBER : FOG);
    }
    p.block(86, 33, 17, 19, SLATE);
    p.say('memory', 94, 25, STEEL, 'center');
    if (s.on && !s.damage) p.say(high ? 'on' : 'off', 95, 40, high ? AMBER : FOG, 'center');
    p.line(104, 42, 108, 42, high ? AMBER : STEEL);
    // The output goes to one rail or the other, and the transistor beside it only to GND.
    const flip = p.m.ease('out', high ? 1 : 0, 0.04);
    p.wire(way(112, 42, W, 42), s.hue('out'));
    p.wire(way(W, 62, 146, 62), s.hue('dis'));
    p.rect(111, 12, 3, 5, s.hue('vcc'));
    p.rect(111, 70, 3, 5, s.hue('gnd'));
    p.rect(145, 70, 3, 5, s.hue('gnd'));
    p.beam(112, 42, 112, 42 + 28 * (1 - 2 * flip), 3, s.hue('out'));
    const open = t.awake && !high ? 0 : 1;
    p.beam(146, 62, 146 - 6 * open, 71 - 2 * open, 3, s.hue('dis'));
    p.ring(112, 42, 3, 3, FOG);
    p.ring(146, 62, 3, 3, FOG);
    const out = -s.i('out');
    if (high) p.stream('high', way(100, 10, 112, 10, 112, 42, W, 42), out);
    else p.stream('low', way(W, 42, 112, 42, 112, 76), -out);
    p.stream('dis', open ? way(W, 62, 148, 62) : way(W, 62, 146, 62, 146, 76), s.i('dis'));
    p.stream('gnd', way(108, 76, 0, 76), -s.i('gnd'));
    p.stream('vcc', way(0, 10, 98, 10), s.i('vcc'));
    p.volts('vcc', 2, 1, 'left', 'vcc');
    p.volts('gnd', 2, 81, 'left', 'gnd');
    p.say('thr', 2, 30, FOG);
    p.volts('thr', 2, 37);
    p.say('trig', 2, 56, FOG);
    p.volts('trig', 2, 63);
    p.volts('out', W - 2, 32, 'right', 'out');
    p.volts('dis', W - 2, 52, 'right', 'dis');
    if (t.awake && t.reset) p.say('reset!', 95, 56, BRICK, 'center');
    if (s.on && Math.abs(out) > 2e-6) p.amps(out, W - 2, 23, { align: 'right' });
    if (s.damage) burn(p, 95, 42);
  },
};

/** A hole burnt into a chip. */
function burn(p: Pen, x: number, y: number): void {
  p.ring(x, y, 13, 13, SLATE);
  p.ring(x, y, 10, 10, VOID);
  p.haze(x, y - 8, 16, 0.4);
}

// ------------------------------------------------------------------ op-amp

/** The half of it that is in use (both the same, so either does), and its voltages. */
function ampOf(s: Inside) {
  const n = ['1', '2'].find((k) => s.wired(`out${k}`)) ?? '1';
  const [plus, minus, out] = [`in${n}+`, `in${n}-`, `out${n}`];
  const low = s.v('v-');
  const supply = s.v('v+') - low;
  return {
    plus,
    minus,
    out,
    supply,
    awake: s.on && !s.damage && supply > 1.5,
    diff: s.v(plus) - s.v(minus),
    /** Its output, counted from the − supply. */
    height: s.v(out) - low,
    /** As high or as low as it gets (some of it goes missing when it has a lot to push). */
    top: s.v(out) - low > supply - OPAMP.headroom - 0.1 - 40 * Math.abs(s.i(out)),
    bottom: s.v(out) - low < 0.1 + 40 * Math.abs(s.i(out)),
  };
}

/** What a difference between the inputs would come to, in round figures. */
const wish = (diff: number): string =>
  Number((Math.abs(diff) * OPAMP.gain).toPrecision(3)).toLocaleString('en-GB');

const opamp: CloseUp = {
  title: 'A difference, magnified a hundred thousand times',
  about:
    'It looks at how far its + input is above its − input, and at nothing else. Hardly any current goes into them. Connect the output back to the − input, and it finds the one voltage at which both inputs are equal. There are two of these in one case.',
  now(s) {
    if (s.damage) return COOKED;
    if (!s.on) return OFF;
    const a = ampOf(s);
    if (!a.awake) return ASLEEP;
    if (s.busy) return 'Its voltages go up and down many times a second, too quickly to follow.';
    if (a.top && a.diff > 0)
      return `The + input is ${voltsText(a.diff)} above the − input, so the output goes up as far as it can: ${OPAMP.headroom} V below its supply, or a little lower when it has a lot to push.`;
    if (a.bottom && a.diff < 0)
      return `The + input is ${voltsText(-a.diff)} below the − input, so the output goes down as far as it can.`;
    if (Math.abs(a.diff) < 0.002)
      return `Both inputs are at ${s.text(a.plus)}, as good as equal. If one of them moved, the output would move until they were equal again.`;
    return 'Something holds its output, or it is still on its way.';
  },
  sum(s) {
    const a = ampOf(s);
    if (!a.awake || s.busy) return '';
    if (Math.abs(a.diff) >= 0.002)
      return `${voltsText(Math.abs(a.diff))} × 100,000 would be ${wish(a.diff)} V. It has ${voltsText(a.supply)}`;
    return `For ${voltsText(a.height)} at the output it only needs ${voltsText(a.height)} ÷ 100,000 = ${voltsText(a.height / OPAMP.gain)} between its inputs`;
  },
  signs: ['electron', 'current'],
  draw(p, s) {
    const a = ampOf(s);
    const [top, foot] = [14, 74];
    const level = p.m.ease('level', a.awake ? clamp(a.height / a.supply) : 0, 0.04);
    const y = Math.round(foot - (foot - top) * level);
    p.wire(way(0, 28, 34, 28), s.hue(a.plus));
    p.wire(way(0, 60, 34, 60), s.hue(a.minus));
    amplifier(p, 34, 44, 68, 64, INK, STEEL);
    p.say('+', 39, 26, BONE);
    p.say('−', 39, 58, BONE);
    if (s.on && a.awake) {
      p.say(s.busy ? '…' : voltsText(a.diff), 60, 36, Math.abs(a.diff) < 0.002 ? LIME : AMBER, 'center');
      p.say('× 100,000', 61, 45, FOG, 'center');
    }
    // The output stands somewhere between the two supplies.
    p.wire(way(121, 0, 121, 12), s.hue('v+'));
    p.wire(way(121, 77, 121, H), s.hue('v-'));
    p.wire(way(124, y, W, y), s.hue(a.out));
    p.block(117, top, 9, foot - top, VOID);
    const roof = a.awake ? Math.round((foot - top) * clamp(OPAMP.headroom / a.supply)) : 0;
    for (let k = 0; k < roof; k += 2) p.rect(117, top + k, 9, 1, STEEL);
    p.rect(120, top, 3, foot - top, SLATE);
    const amps = -s.i(a.out);
    if (s.on && !s.damage) {
      if (amps >= 0) p.stream('up', way(121, 0, 121, y, W, y), amps);
      else p.stream('down', way(W, y, 121, y, 121, H), -amps);
      p.rect(114, y - 2, 15, 5, VOID);
      p.rect(115, y - 1, 13, 3, BONE);
    }
    p.line(102, 44, 108, 44, STEEL);
    p.line(108, 44, 108, y, STEEL);
    p.line(108, y, 114, y, STEEL);
    p.stream('plus', way(0, 28, 34, 28), s.i(a.plus));
    p.stream('minus', way(0, 60, 34, 60), s.i(a.minus));
    p.volts(a.plus, 2, 18);
    p.volts(a.minus, 2, 50);
    p.volts('v+', 115, 2, 'right', 'v+');
    p.volts('v-', 115, 81, 'right', 'v−');
    // (Below its wire, or above it when there is no room.)
    p.volts(a.out, W - 2, y < 46 ? y + 6 : y - 11, 'right');
    if (Math.abs(amps) > 2e-6) p.amps(amps, W - 2, y < 46 ? y + 14 : y - 19, { align: 'right' });
    if (s.damage) burn(p, 58, 44);
  },
};

// ------------------------------------------------------------------ voltage regulator

const regOf = (s: Inside): RegulatorModel => REGULATORS[String(s.part.props.model)] ?? REGULATORS['7805']!;

/** What comes in and goes out, counted from its GND leg, and what the middle leg takes. */
function regulatorOf(s: Inside) {
  const m = regOf(s);
  const low = s.v('gnd');
  const [vin, vout, amps] = [s.v('in') - low, s.v('out') - low, -s.i('out')];
  return {
    m,
    vin,
    vout,
    amps,
    own: Math.max(0, -s.i('gnd')),
    tripped: s.r.tripped === 1,
    /** Too little comes in. */
    short: vin - DROPOUT.volts - DROPOUT.ohms * amps < m.volts - 0.02,
    awake: s.on && !s.damage && vin > 1.5,
  };
}

const regulator: CloseUp = {
  title: 'A valve that watches its own output',
  about:
    'All the current goes through one big transistor. A small circuit compares the output with a voltage of its own that hardly ever changes, and opens or closes the transistor just as far as it takes. Whatever is too much stays inside as heat.',
  now(s) {
    if (s.damage) return COOKED;
    if (!s.on) return OFF;
    const r = regulatorOf(s);
    if (r.vin < -0.4) return 'It is connected the wrong way round, and current runs through it backwards.';
    if (r.tripped)
      return `It got ${SHUTDOWN.off} °C hot and switched itself off. Below ${SHUTDOWN.on} °C it tries again.`;
    if (!r.awake) return 'There is too little coming in to wake it up.';
    if (r.amps > 0.98 * r.m.ilim)
      return `Your circuit asks for more than it gives. It holds the current at ${ampsText(r.amps)}, and lets the voltage drop instead.`;
    if (r.short)
      return `The valve is wide open, but there is too little coming in. For a steady ${r.m.volts} V it needs about 2 V more than that.`;
    if (s.busy) return 'What comes in goes up and down, and the valve goes along to keep the output steady.';
    return `${voltsText(r.vin)} come in, and the valve lets through just enough for ${voltsText(r.vout)}, whatever your circuit takes. It is at ${degrees(s.celsius)}.`;
  },
  sum(s) {
    const r = regulatorOf(s);
    if (!r.awake || s.busy || r.tripped || r.amps < 1e-4) return '';
    return `(${voltsText(r.vin)} − ${voltsText(r.vout)}) × ${ampsText(r.amps)} = ${formatSI((r.vin - r.vout) * r.amps, 'W')} of heat, and ${formatSI(r.vin * r.own, 'W')} for running itself`;
  },
  signs: ['electron', 'atom'],
  draw(p, s) {
    const r = regulatorOf(s);
    const y = 34;
    // As far open as it takes: all the way when there is too little to work with.
    const wide =
      !r.awake || r.tripped ? 0 : r.short ? 1 : clamp(0.12 + 0.75 * (r.vout / Math.max(r.vin, 0.1)));
    const open = Math.round(3 + 10 * p.m.ease('open', wide, 0.06));
    p.wire(way(0, y, 44, y), s.hue('in'));
    p.wire(way(108, y, W, y), s.hue('out'));
    p.wire(way(76, 78, 76, H), s.hue('gnd'));
    // The big transistor, on a piece of metal that carries its heat away.
    p.metal(38, y + 16, 76, 6);
    p.rect(44, y - 16, 64, 32, INK);
    p.shine(76, y, 40, BRICK, 0.55 * clamp((s.celsius - 50) / 100));
    p.atoms(46, y - 14, 61, 29, 7, STEEL, s.celsius);
    for (const [x, leg] of [
      [38, 'in'],
      [107, 'out'],
    ] as const) {
      p.metal(x, y - 18, 7, 34);
      p.rect(x, y - 2, 7, 5, s.on ? s.hue(leg) : INK, 0.5);
    }
    for (const side of [-1, 1]) {
      const edge = side < 0 ? y - 16 : y + open;
      p.rect(70, edge, 13, 16 - open, BONE);
      p.rect(71, edge, 11, 16 - open, SLATE);
    }
    p.stream('all', way(0, y, W, y), r.tripped || s.damage ? 0 : r.amps, { wobble: Math.min(6, open / 2) });
    if (r.tripped || s.damage) p.rect(71, y - 4, 11, 9, SLATE);
    // The one that watches: from the output, back to the valve.
    const right = Math.abs(r.vout - r.m.volts) < 0.02 * r.m.volts;
    const eye = !r.awake || r.tripped ? STEEL : right ? LIME : BRICK;
    p.line(126, y + 3, 126, 70, eye);
    p.line(126, 70, 98, 70, eye);
    p.line(76, 62, 76, 52, eye);
    p.block(54, 63, 44, 14, SLATE);
    p.say(`${r.m.volts} V?`, 76, 68, right && r.awake ? LIME : FOG, 'center');
    p.haze(76, y - 17, 56, Math.sqrt(clamp(s.watts / 2)) - 0.05);
    p.header('in', 'out');
    if (s.on) p.say(degrees(s.celsius), 2, H - 7, s.celsius > 100 ? BRICK : FOG);
    p.volts('gnd', 82, H - 6);
    if (s.damage) burn(p, 76, y);
  },
};

// ------------------------------------------------------------------ temperature sensor

const tmp36: CloseUp = {
  title: 'A chip that feels its own atoms shake',
  about:
    'The warmer a transistor is, the less voltage it needs to let electrons through. This chip compares two transistors of different sizes. The difference between them grows evenly with the temperature, and the rest of the chip turns that into 10 mV for every degree.',
  now(s) {
    if (s.damage) return COOKED;
    if (!s.on) return OFF;
    const supply = s.v('v+') - s.v('gnd');
    if (supply < -0.4) return 'It is connected the wrong way round, and gets hot. Swap its outer legs!';
    if (supply < 1.5) return ASLEEP;
    const [volts, wanted] = [s.r.signal ?? 0, TMP36.offset + TMP36.slope * num(s.part.props.celsius, 25)];
    if (Math.abs(volts - wanted) > 0.012)
      return `It wants to say ${voltsText(wanted)}, but something at its output pulls that to ${voltsText(volts)}. It can hardly give any current.`;
    return `At ${degrees(num(s.part.props.celsius, 25))} its middle leg is at ${voltsText(volts)}.`;
  },
  sum(s) {
    if (s.damage || !s.on || s.v('v+') - s.v('gnd') < 1.5) return '';
    const c = num(s.part.props.celsius, 25);
    return `0.5 V ${c < 0 ? '−' : '+'} ${Math.abs(c)} °C × 10 mV = ${voltsText(TMP36.offset + TMP36.slope * c)}`;
  },
  signs: ['atom', 'electron'],
  draw(p, s) {
    const c = num(s.part.props.celsius, 25);
    const awake = s.on && !s.damage && s.v('v+') - s.v('gnd') > 1.5;
    p.wire(way(0, 11, 118, 11), s.hue('v+'), 3);
    p.wire(way(0, 77, 118, 77), s.hue('gnd'), 3);
    p.wire(way(112, 44, W, 44), s.hue('out'));
    p.rect(26, 16, 92, 56, INK);
    p.shine(70, 44, 44, c < 10 ? SKY : BRICK, 0.4 * clamp(Math.abs(c - 25) / 80));
    // (The atoms shake with the temperature around it: that is all it goes by.)
    p.atoms(28, 18, 90, 54, 9, STEEL, c + 40);
    // The two transistors, one big and one small, with the same current in both.
    const each = awake ? 20e-6 : 0;
    for (const [x, w] of [
      [38, 9],
      [58, 21],
    ] as const) {
      p.block(x, 34, w, 20, SLATE, FOG);
      p.rect(x, 42, w, 4, BRICK, 0.6);
      const mid = x + (w - 1) / 2;
      p.line(mid, 13, mid, 33, STEEL);
      p.line(mid, 55, mid, 75, STEEL);
      p.stream(`t${x}`, way(mid, 13, mid, 75), each, { gap: 11, wobble: w > 9 ? 4 : 1 });
    }
    p.line(47, 60, 84, 60, awake ? AMBER : STEEL);
    p.line(84, 60, 84, 44, awake ? AMBER : STEEL);
    p.line(84, 44, 90, 44, awake ? AMBER : STEEL);
    amplifier(p, 90, 44, 22, 26, SLATE, awake ? AMBER : STEEL);
    p.stream('out', way(114, 44, W, 44), -s.i('out'));
    p.volts('v+', 2, 2, 'left', '+');
    p.volts('gnd', 2, 82, 'left', 'gnd');
    p.volts('out', W - 2, 34, 'right');
    p.say(degrees(c), W - 2, 2, c > 60 ? BRICK : c < 5 ? SKY : BONE, 'right');
    if (s.damage) burn(p, 70, 44);
  },
};

// ------------------------------------------------------------------ multimeter

/** What is between its leads: what kind of thing, how many ohms, and which jack leads to it. */
function insideMeter(s: Inside): { kind: 'off' | 'volts' | 'shunt' | 'test'; ohms: number; leg: 'v' | 'a' } {
  switch (String(s.part.props.dial)) {
    case 'vdc':
    case 'vac':
      return { kind: 'volts', ohms: METER.volts, leg: 'v' };
    case 'ma':
      return { kind: 'shunt', ohms: METER.milli, leg: 'v' };
    case 'a':
      return { kind: 'shunt', ohms: METER.amps, leg: 'a' };
    case 'ohm':
    case 'diode':
    case 'beep':
      return { kind: 'test', ohms: 0, leg: 'v' };
    default:
      return { kind: 'off', ohms: METER.volts, leg: 'v' };
  }
}

/** The 10 A jack is always a thick piece of wire to COM, and that can go badly wrong. */
const jackBusy = (s: Inside): boolean => insideMeter(s).leg !== 'a' && Math.abs(s.i('a')) > 1e-3;

const meter: CloseUp = {
  title: 'It can only measure one thing: a small voltage',
  about: (s) => {
    const { kind } = insideMeter(s);
    if (kind === 'volts')
      return 'To measure volts it puts a huge resistance between its leads, so that it hardly takes anything from your circuit. A fixed small part of the voltage goes on to a converter, which turns it into a number.';
    if (kind === 'shunt')
      return 'To measure amps it lets all the current run through a piece of metal with a very small, very exact resistance. The more current, the more voltage is left across it, and that is what it measures.';
    if (kind === 'test')
      return 'To measure what something resists, it sends a small current of its own through it, and looks at the voltage that takes. That only works while your circuit has no power.';
    return 'With the dial on “off” nothing is measured. Only the 10 A jack is still connected to COM, by a thick piece of wire.';
  },
  now(s) {
    const { kind, leg } = insideMeter(s);
    if (jackBusy(s))
      return `Careful: ${ampsText(s.i('a'))} run through the 10 A jack. It is a piece of wire to COM, whatever the dial says!`;
    if (kind === 'off') return 'It is switched off.';
    if (s.damage && s.part.props.dial === 'ma')
      return 'Too much current has blown the fuse behind the red jack, so nothing gets through any more.';
    if (!s.on) return OFF;
    const amps = Math.abs(s.i(leg));
    if (kind === 'volts')
      return s.wired('v') && s.wired('com')
        ? `Only ${formatSI(amps, 'A')} go through it. Your circuit doesn't notice.`
        : 'One of its leads is loose, so there is nothing to measure.';
    if (kind === 'shunt')
      return amps < 1e-7
        ? 'No current goes through it. To measure amps it has to be part of the loop.'
        : `${ampsText(amps)} go through it, and leave ${voltsText(Math.abs(s.v(leg) - s.v('com')))} across it.`;
    return amps < 1e-9
      ? 'Its own small current finds no way from one lead to the other.'
      : `It pushes ${formatSI(amps, 'A')} out of the red lead, and they come back through the black one.`;
  },
  sum(s) {
    const { kind, ohms, leg } = insideMeter(s);
    if (!s.on || s.busy || (s.damage && s.part.props.dial === 'ma')) return '';
    const [volts, amps] = [Math.abs(s.v(leg) - s.v('com')), Math.abs(s.i(leg))];
    if (kind === 'off' || amps < 1e-10) return '';
    const shown = kind === 'test' ? volts / amps : ohms;
    if (kind === 'volts')
      return `I = V ÷ R: ${voltsText(volts)} ÷ ${ohmsText(ohms)} = ${formatSI(volts / ohms, 'A')}`;
    if (kind === 'shunt')
      return `I = V ÷ R: ${voltsText(volts)} ÷ ${ohmsText(ohms)} = ${ampsText(volts / ohms)}`;
    return s.part.props.dial === 'diode'
      ? ''
      : `R = V ÷ I: ${voltsText(volts)} ÷ ${formatSI(amps, 'A')} = ${ohmsText(shown)}`;
  },
  signs: ['electron'],
  draw(p, s) {
    const { kind, ohms, leg } = insideMeter(s);
    const dial = String(s.part.props.dial);
    const name = DIALS.find((d) => d.key === dial)?.mark ?? '';
    const blown = !!s.damage && dial === 'ma';
    const [y, low, x] = [26, 66, 78];
    // The two jacks in use, and what is between them.
    p.wire(way(0, y, x, y, x, 34), s.hue(leg));
    p.wire(way(0, low, x, low, x, 58), s.hue('com'));
    const path: Pt[] = [];
    if (kind === 'shunt') {
      p.metal(x - 7, 34, 15, 24);
      p.rect(x - 2, 34, 5, 24, INK);
      path.push(...way(x, 34, x, 58));
      if (dial === 'ma') {
        // The fuse in front of it.
        p.rect(34, y - 5, 26, 11, FOG, 0.3);
        p.rect(34, y - 5, 4, 11, FOG);
        p.rect(56, y - 5, 4, 11, FOG);
        if (blown) p.rect(42, y - 4, 10, 9, VOID);
      }
    } else if (kind === 'volts') {
      p.block(x - 9, 34, 19, 24, SLATE);
      for (const [k, cx] of [
        [0, x],
        [1, x - 6],
        [2, x + 6],
        [3, x - 6],
        [4, x + 6],
        [5, x],
      ] as const)
        path.push([cx, 34 + (k * 24) / 5]);
      for (let k = 1; k < path.length; k++) p.line(...path[k - 1]!, ...path[k]!, STEEL, 3);
    } else if (kind === 'test') {
      // A little battery of its own.
      p.metal(x - 10, 38, 21, 6, BRICK);
      p.metal(x - 6, 49, 13, 5, SKY);
      path.push(...way(x, 34, x, 58));
    } else {
      p.line(x, 34, x - 9, 54, FOG, 2);
    }
    const all = [...way(0, y, x, y), ...path, ...way(x, low, 0, low)];
    const amps = s.i(leg);
    // (A volt meter takes so little that nothing would move. It still does, very slowly.)
    if (blown || !path.length) {
      p.stream('in', blown ? way(0, y, 36, y) : way(0, y, x, y), 0);
      p.stream('back', way(x, low, 0, low), 0);
    } else p.stream('all', all, kind === 'volts' ? Math.sign(amps) * Math.max(1e-6, Math.abs(amps)) : amps);
    // The display.
    const said = s.on ? meterDisplay(dial, s.r) : null;
    p.block(98, 30, 58, 26, MAT, FOG);
    p.rect(98, 30, 58, 26, VOID, 0.35);
    if (kind !== 'off') {
      p.line(x + 11, 46, 97, 46, STEEL);
      p.say(name, 101, 33, LIME);
      if (said) {
        p.text(said.text.replace('-', '−'), 154, 41, BONE, 'right', 2);
        p.say(said.unit, 154, 33, LIME, 'right');
      }
    }
    if (kind === 'volts' || kind === 'shunt') p.say(ohmsText(ohms), x + 14, 62, FOG);
    if (kind === 'test') p.say(`${METER.test} V`, x + 14, 62, FOG);
    if (leg === 'v') p.volts('v', 2, y - 11, 'left', 'VΩmA');
    else p.volts('a', 2, y - 11, 'left', '10A');
    p.volts('com', 2, low + 6, 'left', 'com');
    if (kind !== 'volts' && !still(amps)) p.amps(amps, 2, 2, { align: 'left' });
    if (jackBusy(s)) p.say(`10A jack: ${ampsText(s.i('a'))}!`, W - 2, H - 8, BRICK, 'right');
  },
};

export const CHIPS: Record<string, CloseUp> = { timer, opamp, regulator, tmp36, meter };
