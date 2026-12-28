/**
 * "What's happening?" While the power is on, the narrator says in plain words what goes on, like
 * the voice in a nature film: what was done by hand and what came of it, what changes by itself
 * and, once everything has settled, where the current goes and what it does on its way.
 *
 * It never lags behind. It keeps in mind what it last said about each part, and when it is its
 * turn again, it tells what is different now. What came and went meanwhile isn't worth a word.
 */
import type { CompiledPart, Diagnostic } from '../../engine';
import { A, V } from '../words';
import { facts, mainSource } from './facts';
import type { Deed, Observer } from './observer';
import {
  AT_REST,
  change,
  deed,
  LIGHTS,
  name,
  names,
  obvious,
  times,
  type Phrase,
  type Told,
} from './phrases';

/** What happens together is told together: how long to wait for more of it (ms). */
const SETTLED = 250;
const NO_LONGER = 700;
/** How long a line stays at the very least when something was done by hand (ms). */
const LEAST = 900;
/** Once nothing changes any more, there is time for a closer look (ms). */
const PAUSE = 1500;
/** How many remarks of that kind, before people are left to look for themselves. */
const REMARKS = 4;
/** More news than this at once, and nobody could follow. */
const MOST = 3;

/** How long people need to read something (ms). */
const reading = (text: string): number => Math.min(6500, 1200 + 45 * text.length);

interface News {
  part: CompiledPart;
  phrase: Phrase;
  told: Told;
}

/** What comes first in the chain of cause and effect. */
const ORDER = [
  ...['supply', 'regulator', 'capacitor', 'electrolytic', 'timer'],
  ...['npn', 'pnp', 'nmos', 'pmos', 'relay', 'motor', 'led', 'rgb', 'display', 'bulb'],
  ...['buzzer', 'speaker', 'flag', 'meter'],
];
const order = (n: News): number => ORDER.indexOf(n.part.type);
/** What is left out first when there is too much to tell. */
const MINOR = ['timer', 'capacitor', 'electrolytic', 'flag', 'npn', 'pnp', 'nmos', 'pmos'];
const weight = (n: News): number => (obvious(n.part) ? 99 : MINOR.indexOf(n.part.type));

/** Main clauses, two to a sentence: "**A** closes, and **B** lights up. **C** beeps." */
function sentences(clauses: string[]): string {
  const [a, b, ...rest] = clauses;
  if (!a) return '';
  const first = `${a.replace(/^\w/, (c) => c.toUpperCase())}${b ? `, and ${b}` : ''}.`;
  return rest.length ? `${first} ${sentences(rest)}` : first;
}

/** One clause for all the parts that do the same thing. */
function clauses(news: News[]): string[] {
  const groups = new Map<string, News[]>();
  for (const n of news) groups.set(n.phrase.many, [...(groups.get(n.phrase.many) ?? []), n]);
  const most = [...groups.values()].sort((a, b) => weight(b[0]!) - weight(a[0]!)).slice(0, MOST);
  return most
    .sort((a, b) => order(a[0]!) - order(b[0]!))
    .map((group) => {
      const { one, many, more, aside } = group[0]!.phrase;
      return group.length > 1
        ? `${names(group.map((n) => n.part))} ${many}`
        : `${name(group[0]!.part)} ${one}${more}${groups.size > 1 ? '' : aside}`;
    });
}

/** Two lights that go on at the same pace, but never at the same time. */
function together(o: Observer, news: News[]): string | null {
  const [a, b, ...more] = news.filter((n) => LIGHTS.has(n.part.type) && o.beat(n.part.id)).map((n) => n.part);
  if (!a || !b || more.length) return null;
  const hz = o.beat(a.id);
  const apart = Math.abs(o.lastOn(a.id) - o.lastOn(b.id)) * hz;
  if (Math.abs(o.beat(b.id) / hz - 1) > 0.2 || apart < 0.25 || apart > 0.75) return null;
  return `${names([a, b])} take turns, ${times(hz)}`;
}

/** What a source gives (A). */
interface Flow {
  source: CompiledPart;
  amps: number;
}

/** Nothing to be seen, but the source feels it. */
function felt(before: Flow | null, m: Observer['moment']): string | null {
  const source = m && before && m.part(before.source.id);
  if (!source) return null;
  const [was, is] = [before.amps, -m.amps(source)];
  if (Math.abs(is - was) < Math.max(1e-5, 0.15 * Math.max(was, is))) return null;
  if (is < 1e-5) return 'no current flows any more';
  return was < 1e-5
    ? `${name(source)} gives ${A(is)}`
    : `${name(source)} gives ${A(is)} now instead of ${A(was)}`;
}

export class Narrator {
  private readonly told = new Map<string, Told>();
  /** What was done by hand and hasn't been told yet. */
  private readonly deeds = new Map<string, Deed>();
  /** Something was done by hand, whether there are words for it or not. */
  private touched = false;
  private rewound = false;
  private readonly lost: string[] = [];
  /** What a coil does when something was switched, in a clause. */
  private coil: string | null = null;
  /** What the source gave before anything was done by hand. */
  private flow: Flow | null = null;
  /** What there is to tell, in short, to notice when that changes. */
  private gist = '';
  /** When it changed last, and since when there has been something to tell (ms). */
  private changed = 0;
  private waiting: number | null = null;
  /** When the last line was said (ms); null before the first look. */
  private spoke: number | null = null;
  /** How long it takes to read (ms), and whether it can be cut short. */
  private needs = 0;
  private calm = true;
  /** When something was last done by hand (ms), and whether that was after the last line. */
  private handled = 0;
  private outdated = false;
  /** What was already remarked about the circuit as it is now, and all remarks so far. */
  private readonly known = new Set<string>();
  private readonly said = new Set<string>();
  private remarks = 0;

  /** Begin anew: the power was switched off. */
  reset(): void {
    this.told.clear();
    this.forget();
    this.lost.length = 0;
    this.flow = null;
    this.gist = '';
    this.spoke = null;
    this.needs = 0;
    this.calm = true;
    this.outdated = false;
    this.said.clear();
    this.startOver();
  }

  /** Begin in the middle of things: what goes on already isn't news, except for what blinks. */
  join(o: Observer): void {
    this.reset();
    for (const [id, state] of o.states) this.told.set(id, { ...state, hz: 0 });
  }

  /** A part broke. */
  broke(why: Diagnostic, label: string): void {
    this.lost.push(why.title.replace(label, () => `**${label}**`));
    this.startOver();
  }

  /** What to say after this look at the circuit, if anything. `now` is the real time (ms). */
  look(o: Observer, now: number): string | null {
    if (o.fresh && this.spoke !== null) this.reset();
    this.spoke ??= now;
    this.notice(o, now);
    return this.wait(o, now);
  }

  /** The same when there was no new look: the circuit's time may stand still. */
  wait(o: Observer, now: number): string | null {
    const m = o.moment;
    if (!m || this.spoke === null) return null;
    const since = now - this.spoke;
    if (this.lost.length) {
      if (since < LEAST / 2) return null;
      const cause = this.cause();
      const text = [...(cause ? [cause] : []), ...this.lost.splice(0)].slice(0, MOST + 1);
      this.forget();
      return this.speak(text.map((s) => sentences([s])).join(' '), now, false);
    }

    const news = this.news(o);
    const gist = [...news.map((n) => n.part.id + n.phrase.one), ...this.deeds.keys()].join();
    if (gist !== this.gist) this.changed = now;
    this.gist = gist;
    // (What was done and undone before anybody could speak about it left nothing to tell.)
    const done = this.rewound || [...this.deeds.values()].some((d) => d.from !== d.to);
    if (!news.length && !done && !this.coil) {
      const main = mainSource(m);
      this.flow = main ? { source: main, amps: -m.amps(main) } : null;
      this.forget();
      return this.remark(o, now);
    }
    this.waiting ??= now;
    if (now - this.changed < SETTLED && now - this.waiting < NO_LONGER) return null;
    if (since < (this.touched || this.calm ? Math.min(LEAST, this.needs) : this.needs)) return null;

    const text = this.compose(o, news);
    for (const n of news) this.told.set(n.part.id, n.told);
    this.forget();
    return this.speak(text, now, false);
  }

  /** What was done by hand, and what coils made of it. */
  private notice(o: Observer, now: number): void {
    if (o.rewound || o.rewired || o.deeds.length) {
      if (!this.touched) this.waiting = now;
      this.touched = true;
      this.handled = now;
      this.outdated = true;
      this.rewound ||= o.rewound;
      this.startOver();
    }
    for (const d of o.deeds) {
      if (!deed(d)) continue;
      const key = `${d.part.id} ${d.what}`;
      // (Turning a knob comes as many small steps: what counts is where it began.)
      this.deeds.set(key, { ...d, from: this.deeds.get(key)?.from ?? d.from });
    }
    for (const { coil, cap, volts } of o.rings)
      this.coil = `${names([coil, cap])} ring like a bell, with up to ${V(volts)}`;
    for (const { part, volts } of o.kicks) {
      if (this.known.has('kick')) break;
      this.known.add('kick');
      this.coil = `${name(part)} kicks back with ${V(volts)}`;
    }
  }

  private news(o: Observer): News[] {
    const { parts } = o.moment!;
    const seen = parts.some(obvious);
    const beats = parts.some((p) => obvious(p) && o.beat(p.id));
    const news: News[] = [];
    // (Gone, or broken: if it comes back, that is news.)
    for (const id of this.told.keys()) if (!o.states.has(id)) this.told.delete(id);
    for (const part of parts) {
      const state = o.states.get(part.id);
      const rest = AT_REST[part.type];
      if (!state || !rest) continue;
      const hz = o.beat(part.id);
      // When a light blinks, nobody needs to hear that the chip behind it does so, too.
      if ((beats || (hz && seen)) && !obvious(part) && !this.touched) continue;
      const told = this.told.get(part.id) ?? { is: rest, much: 0, hz: 0, first: true };
      // What a meter shows changes all the time. Only a jump that somebody caused is news.
      if (!this.touched && (part.type === 'flag' || (part.type === 'meter' && !told.first))) {
        this.told.set(part.id, { ...state, hz });
        continue;
      }
      const phrase = change(o, part, told, this.touched);
      if (phrase) news.push({ part, phrase, told: { ...state, hz } });
    }
    return news.sort((a, b) => order(a) - order(b));
  }

  /** What was done by hand and hasn't been told yet is done with. */
  private forget(): void {
    this.deeds.clear();
    this.touched = false;
    this.rewound = false;
    this.waiting = null;
    this.coil = null;
  }

  /** The circuit is another one now: there may be something new to remark. */
  private startOver(): void {
    this.known.clear();
    this.remarks = 0;
  }

  private speak(text: string, now: number, calm: boolean): string {
    this.spoke = now;
    this.needs = reading(text);
    this.calm = calm;
    this.outdated = false;
    return text;
  }

  /** What was done by hand, in a clause. */
  private cause(): string | null {
    if (this.rewound) return 'we are back in time';
    const all = [...this.deeds.values()];
    const deeds = all.filter((d) => d.from !== d.to);
    const parts = [...new Set(deeds.map((d) => d.part))];
    if (parts.length > 1) return `${names(parts)} are changed`;
    if (deeds.length) return deed(deeds.at(-1)!);
    const tap = all.find((d) => d.what === 'pressed' && !d.to);
    return tap ? `${name(tap.part)} is pressed for a moment` : null;
  }

  /** What was done by hand, and what is different now. */
  private compose(o: Observer, news: News[]): string {
    const cause = this.cause();
    const turns = together(o, news);
    const effects = turns ? [turns] : clauses(news);
    if (this.coil) effects.push(this.coil);
    const [first] = effects;
    const fresh = [...this.deeds.values()].find((d) => d.what === 'replaced');
    if (fresh && this.deeds.size === 1) {
      const its = name(fresh.part);
      if (first?.startsWith(`${its} `)) return sentences([`the new ${first}`, ...effects.slice(1)]);
      if (!first && fresh.part.type !== 'meter') return `${its} is as good as new.`;
    }
    if (!cause) return sentences(effects);
    if (effects.length) return sentences([cause, ...effects]);
    const pressed = [...this.deeds.values()].at(-1);
    const still = o.moment!.parts.find((p) => ['shines', 'turns', 'beeps', 'hums'].includes(o.is(p)));
    if (pressed?.what === 'pressed' && !pressed.to && still)
      return sentences([`${cause}, but ${name(still)} goes on as before`]);
    const flow = felt(this.flow, o.moment);
    return sentences(flow ? [cause, flow] : [`${cause}, but nothing else seems to change`]);
  }

  /** Nothing changes: time for a closer look. */
  private remark(o: Observer, now: number): string | null {
    const read = this.outdated ? Math.min(LEAST, this.needs) : this.needs;
    if (this.remarks >= REMARKS || now - Math.max(this.spoke! + read, this.handled) < PAUSE) return null;
    for (const s of o.states.values())
      if (['fills', 'empties', 'speeds up', 'slows'].includes(s.is)) return null;
    for (const { key, text } of facts(o)) {
      if (this.known.has(key) || this.said.has(text)) continue;
      this.known.add(key);
      this.said.add(text);
      this.remarks++;
      return this.speak(text, now, true);
    }
    this.remarks = REMARKS;
    return null;
  }
}
