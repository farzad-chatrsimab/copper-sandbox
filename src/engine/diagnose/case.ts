/** One part in trouble, and the tools to look into it. */
import type { Facts } from '../devices';
import type { CompiledPart } from '../netlist';
import { damageOf } from '../parts/damage';
import type { Moment, Simulator } from '../sim/simulator';
import type { FixAction, PartChange, Props } from '../types';
import { eValues } from '../units';
import { inSeries } from './trace';
import { EXTRA, Scene, type Change, type Trial } from './whatif';
import { an, nextUp, ohm, rating, ratingFor } from './words';

/** What to measure on a trial: 1 or less is fine. */
export type Read = (t: Trial) => number;

export interface ResistorOptions {
  /** The leg to put a new one at (leg 0 unless told otherwise). */
  leg?: number;
  /** The resistor to change. Left out: one already in series, if there is one. Null: add one. */
  swap?: CompiledPart | null;
  /** Other changes made at the same time. */
  with?: Change[];
  /** Settings it has to cope with (a knob at either end, bright light). */
  settings?: { part: string; props: Props }[];
}

/** A resistor that would have kept the part out of trouble. */
export interface ResistorFix {
  /** The resistor to change, or null for an extra one. */
  swap: CompiledPart | null;
  /** The value that would be exactly right, and the standard one to use. */
  exact: number;
  ohms: number;
  watts: number;
}

export class Case {
  readonly scene: Scene;
  readonly part: CompiledPart;

  constructor(
    sim: Simulator,
    moment: Moment,
    part: string,
    readonly facts: Facts,
    /** It broke (otherwise it is only suffering). */
    readonly broken: boolean,
  ) {
    this.scene = new Scene(sim, moment, part);
    this.part = this.scene.part(part);
  }

  get id(): string {
    return this.part.id;
  }

  /** "LED1". */
  get name(): string {
    return this.part.label;
  }

  /** Pick the wording for a part that broke, or for one that is only suffering. */
  say(broke: string, suffers: string): string {
    return this.broken ? broke : suffers;
  }

  leg(name: string): number {
    return this.part.legs.findIndex((l) => l.name === name);
  }

  /** Working parts whose current is the same as this one's, nearest first. */
  series(): CompiledPart[] {
    const nl = this.scene.netlist;
    const all = this.part.legs.flatMap((_, i) => inSeries(nl, this.part, i));
    return [...new Set(all)].filter((p) => p !== this.part && !damageOf(p.type, p.props));
  }

  /**
   * How to judge a change: by how things end up, if the trouble would still be there then;
   * otherwise (something was switching or discharging) by that very moment.
   */
  judge(read: Read, changes: Change[] = []): Read {
    const t = this.scene.try(changes);
    t.preheat(this.id);
    const now = t.now() ? read(t) : 0;
    const later = t.settle() ? read(t) : 0;
    const settles = later >= now / 2;
    return (q) => ((settles ? q.settle() : q.now()) ? read(q) : Infinity);
  }

  /**
   * The resistor that brings `read` down to 1: a new value for one already in series with
   * the part, or an extra one. Null when no resistor in the drawer does it.
   */
  resistor(read: Read, o: ResistorOptions = {}): ResistorFix | null {
    const path = this.series();
    const swap = o.swap !== undefined ? o.swap : (path.find((p) => p.type === 'resistor') ?? null);
    const id = swap?.id ?? EXTRA;
    const settings = [...(o.settings ?? [])];
    for (const p of path) {
      if (p.type === 'pot') for (const turn of [0, 1]) settings.push({ part: p.id, props: { turn } });
      if (p.type === 'ldr') settings.push({ part: p.id, props: { lux: 1e5 } });
    }
    const base = o.with ?? [];
    const judged = this.judge(read, base);
    const t = this.scene.try(swap ? base : [...base, { part: this.id, leg: o.leg ?? 0, series: 1 }]);
    t.preheat(this.id);
    /** The worst it gets with this resistor, and the heat in the resistor then. */
    const at = (ohms: number): { load: number; heat: number } => {
      t.set(id, { ohms });
      let load = judged(t);
      let heat = t.heat(id);
      for (const s of settings) {
        const before = this.scene.part(s.part).props;
        t.set(s.part, s.props);
        load = Math.max(load, judged(t));
        heat = Math.max(heat, t.heat(id));
        t.set(s.part, before);
      }
      return { load, heat };
    };
    const most = 10e6;
    let lo = 1;
    let hi = most;
    // Even the biggest one doesn't help, or the trouble isn't there to begin with.
    if (!(at(hi).load <= 1) || at(lo).load <= 1) return null;
    while (hi / lo > 1.0005) {
      const mid = Math.sqrt(lo * hi);
      if (at(mid).load <= 1) hi = mid;
      else lo = mid;
    }
    // The next standard value up that can also stand its own heat.
    for (const ohms of eValues(nextUp(hi), most)) {
      const { load, heat } = at(ohms);
      const watts = ratingFor(heat);
      if (load <= 1.05 && watts) return { swap, exact: hi, ohms, watts };
    }
    return null;
  }

  // ------------------------------------------------------------ buttons

  /** Change some parts (and replace this one, if it broke). */
  change(label: string, changes: PartChange[]): FixAction {
    if (!this.broken || changes.some((c) => c.part === this.id)) return { kind: 'change', label, changes };
    return {
      kind: 'change',
      label: `${label} and replace ${this.name}`,
      changes: [...changes, { part: this.id }],
    };
  }

  /**
   * The button that goes with a resistor worked out by {@link resistor}. When it means
   * changing one that is already there, `also` can be done in the same go.
   */
  fit(r: ResistorFix, also: PartChange[] = [], what = ''): FixAction {
    if (!r.swap)
      return {
        kind: 'place',
        label: `Get ${an(`${ohm(r.ohms)}${this.power(r)} resistor`)}`,
        type: 'resistor',
        props: { ohms: r.ohms, watts: r.watts },
      };
    const watts = Math.max(r.watts, r.swap.props.watts as number);
    return this.change(`${this.advise(r)}${what && ` and ${what}`}`, [
      { part: r.swap.id, props: { ohms: r.ohms, watts } },
      ...also,
    ]);
  }

  /** "Put a 390 Ω resistor in series with it" or "Change R1 to 390 Ω". */
  advise(r: ResistorFix, where = 'in series with it'): string {
    return r.swap
      ? `Change ${r.swap.label} to ${ohm(r.ohms)}${this.power(r)}`
      : `Put ${an(`${ohm(r.ohms)}${this.power(r)} resistor`)} ${where}`;
  }

  /** ", 1 W" when a resistor has to be bigger than the usual quarter watt. */
  private power(r: ResistorFix): string {
    return r.watts > Math.max(0.25, (r.swap?.props.watts as number | undefined) ?? 0)
      ? `, ${rating(r.watts)}`
      : '';
  }
}
