/** Things that hold on to something: charge between two plates, a field round a coil, chemistry. */
import { formatSI, type Props } from '../../engine';
import { BATTERIES, SOLAR } from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { num } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { luxText, ohmsText } from './metals';
import {
  clamp,
  every,
  mix,
  noise,
  OFF,
  pace,
  part1,
  still,
  W,
  way,
  type CloseUp,
  type Inside,
  type Pen,
} from './stage';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, COPPER, BRICK, SKY, BROWN, PATINA } = SLOT;

// ------------------------------------------------------------------ capacitors

/** The charge of one electron (C), exact since 2019. */
const ELECTRON = 1.602176634e-19;

/** A great many of something, in words: "5.6 million million". */
export function many(n: number): string {
  if (n < 1000) return String(Math.round(n));
  const [size, name] =
    n >= 1e12
      ? [1e12, 'million million']
      : n >= 1e9
        ? [1e9, 'thousand million']
        : n >= 1e6
          ? [1e6, 'million']
          : [1e3, 'thousand'];
  const digits = Number((n / size).toPrecision(2));
  return `${digits.toLocaleString('en-GB', { maximumFractionDigits: 1 })} ${name}`;
}

/** Whether something is being put into it (above 0) or taken out (below 0) right now. */
function filling(s: Inside, a: string, b: string): number {
  const [volts, amps] = [s.v(a) - s.v(b), s.i(a)];
  return still(amps) ? 0 : Math.sign(volts * amps) || 1;
}

function chargeSum(s: Inside, a: string, b: string): string {
  const farads = num(s.part.props.farads, 1e-7);
  const volts = Math.abs(s.v(a) - s.v(b));
  if (s.damage || s.busy || volts < 1e-3) return '';
  const charge = farads * volts;
  return `Q = C × V: ${formatSI(farads, 'F')} × ${voltsText(volts)} = ${formatSI(charge, 'C')}. That is ${many(charge / ELECTRON)} electrons too many on one side, and missing on the other`;
}

/** What a capacitor is up to, whichever way it is made. */
function chargeTale(s: Inside, a: string, b: string): string {
  if (!s.on) return 'The power is off, and both sides are the same.';
  if (s.busy)
    return 'It fills and empties many times a second. Not one electron gets across, and yet they go back and forth in both wires.';
  const volts = s.v(a) - s.v(b);
  const flow = filling(s, a, b);
  if (flow > 0)
    return 'It is filling: electrons crowd together on one side and leave the other. Not one of them gets across.';
  if (flow < 0) return 'It is emptying: the crowd goes home the long way round, through the circuit.';
  if (Math.abs(volts) < 0.01) return 'Both sides are the same, so there is nothing in it.';
  return `It is full, at ${voltsText(Math.abs(volts))}: the crowd pushes back as hard as the circuit pushes, so nothing flows any more.`;
}

/** How full a capacitor is (0 to 1, compared with the highest voltage around), and its voltage. */
function across(p: Pen, a: string, b: string): [share: number, volts: number] {
  const { s } = p;
  if (!s.on) return [0, 0];
  let volts = s.v(a) - s.v(b);
  if (s.busy) {
    // Too quick to follow: show it slowed down.
    const [la, ha] = s.swing(a) ?? [s.v(a), s.v(a)];
    const [lb, hb] = s.swing(b) ?? [s.v(b), s.v(b)];
    volts += (Math.max(ha - la, hb - lb) / 2) * Math.sin(p.m.clock * 3);
  }
  return [clamp(Math.abs(volts) / s.vmax), volts];
}

const capacitor: CloseUp = {
  title: 'Two plates that never touch',
  about:
    'Between the plates is a ceramic that lets no electrons through. Its own charges can turn, though, and hold on to the ones that gather on the plates, so many more fit. (A real one has many thin layers.)',
  now: (s) =>
    s.damage
      ? 'Too many volts have torn a hole through the ceramic, and now current runs straight across.'
      : chargeTale(s, 'a', 'b'),
  sum: (s) => chargeSum(s, 'a', 'b'),
  signs: ['electron', 'plus', 'insulator'],
  draw(p, s) {
    const y = 48;
    const amps = s.i('a');
    const [size, volts] = across(p, 'a', 'b');
    const share = p.m.ease('share', s.damage ? 0 : size);
    const left = volts >= 0;
    p.wire(way(0, y, 52, y), s.hue('a'));
    p.wire(way(108, y, W, y), s.hue('b'));
    p.rect(60, 16, 40, 64, INK);
    p.rect(60, 16, 40, 64, PATINA, 0.25);
    // The pull from one plate to the other, and the charges of the ceramic that turn towards it.
    for (let row = 0; row < 8; row++) {
      for (let x = 62; x < 99; x += 4) p.rect(x, 20 + row * 8, 2, 1, FOG, 0.6 * share);
      for (let col = 0; col < 3; col++) {
        const loose = (noise(row, col + 3) - 0.5) * Math.PI * 2;
        const shake = 0.25 * Math.sin(p.m.clock * 4 + row * 3 + col * 5);
        const angle = (left ? 0 : Math.PI) + (loose + shake) * (1 - Math.min(1, 1.6 * share));
        const [cx, cy] = [68 + col * 12, 20 + row * 8];
        const [dx, dy] = [Math.cos(angle) * 2.4, Math.sin(angle) * 2.4];
        p.line(cx - dx, cy - dy, cx + dx, cy + dy, SLATE, 2);
        // The minus end turns towards the plate that lacks electrons.
        p.rect(Math.round(cx - dx) - 1, Math.round(cy - dy) - 1, 3, 3, SKY);
        p.rect(Math.round(cx + dx) - 1, Math.round(cy + dy) - 1, 3, 3, BRICK);
      }
    }
    p.metal(48, 14, 12, 68);
    p.metal(100, 14, 12, 68);
    if (s.damage) {
      p.ring(80, y, 9, 9, SLATE);
      p.rect(58, y - 5, 44, 11, SLATE);
      p.rect(58, y - 4, 44, 9, VOID);
      p.stream('through', way(0, y, W, y), amps);
      p.header('a', 'b');
      return;
    }
    p.stream('a', way(0, y, 54, y), amps);
    p.stream('b', way(106, y, W, y), amps);
    // The crowd on one plate, and what is missing on the other.
    const n = Math.round(15 * share);
    for (let k = 0; k < n; k++) {
      const at = 18 + ((k * 0.618) % 1) * 60;
      p.sign(left ? 57 : 103, at, true);
      p.electron(left ? 104 : 56, at + 0.6 * Math.sin(p.m.clock * 3 + k));
    }
    p.header('a', 'b');
  },
};

const electrolytic: CloseUp = {
  title: 'Foil, a skin of oxide, and wet paper',
  about:
    'One side is aluminium foil, etched full of pits so that it has a lot of surface. What keeps the charges apart is the oxide on it, a thousand times thinner than a hair. The other side is the wet paper that fits into every pit.',
  now(s) {
    if (s.damage) return 'The liquid boiled and burst through the vent on top. What is left has dried out.';
    if (s.on && s.v('+') - s.v('-') < -0.3)
      return 'It is the wrong way round! That eats away the oxide, current leaks through and makes gas. Soon it will burst.';
    return chargeTale(s, '+', '-');
  },
  sum: (s) => chargeSum(s, '+', '-'),
  signs: ['electron', 'plus', 'minus', 'insulator'],
  draw(p, s) {
    const y = 48;
    const amps = s.i('+');
    const [size, volts] = across(p, '+', '-');
    const wrong = s.damage ? 0 : clamp((-volts - 0.2) / 2);
    const share = p.m.ease('share', s.damage || volts < 0 ? 0 : size);
    p.wire(way(0, y, 24, y), s.hue('+'));
    p.wire(way(136, y, W, y), s.hue('-'));
    // Wet paper, with its fibres.
    p.rect(36, 14, 92, 68, INK);
    p.rect(36, 14, 92, 68, s.damage ? SLATE : BROWN, s.damage ? 0.5 : 0.6);
    for (let k = 0; k < 34; k++) {
      const [x, at] = [66 + noise(k, 1) * 52, 17 + noise(k, 2) * 62];
      p.line(x, at, x + 5 + 5 * noise(k, 3), at + 6 * (noise(k, 4) - 0.5), s.damage ? STEEL : COPPER, 1, 0.4);
    }
    // The foil with its pits, and the oxide that follows them.
    p.metal(22, 14, 16, 68);
    for (let k = 0; k < 6; k++) {
      const [top, far] = [18 + k * 11, 58 + Math.round(6 * noise(k, 6))];
      p.rect(38, top, far - 38, 5, FOG);
      p.rect(38, top - 1, far - 37, 1, PATINA, 1 - wrong * 0.8);
      p.rect(38, top + 5, far - 37, 1, PATINA, 1 - wrong * 0.8);
      p.rect(far, top - 1, 1, 7, PATINA, 1 - wrong * 0.8);
      if (k < 5) p.rect(38, top + 5, 1, 6, PATINA, 1 - wrong * 0.8);
      // Missing electrons in the foil, and ions that wait right on the other side of the oxide.
      for (let j = 0; j < Math.round(share * 3.4); j++) {
        p.sign(42 + j * 6, top + 2, true);
        p.sign(42 + j * 6, top + 8, false);
      }
    }
    p.metal(126, 14, 12, 68);
    p.rect(126, y - 2, 12, 5, INK);
    if (s.damage) {
      // Burst at the top.
      for (let x = 70; x < 104; x++) {
        const deep = 10 + 6 * noise(x, 1);
        p.rect(x, 10, 1, deep, VOID);
        p.rect(x, 10 + deep, 1, 1, STEEL);
      }
      p.header('+', '-');
      return;
    }
    // Ions carry the charge through the liquid.
    for (let k = 0; k < 10; k++) {
      const plus = k % 2 === 0;
      const far = p.m.move(`ion ${k}`, (plus ? 0.5 : -0.5) * pace(amps));
      const x = 68 + part1(far / 52 + noise(k, 5)) * 52;
      p.ion(x, 20 + (k * 6.1 + 2 * Math.sin(p.m.clock * 1.5 + k)), plus);
    }
    for (let k = 0; k < Math.round(wrong * 14); k++) {
      const t = part1(p.m.clock * 0.5 + noise(k, 8));
      p.ring(Math.round(62 + noise(k, 9) * 22), Math.round(80 - t * 64), 1 + (k % 3), 1, BONE, 1 - t * 0.6);
    }
    p.stream('a', way(0, y, 38, y), amps);
    p.stream('b', way(126, y, W, y), amps);
    p.header('+', '-');
  },
};

// ------------------------------------------------------------------ inductor

const TURNS = 9;
const COIL = { x: 36, top: 30, bottom: 62, step: 10 };

/** What a coil's field is doing: power that goes into it (above 0) or comes out (W). */
export const intoField = (s: Inside, a: string, b: string): number => {
  const all = (s.v(a) - s.v(b)) * s.i(a);
  return Math.abs(all - s.watts) < 0.03 * Math.max(Math.abs(all), s.watts) ? 0 : all - s.watts;
};

/** How strong a coil's field looks for a current: 0.1 mA next to nothing, 0.3 A as strong as it gets. */
export const fieldOf = (amps: number): number =>
  clamp(Math.log10(Math.max(1e-9, Math.abs(amps)) / 1e-4) / 3.5);

const inductor: CloseUp = {
  title: 'A wire, round and round a core of iron powder',
  about:
    'Every turn adds its bit to the magnetic field, and the core gathers it. A field is energy, so it can neither appear nor vanish at once. That is why the current through a coil never jumps.',
  now(s) {
    if (s.damage) return 'It got so hot that the varnish on the wire burnt and the wire broke.';
    if (!s.on) return OFF;
    const amps = s.i('a');
    if (s.busy)
      return 'The current keeps changing, so the field keeps growing and shrinking, and all that time it pushes back.';
    if (still(amps)) return 'No current, so there is no field.';
    const into = intoField(s, 'a', 'b');
    if (into > 1e-9)
      return `The current is growing. Building up the field takes a push: ${voltsText(Math.abs(s.v('a') - s.v('b')))} at the moment.`;
    if (into < -1e-9)
      return 'The current is getting less. The field gives back what is in it, and pushes the current on.';
    return 'The current is steady and so is the field, and the coil is only a long piece of wire.';
  },
  sum(s) {
    const [l, amps] = [num(s.part.props.henries, 1e-3), s.i('a')];
    if (s.damage || still(amps) || s.busy) return '';
    return `½ × L × I²: ½ × ${formatSI(l, 'H')} × (${ampsText(amps)})² = ${formatSI(0.5 * l * amps * amps, 'J')} in the field`;
  },
  signs: ['electron', 'field'],
  draw(p, s) {
    const amps = s.damage ? 0 : s.i('a');
    const field = fieldOf(amps);
    const mid = (COIL.top + COIL.bottom) / 2;
    // The field: loops that all go through the core.
    for (const [rx, ry, k] of [
      [62, 24, 0],
      [70, 32, 1],
      [77, 39, 2],
    ] as const) {
      const shown = clamp(field * 3 - k * 0.7);
      const n = 44 + 8 * k;
      for (let j = 0; j < n; j++) {
        const angle = (j / n) * Math.PI * 2;
        p.rect(
          Math.round(80 + rx * Math.cos(angle)),
          Math.round(mid + ry * Math.sin(angle)),
          2,
          1,
          PATINA,
          shown,
        );
      }
      // Current that goes up the front of the turns makes a field that goes left in the core, and
      // back to the right outside (the right hand rule).
      if (shown > 0.2)
        for (const at of [mid - ry, mid + ry])
          for (let q = 0; q < 3; q++)
            p.rect(80 - Math.sign(amps) * q, Math.round(at) - q, 1, 2 * q + 1, PATINA, shown);
    }
    // The back of the turns, the core, and the front of the turns.
    const x = (k: number): number => COIL.x + k * COIL.step;
    for (let k = 0; k < TURNS - 1; k++) p.line(x(k) + 6, COIL.top, x(k + 1), COIL.bottom, BROWN, 3);
    p.rect(26, mid - 9, 108, 19, STEEL);
    p.rect(27, mid - 8, 106, 17, SLATE);
    p.rect(27, mid - 8, 106, 17, PATINA, 0.35 * field);
    for (let k = 0; k < 60; k++) p.rect(29 + noise(k, 1) * 102, mid - 7 + noise(k, 2) * 15, 1, 1, STEEL);
    const first = x(0);
    const last = x(TURNS - 1) + 6;
    p.wire(way(0, 78, first, 78, first, COIL.bottom), s.hue('a'));
    p.wire(way(last, COIL.top, last, 14, W, 14), s.hue('b'));
    for (let k = 0; k < TURNS; k++) {
      if (s.damage && k === 4) continue;
      p.line(x(k), COIL.bottom, x(k) + 6, COIL.top, VOID, 6);
      p.line(x(k), COIL.bottom, x(k) + 6, COIL.top, COPPER, 4);
    }
    // Electrons go round and round, and are seen only on the front.
    const round = [...way(0, 78, first, 78, first, COIL.bottom)];
    for (let k = 0; k < TURNS; k++) {
      round.push(...way(x(k) + 6, COIL.top));
      if (k < TURNS - 1) round.push(...way(x(k + 1), COIL.bottom));
    }
    round.push(...way(last, 14, W, 14));
    const front = Math.hypot(6, COIL.bottom - COIL.top);
    const back = Math.hypot(COIL.step - 6, COIL.bottom - COIL.top);
    const start = first + 78 - COIL.bottom;
    const moved = p.m.move('round', -pace(amps));
    for (const [ex, ey, along] of every(round, 11, moved)) {
      const inside = along - start;
      const hidden = inside > 0 && inside < TURNS * (front + back) - back && inside % (front + back) > front;
      if (!hidden && !s.damage) p.electron(ex, ey + 1);
    }
    p.volts('a', 2, 68);
    p.volts('b', W - 2, 4, 'right');
    p.amps(s.i('a'), 2, 2, { align: 'left' });
  },
};

// ------------------------------------------------------------------ battery

/** What a battery is made of: how many cells in a row, and which kind. */
const cellsOf = (props: Props): { cells: number; lithium: boolean } => {
  const lithium = props.kind === 'coin';
  const volts = BATTERIES[String(props.kind)]?.volts ?? 9;
  return { cells: lithium ? 1 : Math.round(volts / 1.5), lithium };
};

const battery: CloseUp = {
  title: (s) =>
    cellsOf(s.part.props).lithium
      ? 'Lithium that would rather be somewhere else'
      : 'Zinc that would rather be something else',
  about(s) {
    const { cells, lithium } = cellsOf(s.part.props);
    if (lithium)
      return 'On the − side is lithium metal, which gives away its electrons very easily. What is left of it, lithium ions, moves through the separator into the manganese dioxide on the + side, and the electrons want to follow.';
    const cell =
      'The zinc on the − side gives away electrons as it turns into zinc oxide, and the manganese dioxide on the + side takes them in. The separator between them lets ions through, but no electrons.';
    return cells > 1 ? `This is one of its ${cells} cells, one after the other. ${cell}` : cell;
  },
  now(s) {
    const full = Math.round(clamp(s.r.soc ?? num(s.part.props.charge, 1)) * 100);
    const { lithium } = cellsOf(s.part.props);
    if (!s.on) return `The power is off, so the chemistry waits. It is ${full} % full.`;
    const out = -s.i('+');
    if (full < 5) return `It is flat: nearly all of the ${lithium ? 'lithium' : 'zinc'} is used up.`;
    if (out < -1e-4)
      return "Something pushes current into it backwards. This kind isn't made to be charged: it gets hot, and can leak or burst.";
    if (still(out)) return `Nothing takes current from it, so the chemistry waits. It is ${full} % full.`;
    return `${lithium ? 'Lithium ions' : 'Ions'} carry the charge across inside. The electrons can't go that way, so they take the long way round, through your circuit. It is ${full} % full.`;
  },
  sum(s) {
    const { emf, ohms } = s.r;
    const out = -s.i('+');
    if (emf === undefined || ohms === undefined || out < 1e-5) return '';
    return `Getting through the battery itself costs a little: ${formatSI(emf, 'V')} − ${ampsText(out)} × ${ohmsText(ohms)} = ${voltsText(s.v('+') - s.v('-'))} at its ends`;
  },
  signs: ['electron', 'plus', 'minus'],
  draw(p, s) {
    const { cells, lithium } = cellsOf(s.part.props);
    const y = 42;
    const amps = s.i('+');
    const used = 1 - clamp(s.r.soc ?? num(s.part.props.charge, 1));
    const [top, high] = [14, 56];
    p.wire(way(0, y, 20, y), s.hue('+'));
    p.wire(way(140, y, W, y), s.hue('-'));
    p.metal(18, top - 3, 124, high + 6, STEEL);
    p.rect(22, top, 116, high, INK);
    // + side: manganese dioxide, which gets brown as it takes in electrons.
    p.rect(22, top, 46, high, VOID);
    p.rect(22, top, 46, high, BROWN, 0.25 + 0.5 * used);
    for (let k = 0; k < 60; k++)
      p.rect(
        24 + noise(k, 1) * 42,
        top + 2 + noise(k, 2) * (high - 4),
        2,
        1,
        noise(k, 3) < used ? BROWN : STEEL,
      );
    for (let k = 0; k < high; k += 4) p.rect(70, top + k, 3, 3, BONE);
    // − side: grains of zinc (or solid lithium), less and less of it.
    if (lithium) {
      p.rect(76, top, 62, high, STEEL, 0.4);
      const left = Math.round(8 + 34 * (1 - used));
      p.metal(138 - left, top, left, high);
    } else {
      p.rect(76, top, 50, high, SKY, 0.14);
      for (let k = 0; k < 46; k++) {
        const [x, at] = [78 + noise(k, 4) * 44, top + 2 + noise(k, 5) * (high - 7)];
        const spent = noise(k, 6) < used;
        p.ring(Math.round(x), Math.round(at) + 1, 2, 2, spent ? SLATE : FOG);
        if (!spent) p.rect(Math.round(x) - 1, Math.round(at), 1, 1, BONE);
      }
      p.metal(126, y - 3, 14, 7, COPPER);
    }
    // Ions cross inside: hydroxide towards the zinc, or lithium away from its metal.
    for (let k = 0; k < 7; k++) {
      const far = p.m.move(`ion ${k}`, (lithium ? 0.6 : -0.6) * pace(amps));
      const t = part1(far / 74 + (k + noise(k, 7) * 0.6) / 7);
      p.ion(36 + t * 74, top + 5 + ((k * 23) % (high - 9)), lithium);
    }
    p.stream('a', way(0, y, 24, y), amps);
    p.stream('b', way(lithium ? 134 : 122, y, W, y), amps);
    p.header('+', '-');
    p.say(lithium ? 'MnO2' : 'MnO2', 44, 78, FOG, 'center');
    p.say(lithium ? 'lithium' : 'zinc', 106, 78, FOG, 'center');
    // All of its cells.
    if (cells > 1)
      for (let k = 0; k < cells; k++) p.block(W - 3 - (cells - k) * 5, 80, 3, 4, k === 0 ? AMBER : SLATE);
  },
};

// ------------------------------------------------------------------ solar panel

const solar: CloseUp = {
  title: 'Two layers of silicon that catch light',
  about:
    'The thin layer on top has electrons to spare, the one below has gaps for them. Where the two meet there is a field that sweeps electrons up and gaps (holes) down. A panel is a row of these: twelve in this one.',
  now(s) {
    if (s.damage) return 'It has burnt through.';
    const lux = num(s.part.props.lux, 100_000);
    if (lux < 1) return 'It is dark, so there is nothing to catch.';
    if (!s.on)
      return 'Light knocks electrons loose all the time, but there is nowhere to go: the power is off.';
    const out = -s.i('+');
    if (out < -1e-4) return 'Something pushes current into it backwards. It needs a diode to keep that out.';
    const tale = 'Bits of light knock electrons loose, and the field sorts them: electrons up, holes down.';
    return still(out)
      ? `${tale} Nothing takes them away, so they fall back.`
      : `${tale} To meet again they go round through the circuit: ${ampsText(out)}.`;
  },
  sum(s) {
    const lux = num(s.part.props.lux, 100_000);
    if (s.damage || !s.on || lux < 1) return '';
    return `${luxText(lux)} is enough for ${ampsText((SOLAR.isc * lux) / 100_000)} at most. Each of the ${SOLAR.cells} cells adds about ${voltsText(Math.max(0, s.v('+') - s.v('-')) / SOLAR.cells)}`;
  },
  signs: ['photon', 'electron', 'hole', 'plus'],
  draw(p, s) {
    const lux = num(s.part.props.lux, 100_000);
    const bright = s.damage ? 0 : clamp(Math.log10(1 + lux) / 5);
    const amps = s.i('+');
    p.shine(40, -8, 60, AMBER, 0.5 * bright);
    p.wire(way(136, 27, W, 27), s.hue('-'));
    p.wire(way(0, 78, 24, 78), s.hue('+'));
    p.layer(22, 30, 116, 13, 'n');
    p.layer(22, 43, 116, 10, '');
    p.layer(22, 53, 116, 22, 'p');
    for (let x = 28; x < 136; x += 9) {
      p.sign(x, 45, true);
      p.sign(x + 4, 50, false);
    }
    for (const x of [30, 66, 102]) p.metal(x, 25, 6, 5);
    p.metal(130, 25, 8, 5);
    p.metal(22, 75, 116, 6);
    const n = Math.round(9 * bright);
    for (let k = 0; k < n; k++) {
      const beat = p.m.clock * 0.55 + noise(k, 9);
      const t = part1(beat);
      const x = 40 + noise(k + Math.floor(beat) * 19, 4) * 88;
      if (t < 0.4) {
        const far = t / 0.4;
        p.photon(x - 14 * (1 - far), 4 + 43 * far, 0.32, 1, AMBER);
      } else {
        // An electron and the gap it leaves, each its own way.
        const far = (t - 0.4) / 0.6;
        p.electron(x + 2, mix(47, 33, Math.min(1, far * 1.4)));
        p.hole(x - 3, mix(49, 70, far));
      }
    }
    if (!s.damage) {
      p.stream('n', way(130, 27, W, 27), amps);
      p.stream('p', way(0, 78, 30, 78), amps);
    }
    p.volts('+', 2, 66);
    p.volts('-', W - 2, 14, 'right');
    p.amps(-amps, 2, 2, { forward: 'left', align: 'left' });
  },
};

export const STORES: Record<string, CloseUp> = { capacitor, electrolytic, inductor, battery, solar };
