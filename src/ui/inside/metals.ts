/** Things that current simply runs through, and what gets in its way: resistors, fuses, filaments. */
import { formatSI, resistorBands, type Props } from '../../engine';
import { potShare } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { num } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { bandColor } from '../bench/sprites';
import {
  clamp,
  H,
  mix,
  noise,
  OFF,
  part1,
  still,
  W,
  way,
  type CloseUp,
  type Inside,
  type Pen,
  type Pt,
} from './stage';

const { VOID, INK, SLATE, STEEL, FOG, BONE, LIME, AMBER, COPPER, BRICK, SKY, PATINA } = SLOT;

export const degrees = (c: number): string => `${Math.round(c)} °C`.replace('-', '−');
export const ohmsText = (ohms: number): string => formatSI(ohms, 'Ω');
/** "0.1 lx", "300 lx", "50 klx". */
export const luxText = (lux: number): string => (lux < 1 ? `${lux} lx` : formatSI(lux, 'lx'));

/** Ohm's law for what is between two legs, with the numbers of this moment. */
export function ohm(s: Inside, a: string, b: string, ohms: number): string {
  if (s.damage || !s.on) return '';
  if (s.busy) {
    // Averages say nothing here, but the heat does: P = I² × R.
    if (!(s.watts > 1e-9) || !(ohms > 0)) return '';
    return `P = I² × R: (${ampsText(Math.sqrt(s.watts / ohms))})² × ${ohmsText(ohms)} = ${formatSI(s.watts, 'W')}`;
  }
  return `V = I × R: ${ampsText(s.i(a))} × ${ohmsText(ohms)} = ${voltsText(Math.abs(s.v(a) - s.v(b)))}`;
}

/** What to say when everything changes too quickly to follow. */
const SHAKEN =
  'The voltage goes up and down many times a second, and the electrons only shake back and forth.';

/** Something hot: from grey through red and yellow to white. */
const ember = (t: number): number =>
  t > 0.85 ? BONE : t > 0.6 ? AMBER : t > 0.35 ? COPPER : t > 0.06 ? BRICK : FOG;

// ------------------------------------------------------------------ resistor

const FILM = { x: 28, y: 26, w: 104, h: 46 };

/** The way through the film: up and down between the grooves. */
function meander(grooves: number, y: number): { walls: { x: number; low: boolean }[]; path: Pt[] } {
  const lane = FILM.w / (grooves + 1);
  const walls = Array.from({ length: grooves }, (_, k) => ({
    x: Math.round(FILM.x + (k + 1) * lane) - 1,
    low: k % 2 === 1,
  }));
  const path = way(22, y, FILM.x + lane / 2, y);
  walls.forEach((w, k) => {
    // A groove that starts at the bottom is passed at the top.
    const at = w.low ? FILM.y + 5 : FILM.y + FILM.h - 5;
    path.push(...way(FILM.x + (k + 0.5) * lane, at, FILM.x + (k + 1.5) * lane, at));
  });
  path.push(...way(FILM.x + (grooves + 0.5) * lane, y, 138, y));
  return { walls, path };
}

const resistor: CloseUp = {
  title: 'A film of carbon on a rod of china',
  about:
    'A groove is cut into the film, round and round the rod, until the way that is left is long and narrow enough. This is the film, unrolled: the more ohms, the more bends.',
  now(s) {
    if (s.damage) return 'It got too hot. The film has burnt away, and nothing can cross the gap.';
    if (!s.on) return OFF;
    if (s.busy)
      return `${SHAKEN} That heats it all the same: ${formatSI(s.watts, 'W')}, and ${degrees(s.celsius)}.`;
    if (still(s.i('a')))
      return 'Nothing pushes the electrons one way or the other, so they only jiggle about.';
    return `Electrons squeeze through and bump into atoms all the way. That shakes the atoms: ${formatSI(s.watts, 'W')} of heat, and ${degrees(s.celsius)}.`;
  },
  sum: (s) => ohm(s, 'a', 'b', s.r.ohms ?? num(s.part.props.ohms, 220)),
  signs: ['electron', 'atom'],
  draw(p, s) {
    const y = 49;
    const ohms = num(s.part.props.ohms, 220);
    const { walls, path } = meander(Math.round(clamp(Math.log10(Math.max(1, ohms)) * 1.6 - 1, 0, 9)), y);
    p.wire(way(0, y, 26, y), s.hue('a'));
    p.wire(way(134, y, W, y), s.hue('b'));
    // Its coat, cut open, with the colour bands on it.
    for (const at of [FILM.y - 6, FILM.y + FILM.h]) {
      p.rect(FILM.x - 1, at, FILM.w + 2, 6, FOG);
      p.rect(FILM.x - 1, at === FILM.y - 6 ? at : at + 5, FILM.w + 2, 1, STEEL);
      const bands = resistorBands(ohms, num(s.part.props.tol, 5));
      bands.forEach((band, k) =>
        p.rect(k < bands.length - 1 ? 38 + k * 15 : 116, at, 7, 6, bandColor(band).c),
      );
    }
    p.rect(FILM.x, FILM.y, FILM.w, FILM.h, INK);
    if (s.on && !s.damage) {
      // The voltage falls bit by bit along the way, as much in every lane.
      const lane = FILM.w / (walls.length + 1);
      for (let k = 0; k <= walls.length; k++) {
        const x = Math.round(FILM.x + k * lane);
        const volts = mix(s.v('a'), s.v('b'), (k + 0.5) / (walls.length + 1));
        p.rect(x, FILM.y, Math.round(FILM.x + (k + 1) * lane) - x, FILM.h, s.tint(volts), 0.28);
      }
    }
    p.shine(80, y, 54, BRICK, 0.5 * clamp((s.celsius - 60) / 150));
    p.atoms(FILM.x + 3, FILM.y + 3, FILM.w - 4, FILM.h - 4, 7, STEEL, s.celsius);
    for (const w of walls) p.rect(w.x, w.low ? FILM.y + 11 : FILM.y, 2, FILM.h - 11, BONE);
    for (const x of [21, 131]) {
      p.metal(x, FILM.y - 8, 8, FILM.h + 16);
      p.rect(x, y - 2, 8, 5, INK);
    }
    if (s.damage) {
      // A hole burnt through the middle.
      for (let k = 0; k < FILM.h; k += 2) {
        const [l, r] = [6 * noise(k, 1), 6 * noise(k, 2)];
        p.rect(62 - l, FILM.y + k, 36 + l + r, 2, SLATE);
        p.rect(66 - l, FILM.y + k, 28 + l + r, 2, VOID);
      }
    } else {
      p.stream('film', [...way(0, y), ...path, ...way(W, y)], s.i('a'));
      p.haze(80, FILM.y - 7, 90, Math.sqrt(s.watts / Math.max(0.1, num(s.part.props.watts, 0.25))) - 0.1);
    }
    p.header('a', 'b');
    if (s.on) p.say(degrees(s.celsius), W / 2, H - 7, s.celsius > 100 ? BRICK : FOG, 'center');
  },
};

// ------------------------------------------------------------------ potentiometer

const RING = { x: 80, y: 46, r: 29, half: 5 };
/** The track goes from the lower left over the top to the lower right: three quarters of a turn. */
const angleOf = (t: number): number => ((225 - 270 * t) * Math.PI) / 180;
/** A point of the track, from end A (0) to end B (1). */
const onRing = (t: number, r = RING.r): Pt => [
  RING.x + r * Math.cos(angleOf(t)),
  RING.y - r * Math.sin(angleOf(t)),
];
/** The track from one place to another. */
const arc = (from: number, to: number): Pt[] => {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) * 24));
  return Array.from({ length: n + 1 }, (_, k) => onRing(mix(from, to, k / n)));
};

interface Run {
  x: number;
  y: number;
  w: number;
  /** How far along the track it is (0 to 1). */
  t: number;
  edge: boolean;
}

/** The track as short runs of pixels. */
const TRACK = ((): Run[] => {
  const out: Run[] = [];
  const far = RING.r + RING.half;
  const near = RING.r - RING.half;
  for (let y = -far; y <= far; y++) {
    for (let x = -far; x <= far; x++) {
      const d = Math.hypot(x, y);
      // Degrees clockwise from the bottom; the track starts and ends 45° away from there.
      const turned = ((Math.atan2(-x, y) * 180) / Math.PI + 360) % 360;
      const along = (turned - 45) / 270;
      if (d > far + 0.3 || d < near || along < 0 || along > 1) continue;
      const t = Math.round(along * 30) / 30;
      const edge = d > far - 0.7 || d < near + 1;
      const last = out.at(-1);
      const [px, py] = [RING.x + x, RING.y + y];
      if (last?.y === py && last.x + last.w === px && last.t === t && last.edge === edge) last.w++;
      else out.push({ x: px, y: py, w: 1, t, edge });
    }
  }
  return out;
})();

/** The resistance on both sides of the wiper. */
function halves(props: Props): [a: number, b: number] {
  const share = potShare(num(props.turn, 0.5), props.taper);
  const all = num(props.ohms, 10_000);
  return [Math.max(0.5, all * share), Math.max(0.5, all * (1 - share))];
}

const pot: CloseUp = {
  title: 'A track of carbon, and a contact that slides on it',
  about:
    'The whole track lies between the two outer legs, and the voltage falls bit by bit along it. The middle leg leads to the wiper, which picks up the voltage wherever it touches the track.',
  now(s) {
    if (s.damage) return 'The track has burnt through.';
    if (!s.on) return OFF;
    const [a, b] = halves(s.part.props);
    return `There are ${ohmsText(a)} on one side of the wiper and ${ohmsText(b)} on the other. The wiper is at ${s.text('w')}.`;
  },
  sum(s) {
    const [a, b] = halves(s.part.props);
    const across = s.v('a') - s.v('b');
    if (s.damage || s.busy || Math.abs(s.i('w')) > 0.02 * Math.abs(s.i('a')) || Math.abs(across) < 1e-3)
      return '';
    // Counted from the lower end, whichever that is.
    const [below, low] = across > 0 ? [b, s.v('b')] : [a, s.v('a')];
    const share = (Math.abs(across) * below) / (a + b);
    return (
      `Hardly any current leaves at the wiper, so it divides the voltage: ${voltsText(Math.abs(across))} × ${ohmsText(below)} ÷ ${ohmsText(a + b)} = ${voltsText(share)}` +
      (Math.abs(low) < 0.01 ? '' : ' more than at the lower end')
    );
  },
  signs: ['electron'],
  draw(p, s) {
    const at = 0.02 + 0.96 * clamp(num(s.part.props.turn, 0.5));
    const xa = Math.round(onRing(0)[0]);
    const xb = 2 * RING.x - xa;
    const y = Math.round(onRing(0)[1]);
    p.wire(way(xa, y, xa, H), s.hue('a'));
    p.wire(way(xb, y, xb, H), s.hue('b'));
    // From the voltage at end A to the one at the wiper, and on to the one at end B.
    const [va, vw, vb] = [s.v('a'), s.v('w'), s.v('b')];
    const plain = !s.on || !!s.damage;
    for (const r of TRACK) {
      const hue = s.tint(r.t < at ? mix(va, vw, r.t / at) : mix(vw, vb, (r.t - at) / (1 - at)));
      p.rect(r.x, r.y, r.w, 1, !r.edge ? INK : plain ? STEEL : hue);
      if (!r.edge && !plain) p.rect(r.x, r.y, r.w, 1, hue, 0.28);
    }
    p.metal(xa - 7, y - 3, 13, 6);
    p.metal(xb - 6, y - 3, 13, 6);
    // The wiper, on its axle.
    const [tx, ty] = onRing(at).map(Math.round) as [number, number];
    p.wire(way(RING.x, RING.y, RING.x, H), s.hue('w'));
    p.line(RING.x, RING.y, ...onRing(at, RING.r - 4), s.hue('w'), 3);
    p.ring(RING.x, RING.y, 6, 6, STEEL);
    p.ring(RING.x, RING.y, 6, 1, FOG);
    if (s.damage) {
      const [x, y] = onRing(0.75).map(Math.round) as [number, number];
      p.ring(x, y, 8, 8, SLATE);
      p.ring(x, y, 6, 6, VOID);
    }
    p.ring(tx, ty, 4, 4, VOID);
    p.ring(tx, ty, 3, 3, COPPER);
    if (!s.damage) {
      p.stream('a', [...way(xa, H, xa, y), ...arc(0, at)], s.i('a'));
      p.stream('b', [...arc(at, 1), ...way(xb, y, xb, H)], -s.i('b'));
      p.stream('w', [onRing(at, RING.r - 5), ...way(RING.x, RING.y, RING.x, H)], -s.i('w'));
    }
    const [a, b] = halves(s.part.props);
    p.say(ohmsText(a), 40, 38, FOG, 'right');
    p.say(ohmsText(b), 120, 38);
    p.volts('a', xa - 9, H - 7, 'right');
    p.volts('b', xb + 9, H - 7);
    p.volts('w', RING.x, 3, 'center');
  },
};

// ------------------------------------------------------------------ light and heat set electrons free

/** A layer between two metal contacts, in which more or fewer electrons are free to go. */
function slab(p: Pen, free: number, slot: number, celsius: number, y: number): void {
  const { s } = p;
  p.wire(way(0, y, 22, y), s.hue('a'));
  p.wire(way(138, y, W, y), s.hue('b'));
  p.rect(20, y + 13, 120, 8, FOG);
  p.rect(20, y + 20, 120, 1, STEEL);
  p.rect(34, y - 12, 92, 25, INK);
  p.rect(34, y - 12, 92, 25, slot, 0.25);
  p.atoms(38, y - 9, 86, 21, 9, STEEL, celsius);
  for (const x of [20, 124]) {
    p.metal(x, y - 14, 16, 27);
    p.rect(x, y - 2, 16, 5, INK);
  }
  const amps = s.i('a');
  if (s.damage) {
    p.ring(80, y, 13, 13, SLATE);
    p.ring(80, y, 11, 11, VOID);
    return;
  }
  p.stream('a', way(0, y, 34, y), amps);
  p.stream('b', way(126, y, W, y), amps);
  // As many as are free, each on its own way across.
  const quick = still(amps) ? 0 : 18 + 16 * clamp(Math.log10(Math.abs(amps) / 1e-6) / 4);
  const far = p.m.move('free', -Math.sign(amps) * quick);
  for (let k = 0; k < free; k++) {
    const x = 38 + part1(far / 84 + noise(k, 1)) * 84;
    const wave = Math.sin(p.m.clock * (2 + noise(k, 3)) + k * 2.1);
    p.electron(x, y + mix(-8, 8, noise(k, 2)) + 2 * wave);
  }
}

const ldr: CloseUp = {
  title: 'Cadmium sulphide, which has nothing to spare in the dark',
  about:
    'Its electrons are all tied to their atoms. A bit of light that lands on an atom knocks one loose, and then it can carry current. More light, more loose electrons, fewer ohms.',
  now(s) {
    if (s.damage) return 'It has burnt through.';
    const lux = num(s.part.props.lux, 300);
    const seen =
      lux < 1
        ? 'It is as good as dark, so hardly any electron is free'
        : lux < 100
          ? 'A little light frees a few electrons'
          : 'Light keeps knocking electrons loose';
    return s.on ? `${seen}: ${ohmsText(s.r.ohms ?? 0)} at ${luxText(lux)}.` : `${seen}. ${OFF}`;
  },
  sum: (s) => ohm(s, 'a', 'b', s.r.ohms ?? 0),
  signs: ['photon', 'electron', 'atom'],
  draw(p, s) {
    const lux = num(s.part.props.lux, 300);
    const bright = clamp(Math.log10(1 + lux) / 5);
    p.shine(80, 6, 64, AMBER, 0.35 * bright);
    slab(p, Math.round(18 * bright), BRICK, 25, 56);
    for (let k = 0; k < Math.round(12 * bright); k++) {
      const pace = p.m.clock * 0.7 + noise(k, 9);
      const t = part1(pace);
      const x = 46 + noise(k + Math.floor(pace) * 17, 4) * 72;
      if (t < 0.85) p.photon(x - 12 * (0.85 - t), 10 + 42 * t, 0.3, 1, AMBER);
      else p.ring(Math.round(x), 47, 1 + (t - 0.85) * 20, 1, BONE, 1 - (t - 0.85) * 6);
    }
    p.header('a', 'b');
    if (s.r.ohms) p.say(ohmsText(s.r.ohms), W / 2, H - 7, BONE, 'center');
  },
};

const ntc: CloseUp = {
  title: 'A bead of metal oxide',
  about:
    'Most of its electrons are tied to their atoms. Heat shakes the atoms, and the harder they shake, the more electrons come loose. So the warmer it is, the fewer ohms it has.',
  now(s) {
    const t = num(s.part.props.celsius, 25);
    const seen =
      t >= 60
        ? 'The atoms shake hard and many electrons are loose'
        : t <= 5
          ? 'The atoms hardly move and hold on to their electrons'
          : 'Some of the electrons are loose';
    return s.on ? `${seen}: ${ohmsText(s.r.ohms ?? 0)} at ${degrees(t)}.` : `${seen}. ${OFF}`;
  },
  sum: (s) => ohm(s, 'a', 'b', s.r.ohms ?? 0),
  signs: ['electron', 'atom'],
  draw(p, s) {
    const t = num(s.part.props.celsius, 25);
    p.shine(80, 72, 56, BRICK, 0.6 * clamp((t - 20) / 100));
    slab(p, Math.round(clamp(3 + (t + 10) / 7, 1, 20)), PATINA, 10 + 2 * t, 46);
    p.haze(80, 30, 80, clamp((t - 30) / 90));
    p.header('a', 'b');
    p.say(`${s.r.ohms ? `${ohmsText(s.r.ohms)} at ` : ''}${degrees(t)}`, W / 2, H - 9, BONE, 'center');
  },
};

// ------------------------------------------------------------------ fuse

const fuse: CloseUp = {
  title: 'A wire that is thin on purpose',
  about:
    'It is the weakest spot in the circuit. Too much current heats it until it melts, and that stops everything before something dearer (or your house) gets hot.',
  now(s) {
    if (s.damage)
      return 'The wire has melted, and its ends are too far apart now. A new one costs a few pence.';
    if (!s.on) return OFF;
    const rated = num(s.part.props.amps, 0.5);
    const amps = s.i('a');
    if (still(amps)) return 'Nothing flows, so it stays cool.';
    if (s.busy) return `${SHAKEN} That heats the wire all the same.`;
    const [has, may] = [ampsText(amps), formatSI(rated, 'A')];
    return Math.abs(amps) > rated
      ? `${has} is more than the ${may} it is made for, so the wire is heating up. It melts when the bar is full.`
      : `${has} doesn't bother it: it is made for ${may}.`;
  },
  sum: (s) =>
    s.damage ? '' : 'Heat goes with the square of the current: twice the amps, four times the heat',
  signs: ['electron'],
  draw(p, s) {
    const y = 46;
    const heat = s.damage ? 0 : clamp(s.r.heat ?? 0);
    const amps = s.i('a');
    p.wire(way(0, y, 20, y), s.hue('a'));
    p.wire(way(140, y, W, y), s.hue('b'));
    p.rect(30, y - 20, 100, 41, SKY, 0.1);
    p.rect(30, y - 21, 100, 1, FOG);
    p.rect(30, y + 21, 100, 1, FOG);
    p.rect(34, y - 18, 92, 2, BONE, 0.35);
    const thick = 2 + Math.round(clamp(num(s.part.props.amps, 0.5) / 1.5) * 2);
    // Soft wire hangs down.
    const sag = 9 * heat ** 2;
    const at = (x: number): number => y + sag * Math.sin(((x - 32) / 96) * Math.PI);
    if (s.damage) {
      for (let k = 0; k < 70; k++)
        p.rect(34 + noise(k, 1) * 90, y - 18 + noise(k, 2) * 36, 1 + (k % 3), 1, SLATE);
      p.rect(30, y - 1, 20, thick, STEEL);
      p.rect(110, y - 1, 20, thick, STEEL);
      for (const [x, up, r] of [
        [51, 18, 3],
        [109, 18, 3],
        [68, 1, 1],
        [77, 2, 2],
        [91, 1, 1],
      ] as const)
        p.ring(x, y + 18 - up, r, r, FOG);
    } else {
      p.shine(80, y + sag, 46, heat > 0.6 ? AMBER : BRICK, heat * 0.8);
      for (let x = 30; x < 130; x++) p.rect(x, Math.round(at(x)) - 1, 1, thick, ember(heat));
      const path = Array.from({ length: 13 }, (_, k): Pt => [32 + k * 8, at(32 + k * 8)]);
      p.stream('wire', [...way(30, y), ...path, ...way(130, y)], amps);
    }
    for (const x of [18, 128]) {
      p.metal(x, y - 23, 14, 47);
      p.rect(x, y - 2, 14, 5, INK);
    }
    if (!s.damage) {
      p.stream('a', way(0, y, 32, y), amps);
      p.stream('b', way(128, y, W, y), amps);
    }
    p.header('a', 'b');
    if (s.damage) return;
    p.say('heat', 38, H - 7);
    p.say('melts', 122, H - 7, FOG, 'right');
    p.gauge(38, H - 13, 84, heat, heat > 0.6 ? BRICK : heat > 0.3 ? AMBER : LIME);
  },
};

// ------------------------------------------------------------------ light bulb

/** Resistance goes with the temperature to the power 1.2, as in the engine's bulb (K). */
const T_ROOM = 300;

const bulb: CloseUp = {
  title: 'A tungsten wire in a gas in which nothing burns',
  about:
    'The filament is thinner than a hair and coiled up. Electrons squeeze through so hard that it gets white-hot, and things that hot give light. In air it would burn up at once.',
  now(s) {
    if (s.damage) return 'The filament has burnt through. That is how every bulb of this kind ends.';
    if (!s.on) return OFF;
    const hot = (s.r.kelvin ?? 300) - 273;
    if ((s.r.glow ?? 0) > 0.02)
      return `The filament is at about ${Math.round(hot / 10) * 10} °C. Most of that is lost as heat: only a few per cent turns into light.`;
    if (hot > 60) return `The filament is at ${degrees(hot)}: hot, but not hot enough to be seen.`;
    return `The filament is cold, and cold it has only ${ohmsText(s.r.ohms ?? 0)}. So there is a rush of current whenever it is switched on.`;
  },
  sum(s) {
    const law = ohm(s, 'a', 'b', s.r.ohms ?? 0);
    const times = Math.round(((s.r.kelvin ?? 0) / T_ROOM) ** 1.2);
    return law && times > 1 ? `${law}. That hot, it has ${times} times the ohms it has when it is cold` : law;
  },
  signs: ['electron', 'photon'],
  draw(p, s) {
    const g = s.damage ? 0 : clamp(s.r.glow ?? 0);
    const [cx, cy, r] = [80, 38, 32];
    p.shine(cx, cy, 30 + 44 * g, g > 0.5 ? AMBER : COPPER, g > 0 ? 0.15 + 0.6 * g : 0);
    p.ring(cx, cy, r, r, SKY, 0.08);
    p.ring(cx, cy, r, 1, s.damage ? STEEL : FOG);
    if (s.damage) p.ring(cx, cy, r - 1, 12, SLATE, 0.6);
    p.rect(66, 66, 28, 4, FOG);
    p.metal(64, 70, 32, 18, STEEL);
    for (let y = 73; y < H; y += 4) p.rect(64, y, 32, 1, FOG);
    // Up on one side, through the coil, and down on the other.
    const coil = Array.from({ length: 15 }, (_, k): Pt => [
      59 + k * 3,
      k === 0 || k === 14 ? 34 : k % 2 ? 41 : 27,
    ]);
    p.line(59, 34, 70, 70, FOG, 2);
    p.line(101, 34, 89, 70, FOG, 2);
    coil.slice(1).forEach(([x, y], k) => {
      if (!s.damage || x <= 74 || x >= 88) p.line(...coil[k]!, x, y, ember(g), 2);
    });
    p.wire(way(0, 79, 64, 79), s.hue('a'));
    p.wire(way(96, 79, W, 79), s.hue('b'));
    if (!s.damage) {
      const path = [...way(0, 79, 70, 79, 70, 70), ...coil, ...way(90, 70, 90, 79, W, 79)];
      p.stream('through', path, s.i('a'), { gap: 11, wobble: 0 });
      for (let k = 0; k < Math.round(12 * g); k++) {
        const pace = p.m.clock * 0.8 + noise(k, 3);
        const t = part1(pace);
        const angle = noise(k + 13 * Math.floor(pace), 8) * 6.28;
        const d = 12 + t * 58;
        const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
        p.photon(cx + dx * d, 34 + dy * d, dx, dy, AMBER, 1 - t);
      }
    }
    p.volts('a', 2, 66);
    p.volts('b', W - 2, 66, 'right');
    if (!s.on) return;
    p.amps(s.i('a'), 2, 2, { align: 'left' });
    const hot = Math.round(((s.r.kelvin ?? 300) - 273) / 10) * 10;
    p.say(degrees(hot), W - 2, 2, g > 0.02 ? AMBER : FOG, 'right');
  },
};

export const METALS: Record<string, CloseUp> = { resistor, pot, ldr, ntc, fuse, bulb };
