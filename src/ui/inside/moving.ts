/** Parts in which something moves that you could touch: switches, and what electricity sets in motion. */
import { formatSI } from '../../engine';
import { MOTOR, RELAYS } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { voltsText } from '../bench/readings';
import { clamp, H, mix, OFF, still, W, way, type CloseUp, type Inside, type Pt } from './stage';
import { fieldOf } from './stores';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, COPPER, BRICK, SKY, BROWN, PATINA } = SLOT;

// ------------------------------------------------------------------ switches

const CLOSED = 'Metal touches metal, so for the electrons it is all one piece of wire.';

/** What an open contact does, with the voltages on both sides of it. */
function openTale(s: Inside, a: string, b: string): string {
  if (!s.on) return 'It is open.';
  const [va, vb] = [s.v(a), s.v(b)];
  const apart =
    Math.abs(va - vb) > 0.05
      ? ` So the two sides keep their own voltage: ${s.text(a)} and ${s.text(b)}.`
      : '';
  return `There is air between the contacts, and air holds on to its electrons: nothing gets across.${apart}`;
}

/** "Metal touches metal…" and how much goes through. */
const closedTale = (s: Inside, amps: number): string =>
  !s.on ? 'It is closed.' : still(amps) ? CLOSED : `${CLOSED} ${ampsText(amps)} go through.`;

const toggle: CloseUp = {
  title: 'A bridge of metal that you can lift',
  about:
    'The lever moves a strip of metal. Down, it joins the two contacts. Up, there is a gap of air between them, and a gap of a millimetre is enough to stop hundreds of volts.',
  now: (s) => (s.part.props.on === true ? closedTale(s, s.i('a')) : openTale(s, 'a', 'b')),
  signs: ['electron'],
  draw(p, s) {
    const on = s.part.props.on === true;
    const up = p.m.ease('up', on ? 0 : 1);
    const y = 58;
    const [px, far] = [44, 70];
    const angle = (-38 * up * Math.PI) / 180;
    const tip: Pt = [px + far * Math.cos(angle), y + far * Math.sin(angle)];
    p.rect(26, 16, 108, 62, STEEL);
    p.rect(27, 17, 106, 60, INK);
    // The lever goes the other way than the strip.
    const lean = mix(16, -16, up);
    p.line(80, 18, 80 + lean, 4, BONE, 6);
    p.rect(74, 14, 12, 6, FOG);
    p.wire(way(0, y, 40, y), s.hue('a'));
    p.wire(way(120, y, W, y), s.hue('b'));
    p.line(px, y - 2, tip[0], tip[1] - 2, s.hue('a'), 5);
    p.line(px, y - 1, tip[0], tip[1] - 1, COPPER, 3);
    p.metal(38, y - 7, 11, 15);
    p.metal(111, y - 2, 11, 10);
    p.ring(px, y, 3, 3, STEEL);
    const amps = s.i('a');
    if (on) p.stream('all', way(0, y, W, y), amps);
    else {
      p.stream('a', [...way(0, y, px, y), tip], amps);
      p.stream('b', way(114, y, W, y), amps);
      if (up > 0.6) p.say('air', 106, 40, FOG, 'center');
    }
    p.volts('a', 2, y - 12);
    p.volts('b', W - 2, y - 12, 'right');
    p.amps(amps, W - 2, 2, { align: 'right' });
  },
};

const button: CloseUp = {
  title: 'A springy little dome',
  about:
    'The dome rests on the outer contact. Press, and its middle snaps down onto the inner one; let go, and it snaps back. The two legs on the same side are one piece of metal, so they are always connected.',
  now: (s) => (s.r.pressed ? closedTale(s, s.i('a1')) : openTale(s, 'a1', 'b1')),
  signs: ['electron'],
  draw(p, s) {
    const down = p.m.ease('down', s.r.pressed ? 1 : 0, 0.04);
    const press = Math.round(9 * down);
    const floor = 60;
    p.rect(24, 34, 112, 42, STEEL);
    p.rect(25, 35, 110, 40, INK);
    p.rect(64, 34, 32, 1, INK);
    p.rect(60, 12 + press, 40, 14, BRICK);
    p.rect(60, 12 + press, 40, 2, BONE, 0.5);
    p.rect(60, 24 + press, 40, 2, VOID, 0.4);
    p.rect(70, 26 + press, 20, 11, STEEL);
    // Released it is a dome, pressed its middle hangs through.
    const high = (x: number): number => {
      const t = (x - 80) / 34;
      return floor - 2 - mix(14, 0, down) * (1 - t * t);
    };
    p.wire(way(0, 68, 48, 68), s.hue('a1'));
    p.wire(way(80, 66, 80, 81, W, 81), s.hue('b1'));
    p.metal(40, floor, 10, 10);
    p.metal(110, floor, 10, 10);
    p.metal(74, floor, 13, 8);
    for (let x = 46; x <= 114; x++)
      p.rect(x, Math.round(high(x)), 1, 3, s.r.pressed ? s.hue('b1') : s.hue('a1'));
    for (let x = 46; x <= 114; x++) p.rect(x, Math.round(high(x)), 1, 1, BONE);
    const dome = Array.from({ length: 9 }, (_, k): Pt => [46 + k * 4.25, high(46 + k * 4.25) + 1]);
    const amps = s.i('a1');
    if (s.r.pressed) p.stream('all', [...way(0, 68, 44, 68), ...dome, ...way(80, 66, 80, 81, W, 81)], amps);
    else {
      p.stream('a', way(0, 68, 44, 68), amps);
      p.stream('b', way(80, 66, 80, 81, W, 81), amps);
    }
    p.volts('a1', 2, 56);
    p.volts('b1', W - 2, 69, 'right');
    p.amps(amps, 2, 2, { align: 'left' });
    if (s.on && !s.r.pressed) p.say('press it', 80, 3, FOG, 'center');
  },
};

const slide: CloseUp = {
  title: 'A clip that joins the middle to one side',
  about:
    'Under the knob is a metal clip. It always touches the middle contact, and either the left or the right one as well. So the middle leg is connected to one of the two, and never to both.',
  now(s) {
    const right = s.part.props.right === true;
    const side = right ? 'right' : 'left';
    if (!s.on) return `The middle leg is connected to the ${side} one.`;
    return `The middle leg is connected to the ${side} one, at ${s.text('c')}. ${still(s.i('c')) ? 'Nothing flows at the moment.' : `${ampsText(s.i('c'))} go through.`}`;
  },
  signs: ['electron'],
  draw(p, s) {
    const right = s.part.props.right === true;
    const at = p.m.ease('at', right ? 1 : 0);
    const [xa, xc, xb] = [36, 80, 124];
    const x = Math.round(mix(xa, xc, at));
    p.rect(14, 30, 132, 34, STEEL);
    p.rect(15, 31, 130, 32, INK);
    const knob = Math.round(x + 22);
    p.rect(44, 30, 72, 1, VOID);
    p.rect(knob - 9, 12, 18, 19, SLATE);
    p.rect(knob - 9, 12, 18, 2, FOG);
    for (let k = 0; k < 3; k++) p.rect(knob - 5 + k * 4, 16, 2, 11, STEEL);
    for (const [leg, cx] of [
      ['a', xa],
      ['c', xc],
      ['b', xb],
    ] as const) {
      p.wire(way(cx, 56, cx, H), s.hue(leg));
      p.metal(cx - 6, 50, 13, 8);
    }
    // The clip, with a bump over each contact.
    p.rect(x - 6, 40, 57, 5, s.hue('c'));
    p.rect(x - 5, 41, 55, 3, COPPER);
    for (const bump of [x, x + 44]) {
      p.rect(bump - 4, 44, 9, 6, s.hue('c'));
      p.rect(bump - 3, 44, 7, 5, COPPER);
    }
    p.rect(knob - 6, 31, 12, 9, SLATE);
    const through = (leg: string, cx: number, on: boolean): void => {
      if (on) p.stream(leg, way(cx, H, cx, 42, xc, 42, xc, H), s.i(leg));
      else p.stream(leg, way(cx, H, cx, 54), 0);
    };
    through('a', xa, !right);
    through('b', xb, right);
    p.volts('a', xa - 6, H - 9, 'right');
    p.volts('c', xc + 7, H - 9);
    p.volts('b', xb + 7, H - 9);
    p.amps(s.i('c'), 2, 2, { align: 'left' });
  },
};

const tilt: CloseUp = {
  title: 'A metal ball in a can',
  about:
    'Upright, the ball lies on the ends of both legs and joins them. Tilt the can, and it rolls away. No magic, but it is all you need to notice that something has fallen over.',
  now(s) {
    if (s.part.props.tilted !== true)
      return closedTale(s, s.i('a')).replace('Metal touches metal', 'The ball touches both legs');
    return s.on
      ? 'The ball has rolled away, and there is only air between the legs.'
      : 'The ball has rolled away.';
  },
  signs: ['electron'],
  draw(p, s) {
    const tilted = s.part.props.tilted === true;
    const t = p.m.ease('tilt', tilted ? 1 : 0, 0.2);
    // Its slope, pixels down for each to the right.
    const slope = mix(-0.1, 0.24, t);
    const y = (x: number, at: number): number => at + slope * (x - 40);
    const [top, low] = [24, 60];
    for (let x = 34; x <= 134; x++) {
      p.rect(x, Math.round(y(x, top)), 1, low - top, INK);
      p.rect(x, Math.round(y(x, top)), 1, 2, FOG);
      p.rect(x, Math.round(y(x, low)), 1, 2, STEEL);
    }
    p.rect(133, Math.round(y(133, top)), 3, low - top + 2, FOG);
    p.rect(30, Math.round(y(34, top)) - 1, 6, low - top + 4, BROWN);
    p.wire(way(0, 34, 32, 34), s.hue('a'));
    p.wire(way(0, 50, 32, 50), s.hue('b'));
    p.rect(28, 32, 24, 5, s.hue('a'));
    p.rect(28, 48, 24, 5, s.hue('b'));
    p.rect(29, 33, 22, 3, FOG);
    p.rect(29, 49, 22, 3, FOG);
    const x = Math.round(mix(61, 121, t));
    const by = Math.round(tilted || t > 0.02 ? mix(42, y(x, low) - 12, clamp(t * 5)) : 42);
    p.ring(x, by, 12, 12, VOID);
    p.ring(x, by, 11, 11, STEEL);
    p.ring(x - 1, by - 1, 8, 8, FOG);
    p.ring(x - 4, by - 4, 2, 2, BONE);
    if (tilted) {
      p.stream('a', way(0, 34, 50, 34), 0);
      p.stream('b', way(0, 50, 50, 50), 0);
    } else p.stream('all', way(0, 34, 52, 34, 58, 38, 58, 46, 52, 50, 0, 50), s.i('a'));
    p.volts('a', 2, 22);
    p.volts('b', 2, 58);
    p.amps(s.i('a'), 2, 2, { align: 'left' });
  },
};

const reed: CloseUp = {
  title: 'Two springy strips in a glass tube',
  about:
    'The strips are of iron and nickel. A magnet nearby turns them into magnets as well, with opposite poles at the ends that overlap, so they snap together. Take it away and they spring apart.',
  now(s) {
    if (s.damage)
      return 'Too much current has welded the strips together. They stay closed, with or without a magnet.';
    return s.part.props.magnet === true ? closedTale(s, s.i('a')) : openTale(s, 'a', 'b');
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const near = p.m.ease('near', s.part.props.magnet === true ? 1 : 0, 0.12);
    const shut = !!s.damage || s.part.props.magnet === true;
    const bend = s.damage ? 1 : clamp(near * 3 - 1.4);
    const [ya, yb] = [30, 40];
    p.rect(24, 19, 112, 33, SKY, 0.1);
    for (const y of [19, 51]) p.rect(28, y, 104, 1, FOG);
    for (const x of [24, 135]) p.rect(x, 23, 1, 25, FOG);
    p.rect(32, 22, 92, 1, BONE, 0.4);
    // The magnet comes up from below.
    const my = Math.round(mix(H + 24, 68, near));
    p.rect(46, my, 34, 14, BRICK);
    p.rect(80, my, 34, 14, SKY);
    p.rect(46, my, 68, 1, BONE, 0.6);
    p.say('N', 62, my + 5, BONE, 'center');
    p.say('S', 97, my + 5, BONE, 'center');
    if (near > 0.5)
      for (const [far, k] of [
        [40, 0],
        [50, 1],
      ] as const)
        for (let j = 0; j <= 22; j++) {
          const angle = Math.PI * (j / 22);
          const [x, y] = [80 - far * Math.cos(angle), my - (16 + k * 8) * Math.sin(angle) ** 0.6];
          p.rect(Math.round(x), Math.round(y), 1, 1, PATINA, (near - 0.5) * 2);
        }
    p.wire(way(0, ya, 26, ya), s.hue('a'));
    p.wire(way(134, yb, W, yb), s.hue('b'));
    const at = (x: number, a: boolean): number => {
      const t = clamp(a ? (x - 30) / 56 : (130 - x) / 56);
      return (a ? ya : yb) + (a ? 1 : -1) * 3.4 * bend * t * t;
    };
    for (let x = 24; x <= 90; x++) p.rect(x, Math.round(at(x, true)) - 1, 1, 3, x % 9 === 0 ? BONE : FOG);
    for (let x = 70; x <= 136; x++) p.rect(x, Math.round(at(x, false)) - 1, 1, 3, x % 9 === 0 ? BONE : FOG);
    if (s.damage) p.ring(80, 35, 4, 4, STEEL);
    const amps = s.i('a');
    const a = Array.from({ length: 8 }, (_, k): Pt => [26 + k * 8, at(26 + k * 8, true)]);
    const b = Array.from({ length: 8 }, (_, k): Pt => [78 + k * 8, at(78 + k * 8, false)]);
    if (shut) p.stream('all', [...way(0, ya), ...a.slice(0, 7), ...b, ...way(W, yb)], amps);
    else {
      p.stream('a', [...way(0, ya), ...a, ...way(88, at(88, true))], amps);
      p.stream('b', [...way(74, at(74, false)), ...b, ...way(W, yb)], amps);
    }
    p.volts('a', 2, 11);
    p.volts('b', W - 2, 11, 'right');
    p.amps(amps, 80, 2);
  },
};

// ------------------------------------------------------------------ relay

const relay: CloseUp = {
  title: 'A switch that a magnet throws',
  about:
    'Current through the coil makes the iron core magnetic, and it pulls down the lever. The lever moves a contact. The two halves share no wire at all, so a small current can switch a big one, or one of a different kind.',
  now(s) {
    if (s.damage)
      return 'The coil got so hot that its wire has burnt through, so nothing pulls the lever any more.';
    if (!s.on) return 'The power is off. The spring holds the contact at NC.';
    const amps = Math.abs(s.i('c1'));
    const rated = ratedAmps(s);
    if (s.r.energized)
      return `${ampsText(amps)} in the coil, and the core holds the lever down: COM is connected to NO.`;
    if (still(amps)) return 'No current in the coil, so the spring holds the contact at NC.';
    return `${ampsText(amps)} in the coil aren't enough. It takes about ${ampsText(0.75 * rated)} to pull the lever down, so COM stays connected to NC.`;
  },
  sum(s) {
    if (s.damage || !s.on || s.busy) return '';
    const m = RELAYS[String(s.part.props.volts)] ?? RELAYS['5v']!;
    const volts = Math.abs(s.v('c1') - s.v('c2'));
    if (volts < 0.05) return '';
    return `The coil is a long thin wire of ${m.ohms} Ω. I = V ÷ R: ${voltsText(volts)} ÷ ${m.ohms} Ω = ${ampsText(volts / m.ohms)} once the current has built up`;
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const down = p.m.ease('down', s.r.energized ? 1 : 0, 0.05);
    const coil = s.damage ? 0 : s.i('c1');
    const field = fieldOf(coil);
    // The magnet: a yoke round the outside, the core in the middle of the coil.
    p.wire(way(0, 38, 38, 38), s.hue('c1'));
    p.wire(way(0, 70, 38, 70), s.hue('c2'));
    p.rect(28, 20, 5, 64, STEEL);
    p.rect(28, 79, 38, 5, STEEL);
    p.rect(47, 28, 11, 52, STEEL);
    p.rect(48, 29, 9, 50, PATINA, 0.5 * field);
    for (let k = 0; k < 8; k++) {
      p.rect(38, 35 + k * 5, 29, 4, s.damage ? SLATE : BROWN);
      p.rect(38, 35 + k * 5, 29, 2, s.damage ? STEEL : COPPER);
    }
    if (field > 0.2)
      for (let j = 0; j < 26; j++) {
        const angle = (j / 26) * Math.PI * 2;
        const [x, y] = [52 + 23 * Math.cos(angle), 54 + 33 * Math.sin(angle)];
        p.rect(Math.round(x), Math.round(y), 1, 1, PATINA, field);
      }
    // The lever, and the rod that hands its movement on.
    const end = Math.round(mix(0, 6, down));
    p.line(28, 19, 92, 19 + end, VOID, 6);
    p.line(28, 20, 92, 20 + end, FOG, 4);
    const tip = Math.round(mix(37, 51, down));
    p.rect(88, 24 + end, 4, tip - 26 - end + 2, BONE);
    // The contacts.
    p.wire(way(W, 20, 104, 20, 104, 26), s.hue('nc'));
    p.wire(way(W, 72, 104, 72, 104, 64), s.hue('no'));
    p.wire(way(W, 46, 142, 46), s.hue('com'));
    p.metal(98, 27, 13, 5);
    p.metal(98, 58, 13, 5);
    p.line(86, tip - 1, 142, 44, s.hue('com'), 5);
    p.line(86, tip, 142, 45, COPPER, 3);
    p.metal(140, 41, 5, 11);
    const face = tip + 3;
    p.metal(98, down > 0.5 ? face : tip - 5, 13, 5, AMBER);
    const [c1, com] = [s.i('c1'), s.i('com')];
    const arm = way(104, tip + 1, 142, 46, W, 46);
    if (s.r.energized) {
      p.stream('no', [...way(W, 72, 104, 72, 104, 58), ...arm], s.i('no'));
      p.stream('nc', way(W, 20, 104, 20, 104, 26), 0);
    } else {
      p.stream('nc', [...way(W, 20, 104, 20, 104, 30), ...arm], s.i('nc'));
      p.stream('no', way(W, 72, 104, 72, 104, 64), 0);
    }
    p.stream('c1', way(0, 38, 39, 38), c1);
    p.stream('c2', way(39, 70, 0, 70), c1);
    p.volts('c1', 2, 28);
    p.volts('c2', 2, 60);
    p.volts('nc', W - 2, 9, 'right', 'NC');
    p.volts('com', W - 2, 34, 'right', 'com');
    p.volts('no', W - 2, 61, 'right', 'NO');
    p.amps(c1, 2, 3, { align: 'left' });
    if (Math.abs(com) > 2e-6) p.amps(com, 120, 80, { forward: 'left' });
  },
};

/** The current a relay's coil is made for (A). */
const ratedAmps = (s: Inside): number => {
  const m = RELAYS[String(s.part.props.volts)] ?? RELAYS['5v']!;
  return m.volts / m.ohms;
};

// ------------------------------------------------------------------ motor

const motor: CloseUp = {
  title: 'A magnet that keeps changing its mind',
  about:
    'The coil on the axle is a magnet as long as current flows. It turns to line up with the magnets outside, but just before it gets there, the ring in the middle swaps its two ends, and it has to turn on. And on.',
  now(s) {
    if (s.damage) return 'It got so hot that the varnish on the wire burnt, and the coil broke.';
    if (!s.on) return OFF;
    const [rpm, amps] = [s.r.rpm ?? 0, s.r.amps ?? s.i('a')];
    const volts = s.v('a') - s.v('b');
    const speed = Math.abs(rpm);
    if (speed < 30) {
      if (still(amps)) return 'No current, no magnet, so it stands still.';
      if (Math.abs(amps) > 0.6)
        return `Something holds it. While it stands still it makes no voltage of its own, so only the thin wire limits the current: ${ampsText(amps)}, and all of it turns into heat.`;
      return 'The push of the magnets is too weak to get it going.';
    }
    const turns = `${speed >= 1000 ? (Math.round(speed / 100) * 100).toLocaleString('en-GB') : Math.round(speed)} turns a minute`;
    if (volts * amps < 0 || still(amps))
      return `It is turning by itself, ${turns}, and works as a generator now: the turning coil makes voltage.`;
    return `It does ${turns}${speed > 90 ? ' (shown much slower here)' : ''}. The faster it turns, the more it pushes back, and the less current it takes.`;
  },
  sum(s) {
    const [rpm, amps] = [s.r.rpm ?? 0, s.r.amps ?? 0];
    if (s.damage || !s.on || s.busy || (still(amps) && Math.abs(rpm) < 30)) return '';
    // (Whichever way round it turns, the sum is the same.)
    const own = (MOTOR.k * Math.abs(rpm) * 2 * Math.PI) / 60;
    const with_ = amps * (rpm || amps) >= 0;
    const lost = Math.abs(amps) * MOTOR.r;
    const wire = `${ampsText(Math.abs(amps))} × ${MOTOR.r} Ω`;
    return with_
      ? `I × R + what the turning makes: ${wire} + ${voltsText(own)} = ${voltsText(lost + own)}`
      : `What the turning makes − I × R: ${voltsText(own)} − ${wire} = ${voltsText(own - lost)}`;
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const amps = s.damage ? 0 : (s.r.amps ?? 0);
    const rpm = s.r.rpm ?? 0;
    const [cx, cy, r] = [80, 40, 22];
    // As fast as the eye can follow: up to one turn a second, whatever it really does.
    const shown = Math.sign(rpm) * Math.min(1, 0.15 * Math.sqrt(Math.abs(rpm) / 10));
    const turn = p.m.move('turn', Math.abs(rpm) < 1 ? 0 : shown) * Math.PI * 2 + 0.6;
    p.rect(8, 12, 32, 56, BRICK);
    p.rect(120, 12, 32, 56, SKY);
    p.ring(cx, cy, 44, 44, VOID);
    p.say('N', 21, 37, BONE, 'center');
    p.say('S', 140, 37, BONE, 'center');
    // The field between the magnets.
    for (let row = 0; row < 5; row++)
      for (let x = 42; x < 119; x += 6) p.rect(x, 16 + row * 12, 2, 1, PATINA, 0.35);
    p.wire(way(0, 80, 66, 80, 66, 46), s.hue('a'));
    p.wire(way(W, 80, 94, 80, 94, 46), s.hue('b'));
    // The coil on its core. Whichever end is on top has the same pole: that is what the ring sees to.
    const [dx, dy] = [Math.cos(turn), Math.sin(turn)];
    const strong = fieldOf(amps);
    p.beam(cx - dx * r, cy - dy * r, cx + dx * r, cy + dy * r, 9, STEEL);
    for (const side of [1, -1]) {
      for (let k = 0; k < 4; k++) {
        const far = side * (8.5 + 3 * k);
        const [wx, wy] = [cx + dx * far, cy + dy * far];
        const slot = k % 2 ? BROWN : s.damage ? SLATE : COPPER;
        p.beam(wx - dy * 6, wy + dx * 6, wx + dy * 6, wy - dx * 6, 3, slot);
      }
      const [ex, ey] = [Math.round(cx + side * dx * r), Math.round(cy + side * dy * r)];
      const north = ey < cy === amps > 0;
      p.ring(ex, ey, 6, 6, STEEL);
      if (strong > 0) p.ring(ex, ey, 5, 5, north ? BRICK : SKY, clamp(0.3 + strong));
    }
    // The ring with its two halves, and the brushes that rub on it.
    p.ring(cx, cy, 8, 8, VOID);
    p.ring(cx, cy, 7, 7, COPPER);
    p.beam(cx - dy * 7, cy + dx * 7, cx + dy * 7, cy - dx * 7, 2, VOID);
    p.ring(cx, cy, 3, 3, FOG);
    p.rect(66, 37, 7, 7, SLATE);
    p.rect(87, 37, 7, 7, SLATE);
    p.stream('a', way(0, 80, 66, 80, 66, 42), amps);
    p.stream('b', way(94, 42, 94, 80, W, 80), amps);
    p.volts('a', 2, 71);
    p.volts('b', W - 2, 71, 'right');
    if (!s.on) return;
    p.amps(amps, 2, 2, { align: 'left' });
    p.say(`${Math.round(Math.abs(rpm))} rpm`, W - 2, 2, FOG, 'right');
  },
};

// ------------------------------------------------------------------ sound

/** How loud something is that hums along as long as it has current (0 to 1). */
const buzzing = (s: Inside): number => (s.damage ? 0 : clamp(s.i('+') / 0.02));

const buzzer: CloseUp = {
  title: 'A steel disc, a magnet and a tiny circuit',
  about:
    'The circuit inside switches the coil on and off a couple of thousand times a second. Every time, the magnet tugs at the disc, and the disc pushes the air. That is why it only needs plain steady current.',
  now(s) {
    if (s.damage) return 'Too many volts: the coil inside has burnt through, and it stays silent.';
    if (!s.on) return OFF;
    const volts = s.v('+') - s.v('-');
    if (volts < -0.5) return "It is the wrong way round, and its circuit doesn't work backwards.";
    if (s.i('+') < 5e-4) return 'There is too little voltage for the circuit inside to get going.';
    return `The disc moves up and down (shown much slower here), and you hear that as a beep. It takes ${ampsText(s.i('+'))}.`;
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const loud = buzzing(s);
    const shake = loud > 0.02 ? Math.sin(p.m.clock * 22) : 0;
    p.lower(8, () => {
      p.wire(way(0, 66, 40, 66), s.hue('+'));
      p.wire(way(120, 66, W, 66), s.hue('-'));
      p.rect(30, 18, 101, 58, STEEL);
      p.rect(32, 20, 97, 54, VOID);
      p.rect(73, 18, 15, 2, VOID);
      // Magnet, coil and its core.
      p.rect(52, 68, 57, 6, STEEL);
      p.rect(54, 46, 8, 22, SLATE);
      p.rect(99, 46, 8, 22, SLATE);
      p.rect(77, 44, 7, 24, FOG);
      for (let k = 0; k < 5; k++) {
        p.rect(69, 47 + k * 4, 8, 3, s.damage ? STEEL : COPPER);
        p.rect(84, 47 + k * 4, 8, 3, s.damage ? STEEL : COPPER);
      }
      if (shake > 0) p.shine(80, 40, 16, PATINA, 0.4 * shake * loud);
      // The disc bends towards the magnet and back.
      for (let x = 36; x <= 124; x++) {
        const t = (x - 80) / 44;
        p.rect(x, Math.round(35 + 3.4 * loud ** 0.4 * shake * (1 - t * t)), 1, 2, BONE);
      }
      p.rect(33, 33, 4, 6, FOG);
      p.rect(124, 33, 4, 6, FOG);
      p.block(36, 56, 13, 9, INK);
      p.rect(39, 59, 3, 3, loud > 0 ? AMBER : STEEL);
      if (loud > 0.02)
        for (let k = 0; k < 3; k++) {
          const t = (p.m.clock * 1.6 + k / 3) % 1;
          const wide = 6 + 26 * t;
          for (let x = -wide; x <= wide; x += 1)
            p.rect(
              Math.round(80 + x),
              Math.round(15 - 14 * t + (x * x) / (2.2 * wide)),
              1,
              1,
              BONE,
              (1 - t) * (0.4 + loud),
            );
        }
      p.stream('a', way(0, 66, 38, 66), s.i('+'));
      p.stream('b', way(122, 66, W, 66), s.i('+'));
    });
    p.header('+', '-');
  },
};

const speaker: CloseUp = {
  title: 'A coil that shoves a paper cone',
  about:
    'The coil sits in the gap of a strong magnet and is glued to the cone. Current one way pushes the cone out, the other way pulls it in. The air follows, and your ear follows the air.',
  now(s) {
    if (s.damage) return 'The coil got too hot and burnt through.';
    if (!s.on) return OFF;
    const { hz = 0, loud = 0 } = s.r;
    if (hz > 15 && loud > 0.001)
      return `The current turns round ${Math.round(hz).toLocaleString('en-GB')} times a second, and the cone goes along with it (shown much slower here).`;
    if (still(s.i('a'))) return 'No current, so the cone rests in the middle. You hear nothing.';
    return 'The current pushes the cone to one side, and holds it there for as long as it flows. If it jumps you hear a click. For a note, it has to go to and fro at least 20 times a second.';
  },
  sum(s) {
    const { hz = 0 } = s.r;
    return s.damage || hz <= 15
      ? ''
      : `Sound travels at 343 m/s: 343 ÷ ${Math.round(hz)} Hz = ${formatSI(343 / hz, 'm')} from one push to the next`;
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const { hz = 0, loud = 0 } = s.damage ? {} : s.r;
    const amps = s.damage ? 0 : s.i('a');
    const sings = hz > 15 && loud > 0.001;
    const push = sings
      ? Math.sin(p.m.clock * 16) * (1 + 3.5 * Math.sqrt(loud))
      : p.m.ease('push', 4.5 * Math.sign(amps) * clamp(Math.sqrt(Math.abs(amps) / 0.25)), 0.05);
    const dx = Math.round(push);
    // The magnet, cut through: a ring round a pole in the middle.
    p.rect(34, 18, 7, 52, STEEL);
    p.rect(41, 18, 18, 12, BRICK);
    p.rect(41, 58, 18, 12, BRICK);
    p.rect(59, 18, 8, 16, STEEL);
    p.rect(59, 54, 8, 16, STEEL);
    p.rect(41, 39, 28, 11, STEEL);
    // The coil in the gap, and the cone it is glued to.
    for (const y of [35, 51]) {
      p.rect(54 + dx, y, 22, 2, BONE);
      for (let k = 0; k < 4; k++)
        p.rect(56 + dx + k * 4, y - (y < 44 ? 1 : 0), 3, 3, s.damage ? SLATE : COPPER);
    }
    const rim = 118;
    p.line(76 + dx, 35, rim, 9, FOG, 2);
    p.line(76 + dx, 52, rim, 78, FOG, 2);
    p.ring(76 + dx, 44, 8, 2, FOG);
    p.rect(68 + dx, 36, 8, 17, VOID);
    p.rect(66 + dx, 39, 3, 11, STEEL);
    p.rect(rim, 5, 4, 7, SLATE);
    p.rect(rim, 77, 4, 7, SLATE);
    for (const y of [5, 81]) p.rect(67, y, 52, 3, SLATE);
    p.rect(67, 8, 3, 10, SLATE);
    p.rect(67, 70, 3, 11, SLATE);
    if (sings) p.sound(130, 44, loud);
    p.wire(way(0, 80, 46, 80, 46, 72), s.hue('a'));
    p.wire(way(0, 8, 46, 8, 46, 16), s.hue('b'));
    p.stream('a', way(0, 80, 46, 80, 46, 72), amps);
    p.stream('b', way(46, 16, 46, 8, 0, 8), amps);
    p.volts('a', 2, 70);
    p.volts('b', 2, 14);
    if (s.on && sings) p.say(formatSI(hz, 'Hz'), W - 2, 80, BONE, 'right');
    else if (s.on) p.amps(amps, W - 2, 80, { align: 'right' });
  },
};

export const MOVING: Record<string, CloseUp> = {
  switch: toggle,
  button,
  slide,
  tilt,
  reed,
  relay,
  motor,
  buzzer,
  speaker,
};
