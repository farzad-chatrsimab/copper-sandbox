/**
 * Somebody who watches the bench: what every part does right now, in words ("shines", "turns"),
 * what goes on and off in a steady rhythm, and what was done by hand. The narrator and the
 * discoveries both go by it.
 */
import { damageOf, type CompiledPart, type Diagnostic, type Netlist } from '../../engine';
import { arrayLeds, ledBrightness } from '../../engine/parts/models';
import { Moment } from './moment';

/** What a part is doing. */
export interface State {
  /** In a word: 'dark', 'shines', 'turns', 'closed'… */
  is: string;
  /** The number that goes with it: amps, turns a minute, hertz, volts. */
  much: number;
  /** When it began to do so (the circuit's time, s). */
  since: number;
}

/** Something that was done by hand while the circuit ran. */
export interface Deed {
  part: CompiledPart;
  /** The setting that was changed, or 'pressed' or 'replaced'. */
  what: string;
  from: unknown;
  to: unknown;
}

/** A part that broke, and when. */
export interface Loss {
  part: string;
  type: string;
  why: Diagnostic;
  t: number;
}

/** Less than this through an LED is nothing to be seen (A), and less than that is only a glimmer. */
const DARK = 5e-5;
const SHINES = 1e-3;
/** A buzzer starts at a few milliamps (A). */
const BEEPS = 3e-3;
/** A transistor lets something through (A). */
const FLOWS = 1e-4;
/** Turns a minute that can be seen. */
const TURNS = 60;

/** Whether `x` is above a limit that is a little higher on the way up than on the way down. */
const above = (x: number, limit: number, was: boolean): boolean => x > limit * (was ? 0.8 : 1.25);

/** Which bars of a 7-segment display make which digit (a b c d e f g). */
const DIGITS: Record<string, string> = {
  abcdef: '0',
  bc: '1',
  abdeg: '2',
  abcdg: '3',
  bcfg: '4',
  acdfg: '5',
  acdefg: '6',
  cdefg: '6',
  abc: '7',
  abcf: '7',
  abcdefg: '8',
  abcdfg: '9',
  abcfg: '9',
};

/** What red, green and blue light make together. */
const MIXED: Record<string, string> = {
  r: 'red',
  g: 'green',
  b: 'blue',
  rg: 'yellow',
  rb: 'pink',
  gb: 'turquoise',
  rgb: 'white',
};

type Seen = [is: string, much: number];
type Look = (m: Moment, p: CompiledPart, was: State | undefined) => Seen;

/** How bright something with an LED in it is. */
function glow(amps: number, was: string | undefined): string {
  if (!above(amps, DARK, was !== undefined && was !== 'dark')) return 'dark';
  return above(amps, SHINES, was === 'shines') ? 'shines' : 'glimmers';
}

// (Averages, here and further down: what switches hundreds of times a second is simply half on.)
const transistor: Look = (m, p, was) => {
  const amps = Math.abs(m.into(p, p.type.endsWith('mos') ? 'D' : 'C'));
  return [above(amps, FLOWS, was?.is === 'on') ? 'on' : 'off', amps];
};

const contact =
  (key: string): Look =>
  (_, p) => [p.props[key] ? 'closed' : 'open', 0];

/** What climbs or falls is only news when it takes a few looks. */
const LASTING = 4;

/** These take their time: what they do shows in how their voltage or their speed changes. */
interface Slow {
  /** What it is that climbs and falls. */
  much: (m: Moment, p: CompiledPart) => number;
  /** So little of it is none at all. */
  none: number;
  /** A change per second that can be seen, and how big it has to be compared to what there is. */
  least: number;
  share: number;
  words: { up: string; down: string; steady: string; none: string };
}

const capacitor: Slow = {
  much: (m, p) => m.across(p),
  none: 0.1,
  least: 0.05,
  share: 0.03,
  words: { up: 'fills', down: 'empties', steady: 'full', none: 'empty' },
};
const SLOW: Record<string, Slow> = {
  capacitor,
  electrolytic: capacitor,
  motor: {
    much: (m, p) => m.read(p, 'rpm'),
    none: TURNS,
    least: 100,
    share: 0.15,
    words: { up: 'speeds up', down: 'slows', steady: 'turns', none: 'still' },
  },
};

const LOOKS: Record<string, Look> = {
  led: (m, p, was) => {
    const amps = m.amps(p);
    return [glow(amps, was?.is), Math.max(0, amps)];
  },
  rgb: (m, p) => {
    const light: { leg: string; glow: number }[] = [];
    let sum = 0;
    for (const { leg } of arrayLeds('rgb', null)) {
      const amps = Math.abs(m.into(p, leg));
      light.push({ leg, glow: ledBrightness(amps) });
      sum += amps;
    }
    // Next to a bright colour, a faint one hardly shows.
    const most = Math.max(...light.map((l) => l.glow));
    const lit = light.filter((l) => l.glow > 0.1 && l.glow > 0.4 * most).map((l) => l.leg);
    return [MIXED[lit.join('')] ?? 'dark', sum];
  },
  display: (m, p) => {
    const lit = arrayLeds('display', null).filter((s) => Math.abs(m.into(p, s.leg)) > SHINES / 4);
    const bars = lit
      .map((s) => s.leg)
      .filter((leg) => leg !== 'dp')
      .join('');
    return [bars ? (DIGITS[bars] ?? 'bars') : 'dark', bars.length];
  },
  bulb: (m, p, was) => {
    const glow = m.read(p, 'glow');
    const amps = Math.abs(m.amps(p));
    // (Without a current, what is left of its glow is gone in a moment.)
    if (amps < SHINES || !above(glow, 0.02, !!was && was.is !== 'dark')) return ['dark', 0];
    return [above(glow, 0.3, was?.is === 'shines') ? 'shines' : 'glows', amps];
  },
  buzzer: (m, p, was) => [above(m.amps(p), BEEPS, was?.is === 'beeps') ? 'beeps' : 'quiet', m.amps(p)],
  speaker: (m, p) => {
    const hz = m.read(p, 'hz');
    if (!hz || m.read(p, 'loud') < 2e-3) return ['quiet', 0];
    return [hz < 25 ? 'ticks' : 'hums', hz];
  },
  relay: (m, p) => [m.read(p, 'energized') ? 'in' : 'out', Math.abs(m.read(p, 'amps'))],
  switch: contact('on'),
  slide: (_, p) => [p.props.right ? 'right' : 'left', 0],
  tilt: (_, p) => [p.props.tilted ? 'open' : 'closed', 0],
  reed: contact('magnet'),
  button: (m, p) => [m.read(p, 'pressed') ? 'down' : 'up', 0],
  npn: transistor,
  pnp: transistor,
  nmos: transistor,
  pmos: transistor,
  timer: (m, p) => {
    const at = (name: string) =>
      m.volts(
        p,
        p.legs.findIndex((l) => l.name === name),
      );
    return [at('out') - at('gnd') > 0.4 * (at('vcc') - at('gnd')) ? 'high' : 'low', 0];
  },
  regulator: (m, p) => [m.read(p, 'tripped') ? 'tripped' : 'works', m.read(p, 'regulated')],
  supply: (m, p) => [m.read(p, 'limiting') ? 'limits' : 'gives', -m.amps(p)],
  meter: (m, p) => ['shows', m.read(p, 'reading')],
  flag: (m, p) => ['shows', m.volts(p, 0)],
};

/** What counts as being off, for something that goes on and off. */
const RESTING = new Set([
  ...['dark', 'still', 'quiet', 'out', 'off', 'low'],
  ...['empty', 'empties', 'full', 'works', 'tripped', 'gives', 'limits', 'shows'],
]);
export const SOURCES: ReadonlySet<string> = new Set(['battery', 'supply', 'solar', 'generator']);
/** The two ends of a coil, by leg. */
const COILS: Record<string, [number, number]> = { motor: [0, 1], inductor: [0, 1], relay: [0, 3] };
/** Parts that only do what a hand tells them. */
const BY_HAND = new Set(['switch', 'slide', 'tilt', 'reed', 'button']);

/** Going back in time shows after so many looks at the latest. */
const CHANCES = 6;
/** So much real time after it was switched on is still the very beginning (s). */
const START = 0.15;
/** So many times a second are too fast for the eye: a light seems to shine all the time. */
const TOO_FAST = 60;
/** From so many on, looking 30 times a second isn't enough to count them. */
const COUNTED = 5;

/** Notices when something goes on and off at a steady pace. */
class Rhythm {
  private on = false;
  /** The last times it went on (s). */
  private starts: number[] = [];
  /** How often it does so in a second of the circuit's time, or 0 when it doesn't. */
  hz = 0;
  /** When it last went on (s). */
  get last(): number {
    return this.starts.at(-1) ?? NaN;
  }

  constructor(on: boolean) {
    this.on = on;
  }

  look(on: boolean, t: number): void {
    if (on && !this.on) {
      this.starts = [...this.starts.slice(-3), t];
      const gaps = this.starts.slice(1).map((s, i) => s - this.starts[i]!);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      if (gaps.length >= 2 && gaps.every((g) => Math.abs(g - mean) < 0.3 * mean)) this.hz = 1 / mean;
    }
    this.on = on;
    // It has skipped a beat, or two.
    if (this.hz && t - this.last > 2.2 / this.hz) this.forget();
  }

  /** Somebody touched something: what comes now may have to do with that. */
  forget(): void {
    this.starts = [];
    this.hz = 0;
  }
}

/** Which leg is joined to which. */
const wiring = (nl: Netlist): string =>
  nl.parts.map((p) => `${p.id}:${p.legs.map((l) => l.net).join()}`).join(';');

export class Observer {
  /** The last look at the circuit. */
  moment: Moment | null = null;
  /** What every part does, by its id. */
  readonly states = new Map<string, State>();
  /** What was done by hand since the look before. */
  deeds: Deed[] = [];
  /** Parts or wires came or went since the look before. */
  rewired = false;
  /** When something was last done by hand (the circuit's time, s). */
  touched = 0;
  /** What broke since the power was switched on. */
  readonly losses: Loss[] = [];
  /** The power has just been switched on (or off and on again). */
  fresh = true;
  /** The circuit's time went back since the look before. */
  rewound = false;
  /** A part that broke is whole again, because it hasn't broken yet. */
  mended = false;
  /** Coils that pushed the voltage far above anything a battery here gives, in this look. */
  kicks: { part: CompiledPart; volts: number }[] = [];
  /** A coil and a capacitor that were seen, in this look, to pass their energy to and fro by themselves. */
  rings: { coil: CompiledPart; cap: CompiledPart; volts: number }[] = [];
  private readonly rhythms = new Map<string, Rhythm>();
  /** How many of the last looks at a part saw a voltage jump, as a share. */
  private readonly jumps = new Map<string, number>();
  /** The lowest and the highest voltage across each coil since something was done by hand. */
  private readonly swings = new Map<string, { low: number; high: number; told: boolean }>();
  /** How many looks in a row a capacitor's voltage went the same way (negative: down). */
  private readonly trends = new Map<string, number>();
  /** What broke later than the moment that somebody went back to, for as long as that is news. */
  private readonly undone = new Set<string>();
  private chances = 0;

  /** The power is off. */
  reset(): void {
    this.moment = null;
    this.states.clear();
    this.deeds = [];
    this.rewired = false;
    this.touched = 0;
    this.losses.length = 0;
    this.fresh = true;
    this.rewound = false;
    this.mended = false;
    this.kicks = [];
    this.rings = [];
    this.rhythms.clear();
    this.jumps.clear();
    this.swings.clear();
    this.trends.clear();
    this.undone.clear();
  }

  look(m: Moment): void {
    const before = this.moment;
    if (before && m.t < before.t) {
      // Somebody went back in time, or all the way to the start.
      const losses = this.losses.slice();
      const start = m.t < START * m.speed;
      this.reset();
      this.see(m, null);
      this.fresh = start;
      this.rewound = !start;
      for (const l of losses) {
        if (!start && l.t <= m.t) this.losses.push(l);
        else this.undone.add(l.part);
      }
      this.chances = CHANCES;
    } else this.see(m, before);
    this.mended = this.whole(m);
  }

  /** Whether going back in time mended something. (Switching off and on again doesn't.) */
  private whole(m: Moment): boolean {
    const mended = [...this.undone].filter((id) => {
      const p = m.part(id);
      return p && !damageOf(p.type, p.props);
    });
    for (const id of mended) this.undone.delete(id);
    // (The first look back may still show the circuit as it was.)
    if (--this.chances <= 0) this.undone.clear();
    return mended.length > 0;
  }

  private see(m: Moment, before: Moment | null): void {
    this.fresh = !before;
    this.moment = m;
    this.deeds = [];
    this.rewired = false;
    this.rewound = false;
    if (before && before.netlist !== m.netlist) this.compare(before.netlist, m.netlist);
    for (const p of m.parts) {
      const was = this.states.get(p.id);
      const slow = SLOW[p.type];
      const seen = slow ? this.trend(m, p, slow, was, m.t - (before?.t ?? m.t)) : LOOKS[p.type]?.(m, p, was);
      if (!seen || damageOf(p.type, p.props)) {
        this.states.delete(p.id);
        continue;
      }
      const [is, much] = seen;
      if (p.type === 'button' && was && was.is !== is)
        this.deeds.push({ part: p, what: 'pressed', from: was.is === 'down', to: is === 'down' });
      this.states.set(p.id, { is, much, since: was?.is === is ? was.since : m.t });
    }
    for (const id of this.states.keys()) if (!m.netlist.partIndex.has(id)) this.states.delete(id);
    if (this.deeds.length || this.rewired) {
      this.touched = m.t;
      for (const r of this.rhythms.values()) if (!r.hz) r.forget();
      this.swings.clear();
    }
    this.kicks = this.kicking(m);
    this.rings = this.ringing(m);
    for (const p of m.parts) {
      const state = this.states.get(p.id);
      if (!state || BY_HAND.has(p.type)) continue;
      const on = this.on(p);
      let rhythm = this.rhythms.get(p.id);
      if (!rhythm) this.rhythms.set(p.id, (rhythm = new Rhythm(on)));
      rhythm.look(on, m.t);
      const jumped = p.legs.some((_, leg) => m.swing(p, leg) > 1);
      const jumps = 0.9 * (this.jumps.get(p.id) ?? 0) + (jumped ? 0.1 : 0);
      this.jumps.set(p.id, jumps);
      // What changes in most of the looks is too fast to be counted by looking.
      if (jumps > 0.6) rhythm.forget();
    }
  }

  /** A part broke. */
  broke(part: string, why: Diagnostic): void {
    const p = this.moment?.part(part);
    this.losses.push({ part, type: p?.type ?? '', why, t: why.time ?? this.moment?.t ?? 0 });
    this.states.delete(part);
  }

  is(p: CompiledPart): string {
    return this.states.get(p.id)?.is ?? '';
  }

  /** A light shines, a motor turns, a transistor lets something through… */
  on(p: CompiledPart): boolean {
    const state = this.states.get(p.id);
    return !!state && !RESTING.has(state.is);
  }

  /**
   * How often a part goes on and off by itself in a second of the circuit's time; 0 when it
   * doesn't, or not steadily, or too fast for anybody to see it.
   */
  beat(id: string): number {
    const often = this.often(id);
    if (often * this.speed >= TOO_FAST) return 0;
    return often * this.speed > COUNTED ? often : (this.rhythms.get(id)?.hz ?? 0);
  }

  /** Whether an LED goes on and off so fast that it seems to shine all the time. */
  blur(id: string): boolean {
    return this.often(id) * this.speed >= TOO_FAST;
  }

  /** LEDs and relays count for themselves. (Those that are slow may just as well be switched by hand.) */
  private often(id: string): number {
    const p = this.moment?.part(id);
    return p ? this.moment!.read(p, 'blinks') : 0;
  }

  private get speed(): number {
    return this.moment?.speed ?? 1;
  }

  /** When a part that goes on and off last went on (the circuit's time, s). */
  lastOn(id: string): number {
    return this.rhythms.get(id)?.last ?? NaN;
  }

  /** Coils don't like to be interrupted: they push the voltage up to keep their current going. */
  private kicking(m: Moment): { part: CompiledPart; volts: number }[] {
    const given = m.parts.map((p) => (SOURCES.has(p.type) ? Math.abs(m.across(p)) + m.swing(p, 0) : 0));
    const least = Math.max(20, 3 * given.reduce((a, b) => a + b, 0));
    return m.parts.flatMap((part) => {
      const ends = COILS[part.type];
      if (!ends) return [];
      const [low, high] = m.range(part, ...ends);
      const volts = Math.max(-low, high);
      return volts > least ? [{ part, volts }] : [];
    });
  }

  /** The voltage across a coil goes both ways, though nothing but a hand has pushed it: it rings. */
  private ringing(m: Moment): { coil: CompiledPart; cap: CompiledPart; volts: number }[] {
    if (m.parts.some((p) => p.type === 'generator' || this.beat(p.id))) return [];
    return m.parts.flatMap((coil) => {
      if (coil.type !== 'inductor') return [];
      const nets = coil.legs.map((l) => l.net);
      const cap = m.parts.find(
        (p) => p.type === 'capacitor' && p.legs.some((l) => l.net >= 0 && nets.includes(l.net)),
      );
      if (!cap) return [];
      const [low, high] = m.range(coil);
      const swing = this.swings.get(coil.id) ?? { low: 0, high: 0, told: false };
      this.swings.set(coil.id, swing);
      swing.low = Math.min(swing.low, low);
      swing.high = Math.max(swing.high, high);
      const volts = Math.max(-swing.low, swing.high);
      if (swing.told || Math.min(-swing.low, swing.high) < Math.max(0.2, 0.3 * volts)) return [];
      swing.told = true;
      return [{ coil, cap, volts }];
    });
  }

  /** What was changed by hand between two versions of the circuit. */
  private compare(a: Netlist, b: Netlist): void {
    for (const part of b.parts) {
      const old = a.parts[a.partIndex.get(part.id) ?? -1];
      if (!old) {
        this.rewired = true;
        continue;
      }
      if (damageOf(old.type, old.props) && !damageOf(part.type, part.props) && !this.undone.has(part.id))
        this.deeds.push({ part, what: 'replaced', from: false, to: true });
      for (const [what, to] of Object.entries(part.props)) {
        const from = old.props[what];
        // (What breaks isn't done by hand.)
        if (from !== to && !['dead', 'blown', 'lost'].includes(what))
          this.deeds.push({ part, what, from, to });
      }
    }
    if (wiring(a) !== wiring(b)) this.rewired = true;
  }

  /** What a capacitor or a motor does: a steady climb or fall is worth a word, a jitter isn't. */
  private trend(m: Moment, p: CompiledPart, slow: Slow, was: State | undefined, dt: number): Seen {
    const { words } = slow;
    const much = slow.much(m, p);
    const [now, before] = [Math.abs(much), Math.abs(was?.much ?? 0)];
    // So much in a second of real time: slow motion shows what is too fast otherwise.
    const pace = dt > 0 ? ((now - before) / dt) * m.speed : 0;
    const least = Math.max(slow.least, slow.share * now);
    const way = pace > least ? 1 : pace < -least ? -1 : 0;
    const run = this.trends.get(p.id) ?? 0;
    const trend = way === 0 ? 0 : Math.sign(run) === way ? run + way : way;
    this.trends.set(p.id, trend);
    if (now < slow.none) return [words.none, much];
    if (trend >= LASTING) return [words.up, much];
    if (trend <= -LASTING) return [words.down, much];
    // (Too early to tell.)
    if (way !== 0 && was && was.is !== words.none) return [was.is, much];
    return [words.steady, much];
  }
}
