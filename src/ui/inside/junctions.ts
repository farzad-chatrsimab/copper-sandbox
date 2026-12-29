/** Where two kinds of silicon meet: diodes, LEDs, and parts that are made of several of them. */
import { formatSI } from '../../engine';
import {
  arrayLeds,
  DIODES,
  ledBrightness,
  LEDS,
  SEGMENTS,
  type DiodeModel,
  type LedModel,
} from '../../engine/parts/models';
import { SLOT } from '../../styles/palette';
import { ampsText } from '../bench/live';
import { num } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { SEGMENT_BARS } from '../bench/sprites';
import { clamp, H, noise, OFF, part1, pace, W, way, type CloseUp, type Inside, type Pen } from './stage';

const { VOID, INK, SLATE, STEEL, FOG, BONE, AMBER, BRICK, SKY } = SLOT;

/** Less than this and it doesn't conduct (A). */
const CONDUCTS = 1e-6;

/** A piece of silicon with holes on the left and electrons on the right. */
export interface Junction {
  /** Tells it from others in the same picture. */
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The voltage that pushes the two sides together, and the current that comes of it. */
  volts: number;
  amps: number;
  /** What keeps them apart when there is no voltage at all (V). */
  built: number;
  /** The left side is metal, which has electrons as well. */
  metal?: boolean;
  /** It is more than it can hold back: current breaks through backwards. */
  breaks?: boolean;
}

/** Draws one, and says how far the zone in the middle reaches to each side. */
export function drawJunction(p: Pen, j: Junction): number {
  const { x, y, w, h, volts, amps } = j;
  const mid = x + Math.round(w / 2);
  const most = w / 2 - 8;
  // The zone without free charges: wide when they are pulled apart, next to nothing when current flows.
  const apart = Math.max(0, j.built - volts) / j.built;
  const half = p.m.ease(`${j.key} zone`, clamp((w / 13) * Math.sqrt(apart), 1.5, most), 0.12);
  if (j.metal) p.rect(x, y, mid - x, h, STEEL);
  else p.layer(x, y, mid - x, h, 'p');
  p.layer(mid, y, x + w - mid, h, 'n');
  const [l, r] = [j.metal ? 0 : Math.round(half), Math.round(half)];
  p.rect(mid - l, y, l + r, h, VOID);
  // Atoms that lack an electron, or have one too many, stay where they are.
  const rows = Math.max(1, Math.round((h - 2) / 9));
  for (let row = 0; row < rows; row++) {
    const at = Math.round(y + (h * (row + 0.5)) / rows);
    for (let d = 3; d < half; d += 6) {
      if (!j.metal) p.sign(mid - d, at, false, 0.9);
      p.sign(mid + d, at, true, 0.9);
    }
  }
  const speed = 0.8 * pace(amps);
  p.crowd(`${j.key} left`, { x, y, w: mid - l - x, h }, { hole: !j.metal, speed: j.metal ? -speed : speed });
  p.crowd(`${j.key} right`, { x: mid + r, y, w: x + w - mid - r, h }, { speed: -speed });
  if (amps > CONDUCTS && !j.metal)
    // An electron falls into a hole, and both are gone.
    for (let k = 0; k < Math.max(1, Math.round(h / 12)); k++) {
      const beat = p.m.clock * 1.7 + noise(k, 5);
      const t = part1(beat);
      const at = y + 3 + noise(k + 9 * Math.floor(beat), 6) * (h - 6);
      p.ring(mid, Math.round(at), 1 + Math.round(t * 3), 1, BONE, 1 - t);
    }
  if (j.breaks)
    // Pairs are torn apart in the zone: electrons go right, holes go left.
    for (let k = 0; k < Math.max(1, Math.round(h / 10)); k++) {
      const beat = p.m.clock * 1.4 + noise(k, 5);
      const t = part1(beat);
      const at = y + 4 + noise(k + 9 * Math.floor(beat), 6) * (h - 8);
      p.hole(mid - 2 - t * half, at);
      p.electron(mid + 2 + t * half, at);
    }
  return half;
}

// ------------------------------------------------------------------ diodes

const CRYSTAL = { x: 26, y: 24, w: 108, h: 42 };

/** A crystal with a contact at each side, and its two leads. */
function mounted(p: Pen, a: string, k: string, box = CRYSTAL): void {
  const y = box.y + box.h / 2;
  p.wire(way(0, y, box.x - 6, y), p.s.hue(a));
  p.wire(way(box.x + box.w + 6, y, W, y), p.s.hue(k));
  p.metal(box.x - 8, box.y - 2, 9, box.h + 4);
  p.metal(box.x + box.w - 1, box.y - 2, 9, box.h + 4);
}

/** The leads of a crystal with the electrons in them. */
function leads(p: Pen, amps: number, box = CRYSTAL): void {
  const y = box.y + box.h / 2;
  p.stream('a', way(0, y, box.x, y), amps);
  p.stream('b', way(box.x + box.w, y, W, y), amps);
}

/** Whether current breaks through a diode backwards (rather than leaking a little). */
const breaks = (s: Inside): boolean => {
  const most = s.part.type === 'zener' ? num(s.part.props.volts, 5.1) : (modelOf(s)?.bv ?? 50);
  return s.on && !s.damage && s.i('a') < -CONDUCTS && s.v('a') - s.v('k') < -0.9 * most;
};
const modelOf = (s: Inside): DiodeModel | undefined => DIODES[String(s.part.props.model)];

const isSchottky = (s: Inside): boolean => s.part.type === 'diode' && s.part.props.model === '1N5819';

/** What a diode's two sides are doing. */
function diodeTale(s: Inside): string {
  if (s.damage === 'short')
    return 'It got so hot that it melted. The two sides have run together, and now current gets through both ways.';
  if (s.damage) return 'It has burnt through.';
  if (!s.on) return OFF;
  const [volts, amps] = [s.v('a') - s.v('k'), s.i('a')];
  const zener = s.part.type === 'zener';
  if (s.busy && volts > -1 && Math.abs(amps) < 1e-2)
    return 'The voltage turns round many times a second. One way it pushes the two sides together and current gets through, the other way it pulls them apart.';
  if (breaks(s))
    return zener
      ? `The field in the thin zone is so strong that it tears electrons loose. Current flows backwards, and the voltage stays at about ${num(s.part.props.volts, 5.1)} V.`
      : 'That is more than it can hold back: electrons are torn loose, and current breaks through backwards.';
  if (amps > CONDUCTS)
    return isSchottky(s)
      ? 'The voltage pushes electrons out of the silicon into the metal, and more of them follow: current flows.'
      : 'The voltage pushes holes and electrons towards each other. Where they meet they cancel out, and new ones follow: current flows.';
  if (volts > 0.05)
    return `${voltsText(volts)} isn't enough of a push to get them across the empty zone. It takes ${isSchottky(s) ? 'about 0.2' : '0.5 to 0.7'} V.`;
  if (amps < -CONDUCTS)
    return `The voltage pulls the electrons in the silicon away from the metal. A diode of this kind never closes quite tight, though: ${ampsText(amps)} get through.`;
  if (volts < -0.05)
    return 'The voltage pulls the two sides apart. The empty zone between them gets wider, and nothing gets across.';
  return 'Where the two sides meet, electrons have fallen into holes. That leaves a zone in which nothing can move.';
}

const heatSum = (s: Inside): string => {
  const [volts, amps] = [Math.abs(s.v('a') - s.v('k')), Math.abs(s.i('a'))];
  if (s.damage || s.busy || amps < 1e-5) return '';
  return `P = V × I: ${voltsText(volts)} × ${ampsText(amps)} = ${formatSI(s.watts, 'W')} of heat`;
};

function drawDiode(p: Pen, s: Inside): void {
  const amps = s.i('a');
  mounted(p, 'a', 'k');
  const { x, y, w, h } = CRYSTAL;
  if (s.damage) {
    p.layer(x, y, w, h, 'p');
    p.layer(x + w / 2, y, w / 2, h, 'n');
    // One lump in the middle.
    p.ring(80, y + h / 2, 22, 22, SLATE);
    p.ring(80, y + h / 2, 19, 19, STEEL);
    p.ring(76, y + h / 2 - 5, 7, 7, FOG, 0.5);
    p.stream('all', way(0, y + h / 2, W, y + h / 2), amps);
    p.header('a', 'k');
    return;
  }
  const metal = isSchottky(s);
  const half = drawJunction(p, {
    key: 'j',
    ...CRYSTAL,
    volts: s.on ? s.v('a') - s.v('k') : 0,
    amps,
    built: metal ? 0.35 : 0.75,
    metal,
    breaks: breaks(s),
  });
  leads(p, amps);
  p.header('a', 'k');
  p.say(metal ? 'metal' : 'P: holes', x + 2, y + h + 5, metal ? FOG : BRICK);
  p.say('N: electrons', x + w - 2, y + h + 5, SKY, 'right');
  if (half > 14) p.say('nothing free here', W / 2 + (metal ? half / 2 : 0), y - 8, FOG, 'center');
}

const diode: CloseUp = {
  title: (s) => (isSchottky(s) ? 'Metal on silicon' : 'Two kinds of silicon, back to back'),
  about: (s) =>
    isSchottky(s)
      ? 'In the silicon on the right electrons are free to move. They get into the metal easily, but it takes far more to get them out again, so current flows one way only. Without holes to clear away it is quick, and it takes only 0.2 to 0.4 V.'
      : 'On the left, atoms with one electron too few leave holes, which move like charges of their own. On the right, atoms with one too many leave loose electrons. Current only flows when both are pushed towards the middle.',
  now: diodeTale,
  sum: heatSum,
  signs: ['electron', 'hole', 'plus', 'minus'],
  draw: drawDiode,
};

const zener: CloseUp = {
  title: 'A diode that lets go at a certain voltage',
  about:
    'It is made like any other diode, but with so many foreign atoms in the silicon that the empty zone is very thin. Backwards, at just the right voltage, electrons break through it, and that voltage hardly ever changes.',
  now: diodeTale,
  sum: heatSum,
  signs: ['electron', 'hole', 'plus', 'minus'],
  draw: drawDiode,
};

// ------------------------------------------------------------------ light emitting diodes

/** What the light of a white LED starts out as (nm). */
const UNDER_WHITE = 450;

/** Bits of light that leave from (x, y) upwards, as many as it is bright. */
function shineUp(p: Pen, x: number, y: number, led: LedModel, bright: number, far = 32): void {
  const n = Math.round(9 * bright);
  for (let k = 0; k < n; k++) {
    const beat = p.m.clock * 0.9 + noise(k, 3);
    const t = part1(beat);
    const angle = (noise(k + 17 * Math.floor(beat), 8) - 0.5) * 2.4;
    const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    const white = led.nm === 0;
    // Under the powder it is still blue; most of it comes out yellow.
    const slot = !white ? led.slot : t < 0.25 || k % 3 === 0 ? SKY : AMBER;
    p.photon(x + dx * (12 + t * far), y + dy * (12 + t * far), dx, dy, slot, t < 0.7 ? 1 : (1 - t) / 0.3);
  }
}

const ledOf = (s: Inside): LedModel => LEDS[String(s.part.props.color)] ?? LEDS.red!;

const led: CloseUp = {
  title: 'A diode in which every electron pays with light',
  about: (s) =>
    `In plain silicon an electron that falls into a hole only makes heat. In this crystal the same fall gives off a bit of light, and the material decides how far the fall is, and with that the colour.${
      ledOf(s).nm
        ? ''
        : ' White light is a trick: a blue LED under a yellow powder. Together the two look white.'
    }`,
  now(s) {
    if (s.damage) return 'Too much current: the hair-thin wire to the crystal has burnt through.';
    if (!s.on) return OFF;
    const [volts, amps] = [s.v('a') - s.v('k'), s.i('a')];
    const { vf } = ledOf(s);
    if (s.busy)
      return 'It goes on and off many times a second, too quickly to see. The eye takes it for a steady light, only less bright.';
    if (amps > 5e-5)
      return `Electrons fall into holes in the middle, and every time a bit of light flies off. ${ampsText(amps)} is ${many(amps)} of them a second, if none is lost.`;
    if (amps > CONDUCTS) return 'A few electrons get across, but too few to see their light.';
    if (volts < -0.05)
      return 'It is the wrong way round: the voltage pulls the two sides apart, and nothing meets in the middle.';
    if (volts > 0.05)
      return `${voltsText(volts)} isn't enough. It takes about ${vf} V before electrons and holes get to each other.`;
    return 'No voltage, so electrons and holes stay on their own sides.';
  },
  sum(s) {
    if (s.damage) return '';
    const { nm, vf, name } = ledOf(s);
    const seen = nm || UNDER_WHITE;
    return `A bit of ${nm ? name.toLowerCase() : 'blue'} light of ${seen} nm carries 1240 ÷ ${seen} = ${(1240 / seen).toPrecision(3)} electronvolts. That sets the voltage it takes: about ${vf} V`;
  },
  signs: ['electron', 'hole', 'photon'],
  draw(p, s) {
    const box = { x: 34, y: 46, w: 92, h: 32 };
    const type = ledOf(s);
    const amps = s.damage ? 0 : s.i('a');
    const bright = ledBrightness(amps);
    const y = box.y + box.h / 2;
    p.shine(80, box.y - 4, 24 + 30 * bright, type.slot, 0.32 * bright);
    p.wire(way(0, y, 14, y), s.hue('a'));
    p.wire(way(box.x + box.w + 6, y, W, y), s.hue('k'));
    p.metal(10, box.y - 2, 8, box.h + 4);
    p.metal(box.x - 6, box.y, 7, box.h);
    p.metal(box.x + box.w - 1, box.y - 2, 9, box.h + 4);
    // The wire to the crystal is thinner than a hair.
    if (s.damage) {
      p.line(18, 50, 21, 47, AMBER, 1);
      p.line(26, 47, 28, 50, AMBER, 1);
      for (const [dx, dy] of [
        [21, 53],
        [25, 58],
        [22, 66],
      ] as const)
        p.rect(dx, dy, 1, 1, AMBER);
    } else {
      p.line(18, 50, 22, 45, AMBER, 1);
      p.line(22, 45, 28, 50, AMBER, 1);
    }
    drawJunction(p, {
      key: 'j',
      ...box,
      volts: s.on && !s.damage ? s.v('a') - s.v('k') : 0,
      amps,
      built: type.vf,
    });
    if (!type.nm) {
      p.rect(44, 33, 72, 6, AMBER, 0.55);
      for (let k = 0; k < 40; k++) p.rect(45 + noise(k, 1) * 70, 33 + noise(k, 2) * 5, 1, 1, BONE, 0.7);
    }
    shineUp(p, 80, box.y + 2, type, bright);
    p.stream('a', way(0, y, 16, y), amps);
    p.stream('b', way(box.x + box.w, y, W, y), amps);
    p.header('a', 'k');
  },
};

/** How many electrons a current is in a second, in words. */
function many(amps: number): string {
  const n = Math.round(amps / 1.602176634e-19 / 1e12);
  return `${n.toLocaleString('en-GB', { maximumSignificantDigits: 2 })} million million`;
}

// ------------------------------------------------------------------ several LEDs in one part

/** Which of the lights in a part have burnt out: a bit for each. */
const lostOf = (s: Inside): number => {
  const all = arrayLeds(s.part.type, s.part.props.color).length;
  return s.damage ? num(s.part.props.lost, 0) & (2 ** all - 1) || 2 ** all - 1 : 0;
};

const rgb: CloseUp = {
  title: 'Three LEDs in one lens',
  about:
    'One crystal gives red light, one green and one blue. They share their − leg, but each has a + leg of its own. They sit so close together that the eye mixes the three colours.',
  now(s) {
    if (s.on && lostOf(s) === 7) return 'All three have burnt out.';
    if (!s.on) return OFF;
    const lit = arrayLeds('rgb', '').filter((l) => ledBrightness(s.i(l.leg)) > 0.02);
    const gone = lostOf(s) ? ' Burnt ones stay dark.' : '';
    const names = lit.map((l) => l.led.name.toLowerCase());
    if (!names.length) return `None of them gets enough current to be seen.${gone}`;
    if (names.length === 1) return `Only ${names[0]} is lit.${gone}`;
    const mixed = { 'red green': 'yellow', 'red blue': 'pink', 'green blue': 'light blue' }[names.join(' ')];
    return `${names.length === 3 ? 'Red, green and blue' : `${names[0]![0]!.toUpperCase()}${names[0]!.slice(1)} and ${names[1]}`} are lit. As bright as each other, they would look ${mixed ?? 'white'}.${gone}`;
  },
  sum: () =>
    'Blue and green light take more energy than red, so those two take about 3 V, and red about 1.9 V',
  signs: ['electron', 'hole', 'photon'],
  draw(p, s) {
    const lost = lostOf(s);
    const lights = arrayLeds('rgb', '');
    const lens = { x: 136, y: 22 };
    p.metal(102, 10, 7, 68);
    p.wire(way(107, 52, W, 52), s.hue('com'));
    lights.forEach(({ leg, led: type }, k) => {
      const y = 14 + k * 25;
      const gone = !!(lost & (1 << k));
      const amps = gone ? 0 : s.i(leg);
      const bright = ledBrightness(amps);
      p.wire(way(0, y + 7, 24, y + 7), s.hue(leg));
      p.metal(22, y - 1, 6, 16);
      p.metal(96, y - 1, 6, 16);
      p.shine(62, y + 6, 14 + 16 * bright, type.slot, 0.7 * bright);
      drawJunction(p, {
        key: leg,
        x: 27,
        y,
        w: 70,
        h: 14,
        volts: s.on && !gone ? s.v(leg) - s.v('com') : 0,
        amps,
        built: type.vf,
      });
      if (gone) p.rect(27, y, 70, 14, VOID, 0.6);
      p.rect(27, y - 1, 70, 1, type.slot);
      p.stream(leg, way(0, y + 7, 26, y + 7), amps);
      p.volts(leg, 2, y - 8);
      if (s.on) p.amps(s.i(leg), 74, y - 8);
      // What it adds to the light of the whole.
      p.shine(lens.x, lens.y, 10 + 14 * bright, type.slot, 0.55 * bright);
    });
    p.ring(lens.x, lens.y, 15, 1, FOG);
    p.say('mixed', lens.x, lens.y + 19, FOG, 'center');
    p.stream('com', way(105, 52, W, 52), -s.i('com'));
    p.volts('com', W - 2, 60, 'right');
  },
};

const display: CloseUp = {
  title: 'Seven little LEDs behind seven bars',
  about:
    'Every bar of the digit is an LED of its own, with a leg of its own, and there is an eighth one for the point. All of them share the − leg. A digit is nothing but the right bars lit at the same time.',
  now(s) {
    if (!s.on) return OFF;
    const lost = lostOf(s);
    const lit = SEGMENTS.filter((leg) => ledBrightness(s.i(leg)) > 0.02);
    const gone = lost ? ' The burnt ones stay dark.' : '';
    if (!lit.length) return `No segment gets enough current to be seen.${gone}`;
    const shown = DIGITS[lit.filter((l) => l !== 'dp').join('')];
    const names = lit.map((l) => (l === 'dp' ? 'the point' : l)).join(', ');
    return `Lit: ${names}.${shown ? ` That makes ${/[AEF8]/.test(shown) ? 'an' : 'a'} ${shown}.` : ''}${gone}`;
  },
  sum: () =>
    'Every segment needs a resistor of its own: with one for all of them, a digit with more bars would be dimmer',
  signs: ['photon', 'current'],
  draw(p, s) {
    const lost = lostOf(s);
    const slot = arrayLeds('display', s.part.props.color)[0]!.led.slot;
    p.rect(6, 6, 66, 76, STEEL);
    p.rect(7, 7, 64, 74, INK);
    const lights = SEGMENTS.map((leg) => ledBrightness(s.i(leg)));
    const bars = SEGMENT_BARS.map(([x, y, w, h]) =>
      [14 + (x - 3) * 1.6, 13 + (y + 43) * 1.6, w * 1.6, h * 1.6].map(Math.round),
    ) as [number, number, number, number][];
    bars.forEach(([x, y, w, h], k) => {
      if (lights[k]! > 0) p.shine(x + w / 2, y + h / 2, 10 + Math.max(w, h) / 2, slot, 0.5 * lights[k]!);
    });
    bars.forEach(([x, y, w, h], k) => {
      const gone = !!(lost & (1 << k));
      p.rect(x, y, w, h, gone ? VOID : SLATE);
      p.rect(x, y, w, h, slot, 0.25 + 0.75 * lights[k]!);
      if (gone) p.rect(x, y, w, h, VOID, 0.8);
      // The crystal behind the bar, and what each is called.
      const [cx, cy] = [Math.round(x + w / 2), Math.round(y + h / 2)];
      p.rect(cx - 1, cy - 1, 3, 3, gone ? STEEL : BONE);
    });
    SEGMENTS.forEach((leg, k) => {
      const y = 6 + k * 8;
      const amps = s.i(leg);
      p.rect(82, y, 5, 5, STEEL);
      p.rect(83, y + 1, 3, 3, lights[k]! > 0.02 ? slot : VOID);
      p.say(leg === 'dp' ? 'point' : leg, 91, y, lights[k]! > 0.02 ? BONE : FOG);
      if (s.on)
        p.say(lost & (1 << k) ? 'burnt' : ampsText(amps), 156, y, amps > 1e-6 ? AMBER : STEEL, 'right');
    });
    p.rect(82, 71, 75, 1, STEEL);
    p.say('− leg', 91, 75, FOG);
    if (s.on) p.say(ampsText(s.i('com')), 156, 75, AMBER, 'right');
  },
};

/** What the segments show together. */
const DIGITS: Record<string, string> = {
  abcdef: '0',
  bc: '1',
  abdeg: '2',
  abcdg: '3',
  bcfg: '4',
  acdfg: '5',
  acdefg: '6',
  abc: '7',
  abcdefg: '8',
  abcdfg: '9',
  abcefg: 'A',
  cdefg: 'b',
  adef: 'C',
  bcdeg: 'd',
  adefg: 'E',
  aefg: 'F',
};

// ------------------------------------------------------------------ bridge rectifier

const bridge: CloseUp = {
  title: 'Four diodes in a ring',
  about:
    'Each input has one diode that lets current out to the + leg, and one that lets it in from the − leg. Whichever input is higher at the moment, the current always comes out at +.',
  now(s) {
    if (s.damage) return 'It melted inside, and all the diodes let current through both ways.';
    if (!s.on) return OFF;
    const out = -s.i('+');
    if (s.busy && Math.abs(s.i('~1')) < 0.5 * out)
      return 'The two inputs swap places many times a second (it is shown slowed down here). Two diodes take turns with the other two, and the output always gets its current the same way.';
    if (Math.abs(out) < CONDUCTS) {
      const volts = Math.abs(s.v('~1') - s.v('~2'));
      return volts > 0.1
        ? `There are ${voltsText(volts)} between the inputs, but nothing takes current from the output.`
        : 'The two inputs are the same, so nothing flows.';
    }
    const [high, low] = s.i('~1') > 0 ? [1, 2] : [2, 1];
    return `Input ${high} is higher: current goes from there to +, through your circuit, and back from − to input ${low}. The other two diodes hold.`;
  },
  sum(s) {
    const out = -s.i('+');
    if (s.damage || s.busy || out < 1e-5) return '';
    const [come, go] = [Math.abs(s.v('~1') - s.v('~2')), s.v('+') - s.v('-')];
    return `The current always passes two diodes, and both take their share: ${voltsText(come)} − ${voltsText(come - go)} = ${voltsText(go)} at the output`;
  },
  signs: ['electron', 'current'],
  draw(p, s) {
    const [l, r, top, mid, low] = [50, 110, 15, 46, 77];
    // Slowed down when it is too quick to follow.
    const swap = s.busy && Math.abs(s.i('~1')) < 0.5 * Math.abs(s.i('+'));
    const turn = Math.sin(p.m.clock * 2.4) > 0 ? 1 : -1;
    const one = swap ? -turn * s.i('+') : s.i('~1');
    const two = swap ? turn * s.i('+') : s.i('~2');
    const through = [Math.max(0, one), Math.max(0, two), Math.max(0, -one), Math.max(0, -two)] as const;
    p.wire(way(l, 24, l, top, r, top, r, 24), s.hue('+'));
    p.wire(way(80, 0, 80, top - 3), s.hue('+'));
    p.wire(way(l, 69, l, low, r, low, r, 69), s.hue('-'));
    p.wire(way(80, low + 3, 80, H), s.hue('-'));
    p.wire(way(l, 34, l, 58), s.hue('~1'));
    p.wire(way(0, mid, l - 3, mid), s.hue('~1'));
    p.wire(way(r, 34, r, 58), s.hue('~2'));
    p.wire(way(r + 3, mid, W, mid), s.hue('~2'));
    p.rect(78, top - 3, 5, 3, INK);
    p.rect(78, low + 1, 5, 3, INK);
    p.rect(l - 4, mid - 2, 3, 5, INK);
    p.rect(r + 2, mid - 2, 3, 5, INK);
    if (s.damage) for (const x of [l, r]) for (const y of [29, 63]) p.ring(x, y, 8, 8, STEEL);
    else {
      // Only the ways that are open: with electrons in all of them the shared pieces look crowded.
      const idle = Math.max(...through) <= CONDUCTS;
      const paths = [
        way(0, mid, l, mid, l, top, 80, top, 80, 0),
        way(W, mid, r, mid, r, top, 80, top, 80, 0),
        way(80, H, 80, low, l, low, l, mid, 0, mid),
        way(80, H, 80, low, r, low, r, mid, W, mid),
      ];
      paths.forEach((path, k) => {
        if (through[k]! > CONDUCTS || (idle && (k === 0 || k === 3)))
          p.stream(`way ${k}`, path, through[k]!, { wobble: 0 });
      });
      // The diodes, as in a schematic: the arrow is the way current gets through.
      const spots = [
        [l, 24],
        [r, 24],
        [l, 58],
        [r, 58],
      ] as const;
      spots.forEach(([x, y], k) => {
        const on = through[k]! > CONDUCTS;
        p.rect(x - 9, y - 1, 19, 13, VOID);
        for (let row = 0; row < 9; row++) p.rect(x - row, y + 2 + row, 2 * row + 1, 1, on ? AMBER : STEEL);
        p.rect(x - 8, y, 17, 2, on ? BONE : FOG);
      });
    }
    p.volts('+', 88, 3, 'left', '+');
    p.volts('-', 88, H - 6, 'left', '−');
    p.volts('~1', 2, mid - 12);
    p.volts('~2', W - 2, mid - 12, 'right');
    if (s.on) p.amps(-s.i('+'), 80, 44, { forward: 'up' });
  },
};

export const JUNCTIONS: Record<string, CloseUp> = { diode, zener, led, rgb, display, bridge };
