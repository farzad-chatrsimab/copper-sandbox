/**
 * Somebody who watches the bench while it runs, tells what is happening there and notices when
 * something is worth seeing. The simulation shows up here one {@link Moment} at a time.
 */
import type { Diagnostic } from '../../engine';
import { Explorer } from './discoveries';
import type { Moment } from './moment';
import { Narrator } from './narrator';
import { Observer } from './observer';

export { DISCOVERIES, DISCOVERY_GROUPS, findDiscovery, type Discovery } from './discoveries';
export { Moment } from './moment';
export { bare } from './phrases';

/** What came of one look at the bench. */
export interface Seen {
  /** The power has just been switched on, or time went back to the very start. */
  fresh: boolean;
  /** What the narrator says now (markup of rich.ts), or null when there is nothing new. */
  line: string | null;
  /** Discoveries in this look, and what there is to add about this very circuit. */
  found: { id: string; more: string }[];
}

export class Story {
  readonly observer = new Observer();
  private readonly narrator = new Narrator();
  private readonly explorer = new Explorer();
  private telling = false;

  /** `now` is the real time (ms); `tell` says whether anybody wants to hear about it. */
  look(moment: Moment | null, now: number, tell = true): Seen {
    const { observer, narrator } = this;
    if (!moment) {
      observer.reset();
      narrator.reset();
      this.telling = false;
      return { fresh: true, line: null, found: [] };
    }
    const first = !observer.moment;
    observer.look(moment);
    // Whoever begins to listen in the middle of things doesn't want to hear old news.
    if (tell && !this.telling && !first) narrator.join(observer);
    this.telling = tell;
    return {
      fresh: observer.fresh,
      line: tell ? narrator.look(observer, now) : null,
      found: this.explorer.look(observer),
    };
  }

  /** There was nothing new to look at, but there may be something left to say. */
  wait(now: number): string | null {
    return this.telling ? this.narrator.wait(this.observer, now) : null;
  }

  /** A part broke, and why. */
  broke(part: string, why: Diagnostic): void {
    const label = this.observer.moment?.part(part)?.label ?? '';
    this.observer.broke(part, why);
    if (this.telling) this.narrator.broke(why, label);
  }
}
