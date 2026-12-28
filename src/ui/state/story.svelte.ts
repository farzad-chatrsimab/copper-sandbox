/**
 * What the page makes of what is noticed on the bench: the narrator's lines, and a word about each
 * discovery that is new.
 */
import { sfx } from '../../audio/sfx';
import { DISCOVERIES, findDiscovery, Moment, Story, type Discovery } from '../../content/story';
import { progress } from './progress.svelte';
import { reader } from './reader.svelte';
import { settings } from './settings.svelte';
import { sim } from './sim.svelte';

export interface Found {
  discovery: Discovery;
  /** What there is to add about this very circuit. */
  more: string;
  /** How many that makes. */
  count: number;
}

/** So many of the narrator's lines can be read again. */
const KEPT = 20;
/** How long a discovery stays when others are waiting. It can be read on its page later (ms). */
const SHORT = 6000;
/** Between two discoveries, there is a moment of peace (ms). */
const PEACE = 700;

/** The discoveries made so far. (Some may have been called something else in an older version.) */
export const discovered = (): Discovery[] => DISCOVERIES.filter((d) => progress.data.found.includes(d.id));

class StoryStore {
  /** What the narrator said since the power was switched on. The last line is the newest. */
  lines = $state.raw<string[]>([]);
  /** The discovery that is on show. */
  shown = $state.raw<Found | null>(null);

  private readonly story = new Story();
  private waiting: Found[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When it came (ms). */
  private since = 0;

  constructor() {
    sim.onbreak.add((part, why) => this.story.broke(part, why));
  }

  /** Have a look at the bench: for each picture that comes from the simulation, or when it ends. */
  look(): void {
    const { live, speed } = sim;
    const moment = live && new Moment(live.frame, live.netlist, speed);
    const { fresh, line, found } = this.story.look(moment, performance.now(), settings.data.narration);
    if (fresh && this.lines.length) this.lines = [];
    this.tell(line);
    for (const f of found) this.discover(f.id, f.more);
  }

  /** There is no new picture (while time stands still, for example). Is there anything left to say? */
  wait(): void {
    this.tell(this.story.wait(performance.now()));
  }

  private tell(line: string | null): void {
    if (line) this.lines = [...this.lines.slice(1 - KEPT), line];
  }

  /** Something was noticed. That is only news if it is the first time. */
  discover(id: string, more = ''): void {
    const discovery = findDiscovery(id);
    if (!discovery || !progress.find(id) || !settings.data.discoveries) return;
    this.waiting.push({ discovery, more, count: discovered().length });
    // (One at a time, but nobody has to wait for long.)
    if (this.shown && this.timer) this.after(this.since + SHORT - performance.now(), () => this.dismiss());
    else if (!this.shown && !this.timer) this.next();
  }

  /** Seen: on to the next one. */
  dismiss(): void {
    this.shown = null;
    this.after(PEACE, () => this.next());
  }

  /** Somebody is still reading it (or not any more). */
  hold(on: boolean): void {
    if (!this.shown) return;
    if (on) this.after(Infinity, () => {});
    else this.after(2500, () => this.dismiss());
  }

  private next(): void {
    this.timer = null;
    // (Nobody would see it behind a page of the Field Guide.)
    if (reader.id && this.waiting.length) return this.after(PEACE, () => this.next());
    const next = this.waiting.shift();
    if (!next) return;
    this.shown = next;
    this.since = performance.now();
    sfx.play('discovery');
    const { title, text } = next.discovery;
    const reading = 2500 + 50 * (title.length + text.length + next.more.length);
    this.after(this.waiting.length ? SHORT : reading, () => this.dismiss());
  }

  private after(ms: number, then: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = ms === Infinity ? null : setTimeout(then, ms);
  }
}

export const story = new StoryStore();
