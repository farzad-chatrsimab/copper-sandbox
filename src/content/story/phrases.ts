/** The narrator's words for what was done by hand, and for what is different now. */
import { formatSI, type CompiledPart } from '../../engine';
import { list } from '../../engine/diagnose/words';
import { meterDisplay } from '../../engine/instruments';
import { A, R, V } from '../words';
import type { Deed, Observer, State } from './observer';

/** A part's name, without anything that would mean something else in a text. */
export const bare = (p: CompiledPart): string => p.label.replace(/[*`[\]]/g, '') || '?';
export const name = (p: CompiledPart): string => `**${bare(p)}**`;
export const names = (parts: CompiledPart[]): string => list(parts.map(name));

export const count = (n: number): string => Math.round(n).toLocaleString('en');
/** Without the last digits, which nobody could see. */
const about = (n: number, digits = 2): string => count(Number(Math.abs(n).toPrecision(digits)));

export function times(hz: number): string {
  if (hz >= 0.95 && hz < 1.05) return 'once a second';
  if (hz >= 1.95 && hz < 2.05) return 'twice a second';
  if (hz < 1) return `every ${Number((1 / hz).toPrecision(2))} seconds`;
  return `${hz < 10 ? Number(hz.toPrecision(2)) : about(hz)} times a second`;
}

export const LIGHTS: ReadonlySet<string> = new Set(['led', 'rgb', 'display', 'bulb']);

// ------------------------------------------------------------------ what was done by hand

/** By what was set, for one type of part or for all. The others go without saying. */
const DEEDS: Record<string, (d: Deed) => string> = {
  'switch.on': (d) => `${name(d.part)} ${d.to ? 'closes' : 'opens'}`,
  'slide.right': (d) => `${name(d.part)} slides over to the ${d.to ? 'right' : 'left'}`,
  'button.pressed': (d) => `${name(d.part)} is ${d.to ? 'pressed' : 'let go'}`,
  'tilt.tilted': (d) => `${name(d.part)} ${d.to ? 'tips over' : 'stands upright again'}`,
  'reed.magnet': (d) =>
    d.to ? `a magnet closes ${name(d.part)}` : `the magnet is gone, so ${name(d.part)} opens`,
  'pot.turn': (d) => `${name(d.part)} is turned to ${Math.round(Number(d.to) * 100)} %`,
  'meter.replaced': (d) => `${name(d.part)} has a new fuse`,
  replaced: (d) => `${name(d.part)} is replaced`,
  lux: (d) =>
    `${Number(d.to) > Number(d.from) ? 'more' : 'less'} light falls on ${name(d.part)}, now ${count(Number(d.to))} lx`,
  celsius: (d) =>
    `${name(d.part)} ${Number(d.to) > Number(d.from) ? 'warms up' : 'cools down'} to ${Math.round(Number(d.to))} °C`,
  ohms: (d) => `${name(d.part)} has ${R(Number(d.to))} now`,
  farads: (d) => `${name(d.part)} has ${formatSI(Number(d.to), 'F')} now`,
  henries: (d) => `${name(d.part)} has ${formatSI(Number(d.to), 'H')} now`,
  'supply.volts': (d) => `${name(d.part)} is set to ${V(Number(d.to))}`,
  'supply.limit': (d) => `${name(d.part)} may give up to ${A(Number(d.to))} now`,
  'motor.load': (d) => `${name(d.part)} has ${Number(d.to) > Number(d.from) ? 'more' : 'less'} to carry`,
  'generator.hz': (d) => `${name(d.part)} goes up and down ${times(Number(d.to))} now`,
};

export const deed = (d: Deed): string | null =>
  (DEEDS[`${d.part.type}.${d.what}`] ?? DEEDS[d.what])?.(d) ?? null;

// ------------------------------------------------------------------ what is different now

/** What was last said about a part. */
export interface Told {
  is: string;
  much: number;
  /** How often it goes on and off in a second, if that was said. */
  hz: number;
  /** Nothing was said about it yet. */
  first?: boolean;
}

/** What a part does, as the end of a sentence that begins with its name. */
export interface Phrase {
  one: string;
  many: string;
  /** More about it, when it is about a single part. */
  more: string;
  /** And even more, when nothing else is going on. */
  aside: string;
}

const say = (one: string, many: string, more = '', aside = ''): Phrase => ({ one, many, more, aside });

/** What people take for granted about a part until they hear something else. */
export const AT_REST: Record<string, string> = {
  led: 'dark',
  rgb: 'dark',
  display: 'dark',
  bulb: 'dark',
  motor: 'still',
  buzzer: 'quiet',
  speaker: 'quiet',
  relay: 'out',
  npn: 'off',
  pnp: 'off',
  nmos: 'off',
  pmos: 'off',
  timer: 'low',
  capacitor: 'empty',
  electrolytic: 'empty',
  regulator: 'works',
  supply: 'gives',
  meter: 'shows',
  flag: 'shows',
};

/** How to call it when something goes on and off all the time. */
const BEATS: Record<string, [one: string, many: string]> = {
  led: ['blinks', 'blink'],
  rgb: ['blinks', 'blink'],
  display: ['blinks', 'blink'],
  bulb: ['blinks', 'blink'],
  buzzer: ['beeps on and off', 'beep on and off'],
  relay: ['clicks to and fro', 'click to and fro'],
  motor: ['stops and starts', 'stop and start'],
  capacitor: ['fills and empties', 'fill and empty'],
  electrolytic: ['fills and empties', 'fill and empty'],
};
/** From so many times a second on, a light doesn't blink any more: it flickers. */
const FLICKERS = 12;
/** What somebody at the bench can see and hear without any instrument. */
const OBVIOUS = new Set([...LIGHTS, 'motor', 'relay', 'buzzer', 'speaker']);
export const obvious = (p: CompiledPart): boolean => OBVIOUS.has(p.type);

interface Change {
  o: Observer;
  p: CompiledPart;
  told: Told;
  now: State;
  /** It does the same as before. */
  same: boolean;
  /** By how many times it does so more than before. */
  more: number;
  /** Somebody touched something: then smaller changes are worth a word, too. */
  byHand: boolean;
}

const lightChange = ({ now: { is, much }, told, same, more, byHand }: Change): Phrase | null => {
  if (same) {
    const most = byHand ? 1.4 : 2;
    if (is === 'dark' || (more > 1 / most && more < most)) return null;
    return more > 1
      ? say('gets brighter', 'get brighter', `, with ${A(much)}`)
      : say('gets darker', 'get darker', `, with ${A(much)}`);
  }
  if (is === 'dark') return say('goes out', 'go out');
  if (is === 'shines') return say('lights up', 'light up', ` with ${A(much)}`);
  if (is === 'glows') return say('glows a little', 'glow a little');
  return told.is === 'shines'
    ? say('fades to a glimmer', 'fade to a glimmer')
    : say('only glimmers', 'only glimmer', '', `: ${A(much)} are not enough to make it shine`);
};

const switchChange = ({ now, same }: Change): Phrase | null => {
  if (same) return null;
  return now.is === 'on' ? say('switches on', 'switch on') : say('switches off', 'switch off');
};

const capacitorChange = ({ o, p, now: { is, much }, told, same }: Change): Phrase | null => {
  const v = Math.abs(much);
  // (Small ones are full before anybody could say so.)
  if (same || Number(p.props.farads) < 1e-6 || o.moment!.swing(p, 0) > Math.max(0.5, 0.2 * v)) return null;
  if (is === 'fills') return say('fills up', 'fill up');
  if (is === 'empties') return say('empties', 'empty');
  if (is === 'empty') return told.is === 'empties' ? say('is empty', 'are empty') : null;
  if (v < 1) return null;
  if (told.is === 'empty') return say('fills up at once', 'fill up at once', `, to ${V(v)}`);
  return told.is === 'fills' ? say('is full', 'are full', `, at ${V(v)}`) : null;
};

const CHANGES: Record<string, (c: Change) => Phrase | null> = {
  led: lightChange,
  bulb: lightChange,
  rgb: ({ now: { is }, same }) => {
    if (same) return null;
    return is === 'dark' ? say('goes out', 'go out') : say(`shines ${is}`, `shine ${is}`);
  },
  display: ({ now: { is, much }, same }) => {
    if (same) return null;
    if (is === 'dark') return say('goes dark', 'go dark');
    if (is === 'bars') return say(`shows ${much} of its bars`, 'show some of their bars');
    return say(`shows ${is === '8' ? 'an' : 'a'} ${is}`, `show ${is}`);
  },
  motor: ({ now: { is, much }, told, same, more, byHand }) => {
    const turning = `${about(much)} times a minute`;
    const back = told.much * much < 0 ? 'the other way round, ' : '';
    switch (is) {
      case 'still':
        return same ? null : say('stands still', 'stand still');
      case 'speeds up':
        return same ? null : say('gathers speed', 'gather speed');
      case 'slows':
        return same ? null : say('runs down', 'run down');
      default:
        // (The last turns of one that was running down.)
        if (told.is === 'slows' && !byHand && Math.abs(much) < 500) return null;
        if (same && !back && (!byHand || (more > 0.7 && more < 1.4))) return null;
        return say('turns', 'turn', ` ${back}${turning}`);
    }
  },
  buzzer: ({ now, same }) => {
    if (same) return null;
    return now.is === 'beeps' ? say('beeps', 'beep') : say('falls silent', 'fall silent');
  },
  speaker: ({ now: { is, much }, same, more }) => {
    if (same && (is === 'quiet' || Math.abs(more - 1) < 0.03)) return null;
    if (is === 'quiet') return say('falls silent', 'fall silent');
    return is === 'ticks'
      ? say('ticks', 'tick', `, ${times(much)}`)
      : say('hums', 'hum', ` at ${formatSI(much, 'Hz')}`);
  },
  relay: ({ now, same }) => {
    if (same) return null;
    return now.is === 'in'
      ? say('pulls in', 'pull in', ' with a click')
      : say('lets go', 'let go', ' with a click');
  },
  npn: switchChange,
  pnp: switchChange,
  nmos: switchChange,
  pmos: switchChange,
  capacitor: capacitorChange,
  electrolytic: capacitorChange,
  regulator: ({ now, same }) => {
    if (same) return null;
    return now.is === 'tripped'
      ? say('is too hot and switches itself off', 'are too hot and switch themselves off')
      : say('has cooled down and works again', 'have cooled down and work again');
  },
  supply: ({ now: { is, much }, same }) =>
    same || is === 'gives' ? null : say(`holds the current back at ${A(much)}`, 'hold the current back'),
  meter: ({ o, p, now: { much }, told, byHand }) => {
    if (
      !(byHand || told.first) ||
      !Number.isFinite(much) ||
      Math.abs(much - told.much) <= 0.02 * Math.abs(much)
    )
      return null;
    const d = meterDisplay(String(p.props.dial), o.moment!.frame.readouts[p.id]);
    return d.unit ? say(`shows ${d.text} ${d.unit}`, 'show something else') : null;
  },
  flag: ({ now: { much }, told, byHand }) =>
    byHand && Math.abs(much - told.much) > Math.max(0.05, 0.04 * Math.abs(much))
      ? say(`is at ${V(much)}`, 'are somewhere else')
      : null,
};

/** What to say about a part, given what was last said. Null when that is still true. */
export function change(o: Observer, p: CompiledPart, told: Told, byHand: boolean): Phrase | null {
  const now = o.states.get(p.id)!;
  const hz = o.beat(p.id);
  if (hz) {
    if (told.hz && Math.abs(hz / told.hz - 1) < 0.2) return null;
    const [one, many] = BEATS[p.type] ?? ['switches on and off', 'switch on and off'];
    // (Whoever watches in slow motion sees it blink all the same.)
    if (LIGHTS.has(p.type) && hz * o.moment!.speed > FLICKERS)
      return say('flickers', 'flicker', `, ${times(hz)}`);
    return say(one, many, `, ${times(hz)}`);
  }
  const same = now.is === told.is && !told.hz;
  return CHANGES[p.type]?.({ o, p, told, now, same, more: now.much / told.much, byHand }) ?? null;
}
