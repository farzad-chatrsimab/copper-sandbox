/** Parts in which a little of something decides over a lot of current. */
import { formatSI, type Props } from '../../engine';
import { BJTS, MOSFETS, PHOTO, type MosfetModel } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { num } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { luxText, ohmsText } from './metals';
import { clamp, H, noise, OFF, pace, part1, W, way, type CloseUp, type Inside, type Pen } from './stage';

const { VOID, SLATE, STEEL, FOG, BONE, AMBER, BRICK, SKY, PATINA } = SLOT;

/** Less than this doesn't count as on (A). */
const FLOWS = 1e-6;

const melted = (p: Pen, x: number, y: number, r: number): void => {
  p.ring(x, y, r, r, SLATE);
  p.ring(x, y, r - 3, r - 3, STEEL);
  p.ring(x - 4, y - 5, Math.round(r / 3), Math.round(r / 3), FOG, 0.5);
};

// ------------------------------------------------------------------ bipolar transistors

/** The three layers: emitter, a thin base, collector. */
const E = { x: 24, w: 40 };
const B = { x: 64, w: 18 };
const C = { x: 82, w: 54 };
const LAYER = { y: 18, h: 40 };

interface Sandwich {
  /** Holes do the work (PNP) instead of electrons. */
  holes: boolean;
  /** How far the base is towards letting them out of the emitter (V). */
  vbe: number;
  /** From collector to emitter, the way round it is meant to be (V). */
  vce: number;
  /** What goes through, and what goes into the base (A). */
  ic: number;
  ib: number;
}

function sandwich(p: Pen, t: Sandwich): void {
  const { y, h } = LAYER;
  const [major, minor] = t.holes ? (['p', 'n'] as const) : (['n', 'p'] as const);
  p.layer(E.x, y, E.w, h, major);
  p.layer(B.x, y, B.w, h, minor);
  p.layer(C.x, y, C.w, h, major);
  // The empty zones at both sides of the base. The one at the collector reaches far into it.
  const at = (key: string, volts: number, k: number, most: number): number =>
    Math.round(p.m.ease(key, clamp(k * Math.sqrt(Math.max(0, 0.75 - volts) / 0.75), 1, most), 0.12));
  const near = at('zone e', t.vbe, 4, 6);
  const far = at('zone c', t.vbe - t.vce, 6, 28);
  p.rect(B.x - near, y, near + 3, h, VOID);
  p.rect(C.x - 3, y, far + 3, h, VOID);
  for (let row = 0; row < 4; row++) {
    const cy = y + 5 + row * 10;
    // Atoms that stay behind: in n-silicon they lack an electron, in p-silicon they have one too many.
    if (near > 3) p.sign(B.x - 3, cy, !t.holes, 0.9);
    for (let x = C.x + 4; x < C.x + far; x += 6) p.sign(x, cy, !t.holes, 0.9);
  }
  const speed = 0.8 * pace(t.ic);
  const box = (x0: number, x1: number) => ({ x: x0, y, w: x1 - x0, h });
  p.crowd('emitter', box(E.x, B.x - near), { hole: t.holes, speed });
  p.crowd('collector', box(C.x + far, C.x + C.w), { hole: t.holes, speed });
  p.crowd('base', box(B.x + 3, C.x - 2), { hole: !t.holes, gap: 13 });
  if (Math.abs(t.ic) <= FLOWS) return;
  // Across the base, and down the slope into the collector.
  p.crowd('across', box(B.x - near, C.x + far), { hole: t.holes, speed: 1.5 * speed, gap: 15 });
  const beat = p.m.clock * 0.9;
  if (t.ib > FLOWS && part1(beat) < 0.5)
    p.ring(
      B.x + 10,
      y + 5 + Math.round(noise(Math.floor(beat), 4) * 30),
      1 + Math.round(part1(beat) * 6),
      1,
      BONE,
    );
}

/** The leads of emitter and collector, with whatever is in them. */
function ends(p: Pen, e: string, c: string): void {
  const y = LAYER.y + LAYER.h / 2;
  p.wire(way(0, y, 18, y), p.s.hue(e));
  p.wire(way(142, y, W, y), p.s.hue(c));
  p.metal(16, LAYER.y - 2, 9, LAYER.h + 4);
  p.metal(135, LAYER.y - 2, 9, LAYER.h + 4);
}

interface Bjt extends Sandwich {
  gain: number;
}

/** A transistor's numbers, the right way round for either kind. */
function bjtOf(s: Inside): Bjt {
  const holes = s.part.type === 'pnp';
  const pol = holes ? -1 : 1;
  return {
    holes,
    vbe: pol * (s.v('B') - s.v('E')),
    vce: pol * (s.v('C') - s.v('E')),
    ic: pol * s.i('C'),
    ib: pol * s.i('B'),
    gain: BJTS[String(s.part.props.model)]?.bf ?? 150,
  };
}

const bjt = (holes: boolean): CloseUp => {
  const them = holes ? 'holes' : 'electrons';
  return {
    title: 'A sandwich with a very thin filling',
    about: `Emitter and collector are both full of ${them}, but the base between them is of the other kind and keeps them apart. A small current into the base opens the way, and a much bigger one gets across.${
      holes ? ' In a PNP everything is the other way round: the base has to be lower than the emitter.' : ''
    }`,
    now(s) {
      if (s.damage)
        return 'It got so hot that it melted. The three layers have run together, and the base has nothing left to say.';
      if (!s.on) return OFF;
      if (s.busy) return 'It opens and closes many times a second, too quickly to follow.';
      const t = bjtOf(s);
      const [side, way] = holes ? ['below', 'above'] : ['above', 'below'];
      if (t.ic < -1e-5)
        return 'It is the wrong way round: emitter and collector have swapped places. Like this it hardly amplifies.';
      if (t.ic <= FLOWS) {
        if (t.ib > 1e-5) return `The base is open, but nothing takes the ${them} away at the collector.`;
        const volts = Math.abs(t.vbe) < 0.005 ? 0 : t.vbe;
        return `The base is ${volts === 0 ? 'level with' : `${voltsText(Math.abs(volts))} ${volts > 0 ? side : way}`} the emitter. It has to be about 0.6 V ${side} it to let ${them} out, so they stay where they are.`;
      }
      if (t.vce < 0.35)
        return `It is fully on: more ${them} would cross than your circuit lets through, and only ${voltsText(Math.max(0, t.vce))} is left between collector and emitter.`;
      return `The base lets ${them} out of the emitter. It is so thin that nearly all of them shoot right through into the collector: for every one that gets stuck, about ${Math.round(t.ic / Math.max(t.ib, 1e-12))} get across.`;
    },
    sum(s) {
      const t = bjtOf(s);
      if (s.damage || s.busy || t.ic < 1e-5 || t.ib < 1e-9) return '';
      const times = Math.round(t.ic / t.ib);
      return t.vce < 0.35
        ? `${ampsText(t.ic)} ÷ ${ampsText(t.ib)} = ${times}. It could manage ${t.gain}, so there is plenty of base current to spare`
        : `Ic = β × Ib: ${times} × ${ampsText(t.ib)} = ${ampsText(t.ic)}`;
    },
    signs: ['electron', 'hole', 'plus', 'minus'],
    draw(p, s) {
      const t = s.on ? bjtOf(s) : { ...bjtOf(s), vbe: 0, vce: 0, ic: 0, ib: 0 };
      const foot = LAYER.y + LAYER.h;
      const mid = B.x + 9;
      ends(p, 'E', 'C');
      p.wire(way(mid, foot + 4, mid, H), s.hue('B'));
      p.metal(mid - 6, foot, 13, 5);
      if (s.damage) {
        const y = LAYER.y + LAYER.h / 2;
        p.layer(E.x, LAYER.y, E.w, LAYER.h, holes ? 'p' : 'n');
        p.layer(B.x, LAYER.y, B.w, LAYER.h, holes ? 'n' : 'p');
        p.layer(C.x, LAYER.y, C.w, LAYER.h, holes ? 'p' : 'n');
        melted(p, mid, y, 20);
        p.stream('all', way(0, y, W, y), s.i('E'));
      } else {
        sandwich(p, t);
        const y = LAYER.y + LAYER.h / 2;
        p.stream('e', way(0, y, 24, y), s.i('E'));
        p.stream('c', way(136, y, W, y), -s.i('C'));
      }
      p.stream('b', way(mid, H, mid, foot + 2), s.i('B'));
      p.header('E', 'C');
      p.say('emitter', E.x + 2, foot + 5, holes ? BRICK : SKY);
      p.say('collector', C.x + C.w - 2, foot + 5, holes ? BRICK : SKY, 'right');
      p.say('base', mid + 7, foot + 15, holes ? SKY : BRICK);
      p.volts('B', mid + 7, H - 7);
      p.amps(s.i('B'), mid - 7, H - 7, { forward: 'up', align: 'right' });
    },
  };
};

const phototransistor: CloseUp = {
  title: 'A transistor with a window',
  about:
    'It is made like an NPN transistor, only the base has no leg. Light that lands in the middle knocks electrons loose there, and that opens the way for many more from the emitter.',
  now(s) {
    if (s.damage) return 'It has burnt through.';
    const lux = num(s.part.props.lux, 300);
    if (!s.on) return OFF;
    const amps = s.i('C');
    if (amps < -FLOWS) return 'It is the wrong way round, and lets hardly anything through.';
    if (lux < 1) return 'It is as good as dark, so the way stays shut.';
    if (amps < FLOWS) return 'The light has opened the way, but nothing pulls electrons through.';
    const most = s.r.most ?? 0;
    return amps > 0.9 * most
      ? `Light keeps the way open. At ${luxText(lux)} it lets ${ampsText(amps)} through, however hard you pull.`
      : `Light has opened the way further than your circuit needs: up to ${ampsText(most)} could get through.`;
  },
  sum(s) {
    const lux = num(s.part.props.lux, 300);
    const most = PHOTO.perLux * lux;
    if (s.damage || lux < 1 || most > PHOTO.most) return '';
    return `${luxText(lux)} × ${formatSI(PHOTO.perLux, 'A')} for every lux = ${ampsText(most)}, and a little more with more volts`;
  },
  signs: ['photon', 'electron', 'hole'],
  draw(p, s) {
    const lux = num(s.part.props.lux, 300);
    const bright = s.damage ? 0 : clamp(Math.log10(1 + lux) / 5);
    const amps = s.damage ? 0 : s.i('C');
    const y = LAYER.y + LAYER.h / 2 + 14;
    p.shine(96, 0, 44, AMBER, 0.4 * bright);
    // (The same layers as any transistor, a little lower.)
    p.lower(14, () => {
      ends(p, 'E', 'C');
      sandwich(p, {
        holes: false,
        vbe: amps > FLOWS ? 0.7 : 0,
        vce: s.on ? s.v('C') - s.v('E') : 0,
        ic: amps,
        ib: amps > FLOWS ? 1 : 0,
      });
      if (s.damage) melted(p, 80, LAYER.y + 20, 18);
    });
    p.stream('e', way(0, y, 24, y), s.i('E'));
    p.stream('c', way(136, y, W, y), -s.i('C'));
    for (let k = 0; k < Math.round(8 * bright); k++) {
      const beat = p.m.clock * 0.8 + noise(k, 9);
      const t = part1(beat);
      const x = 78 + noise(k + Math.floor(beat) * 17, 4) * 22;
      if (t < 0.7) p.photon(x - 10 * (1 - t / 0.7), 8 + 40 * (t / 0.7), 0.28, 1, AMBER);
      else p.ring(Math.round(x), 48, 1 + Math.round((t - 0.7) * 12), 1, BONE, (1 - t) / 0.3);
    }
    p.header('E', 'C');
    p.say('emitter', E.x + 2, H - 11, SKY);
    p.say('collector', C.x + C.w - 2, H - 11, SKY, 'right');
  },
};

// ------------------------------------------------------------------ MOSFETs

interface Fet {
  m: MosfetModel;
  /** Holes do the work (P-channel). */
  holes: boolean;
  vgs: number;
  vds: number;
  id: number;
  /** How far the gate is past the threshold (V). */
  over: number;
}

const fetModel = (props: Props, type: string): MosfetModel =>
  MOSFETS[String(props.model)] ?? MOSFETS[type === 'pmos' ? 'BS250' : '2N7000']!;

function fetOf(s: Inside): Fet {
  const m = fetModel(s.part.props, s.part.type);
  const holes = m.polarity === 'p';
  const pol = holes ? -1 : 1;
  const vgs = s.on ? pol * (s.v('G') - s.v('S')) : 0;
  return {
    m,
    holes,
    vgs,
    vds: s.on ? pol * (s.v('D') - s.v('S')) : 0,
    id: pol * s.i('D'),
    over: vgs - m.vth,
  };
}

const fet = (holes: boolean): CloseUp => {
  const them = holes ? 'holes' : 'electrons';
  const side = holes ? 'below' : 'above';
  return {
    title: 'A bridge that is there only when it is called',
    about: `Source and drain are two islands full of ${them}, in silicon of the other kind. The gate lies on top, on a layer of glass a thousand times thinner than a hair. Its voltage pulls ${them} up under the glass until they bridge the gap.`,
    now(s) {
      if (s.damage === 'gate')
        return "A spark has gone through the glass under the gate. Now the gate leaks and can't pull any more, so there is no bridge.";
      if (s.damage)
        return 'It got so hot that it melted. Source and drain have run together, and the gate has nothing left to say.';
      if (!s.on) return OFF;
      if (s.busy) return 'The bridge comes and goes many times a second, too quickly to follow.';
      const t = fetOf(s);
      if (t.id < -1e-5 && t.vgs < t.m.vth)
        return 'Current goes through backwards, without a bridge. Between the body and the drain every MOSFET has a diode, and it conducts this way round.';
      if (!s.wired('G'))
        return `Nothing is connected to the gate, so it keeps whatever charge it happens to have. That is why a gate needs a resistor to ${holes ? '+' : '0 V'}.`;
      if (t.over <= 0.02) {
        const volts = Math.abs(t.vgs) < 0.005 ? 0 : t.vgs;
        const where =
          volts === 0
            ? 'level with'
            : `${voltsText(Math.abs(volts))} ${volts > 0 ? side : holes ? 'above' : 'below'}`;
        return `The gate is ${where} the source. It has to be about ${t.m.vth} V ${side} it before enough ${them} gather for a bridge.`;
      }
      if (Math.abs(t.id) < FLOWS) return `There is a bridge, but nothing pulls ${them} across it.`;
      return t.vds < t.over
        ? `The gate has pulled ${them} up under the glass, and they bridge the gap. No current goes into the gate for that: the pull goes through the glass.`
        : `There is a bridge, but near the drain it gets thin, because the voltage there works against the gate. So it lets only so much through.`;
    },
    sum(s) {
      const t = fetOf(s);
      if (s.damage || s.busy || t.id < 1e-6 || t.over <= 0.02) return '';
      if (t.vds < t.over)
        return `${voltsText(t.vds)} ÷ ${ampsText(t.id)} = ${ohmsText(t.vds / t.id)}: that is all the resistance the bridge has`;
      return `½ × K × (gate − threshold)²: ½ × ${t.m.k} × (${voltsText(t.vgs)} − ${t.m.vth} V)² = ${ampsText(0.5 * t.m.k * t.over ** 2)}, and a little more the higher the drain`;
    },
    signs: ['electron', 'hole', 'plus', 'minus', 'insulator'],
    draw(p, s) {
      const t = fetOf(s);
      const [isle, body] = holes ? (['p', 'n'] as const) : (['n', 'p'] as const);
      const hue = holes ? BRICK : SKY;
      const top = 50;
      p.wire(way(0, 38, 37, 38, 37, 46), s.hue('S'));
      p.wire(way(W, 38, 123, 38, 123, 46), s.hue('D'));
      p.wire(way(80, 0, 80, 34), s.hue('G'));
      p.layer(12, top, 136, 32, body);
      p.crowd('body', { x: 14, y: 68, w: 132, h: 13 }, { hole: !holes, gap: 16 });
      // Under the glass the body's own charges are pushed away first.
      const push = p.m.ease('push', s.damage ? 0 : clamp(t.vgs / t.m.vth), 0.1);
      const deep = Math.round(11 * push);
      p.rect(54, top, 52, deep, VOID);
      if (deep > 4) for (let x = 60; x < 104; x += 9) p.sign(x, top + deep - 3, holes, 0.9);
      for (const x of [20, 104]) {
        p.rect(x - 1, top, 38, 17, VOID);
        p.layer(x, top, 36, 15, isle);
      }
      // The bridge: thick for a strong pull, and thinner where the drain's voltage works against it.
      const thick = (over: number): number => (over <= 0 ? 0 : clamp(1.5 + 2.2 * over, 1.5, 7));
      const [a, b] = [
        p.m.ease('thick', s.damage ? 0 : thick(t.over), 0.1),
        p.m.ease('thin', s.damage ? 0 : thick(t.over - Math.max(0, t.vds)), 0.1),
      ];
      for (let x = 56; x < 104; x++) {
        const far = (x - 56) / 48;
        const high = Math.round(a + (b - a) * far * far);
        p.rect(x, top, 1, high, hue, 0.75);
      }
      p.rect(54, top - 6, 52, 6, VOID);
      p.rect(54, top - 6, 52, 6, PATINA, 0.45);
      p.metal(54, 34, 52, 10);
      for (const x of [28, 114]) p.metal(x, top - 5, 18, 5);
      const n = s.damage ? 0 : Math.round(clamp(Math.abs(t.vgs) / 10) * 8);
      for (let k = 0; k < n; k++) p.sign(60 + k * 6, 41, holes ? t.vgs < 0 : t.vgs > 0);
      if (s.damage === 'gate') {
        p.rect(75, 40, 8, 14, VOID);
        for (let k = 0; k < 9; k++) p.rect(76 + noise(k, 1) * 5, 41 + k, 2, 1, STEEL);
      }
      if (s.damage === 'short') melted(p, 80, top + 8, 18);
      const through =
        s.damage === 'short' || t.id >= -1e-5 || t.over > 0
          ? way(0, 38, 37, 38, 37, 54, 56, 52, 104, 52, 123, 54, 123, 38, W, 38)
          : way(0, 38, 37, 38, 37, 72, 123, 72, 123, 38, W, 38);
      p.stream('g', way(80, 0, 80, 33), -s.i('G'));
      const amps = s.i('S');
      if (Math.abs(amps) > FLOWS || !s.damage) {
        const kind = { plus: holes, wobble: 0.6 };
        // In the wires it is always electrons that move.
        p.stream('s', way(0, 38, 37, 38, 37, 46), amps);
        p.stream('d', way(123, 46, 123, 38, W, 38), -s.i('D'));
        if (Math.abs(amps) > FLOWS) p.stream('across', through.slice(2, -2), amps, kind);
        for (const [key, x] of [
          ['source', 21],
          ['drain', 105],
        ] as const)
          p.crowd(key, { x, y: top + 1, w: 34, h: 13 }, { hole: holes, gap: 12 });
      }
      p.volts('G', 86, 3, 'left', 'gate');
      p.volts('S', 2, 27, 'left', 'source');
      p.volts('D', W - 2, 27, 'right', 'drain');
      p.amps(s.i('D'), 2, 3, { forward: 'left', align: 'left' });
    },
  };
};

export const TRANSISTORS: Record<string, CloseUp> = {
  npn: bjt(false),
  pnp: bjt(true),
  phototransistor,
  nmos: fet(false),
  pmos: fet(true),
};
