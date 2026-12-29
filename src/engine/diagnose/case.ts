/** One part in trouble, and the tools to look into it. */
import type { Facts } from '../devices';
import type { CompiledPart } from '../netlist';
import { damageOf } from '../parts/damage';
import type { Moment, Simulator } from '../sim/simulator';
import type { FixAction, PartChange, Props } from '../types';
import { eValues } from '../units';
import { followCurrent, inSeries } from './trace';
import { EXTRA, Scene, type Change, type Trial } from './whatif';
import { an, nextUp, ohm, rating, ratingFor } from './words';

/** What to measure on a trial: 1 or less is fine. */
export type Read = (t: Trial) => number;

export interface ResistorOptions {
  /** The leg to put a new one at (leg 0 unless told otherwise). */
  leg?: number;
  /**
   * The resistor to change. Left out: one already in series, if there is one and changing it
   * helps. Null: add one.
   */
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

/** Parts that let more through in bright light. */
const LIT: ReadonlySet<string> = new Set(['ldr', 'solar', 'phototransistor']);

/** The range to look for a resistor in (Ω): from a bit of wire to the biggest in the drawer. */
const LEAST = 1e-3;
const MOST = 10e6;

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

  /** Whether `read` is still over 1, at this moment or in the end, with some changes made. */
  still(read: Read, changes: Change[]): boolean {
    const t = this.scene.try(changes);
    t.preheat(this.id);
    return (t.now() && read(t) > 1) || (t.settle() && read(t) > 1);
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
      if (LIT.has(p.type)) settings.push({ part: p.id, props: { lux: 1e5 } });
    }
    // It has to be enough at the top and at the bottom of a wave as well.
    for (const p of this.scene.netlist.parts)
      if (p.type === 'generator') for (const hold of [1, -1]) settings.push({ part: p.id, props: { hold } });
    const base = o.with ?? [];
    const judged = this.judge(read, base);
    const t = this.scene.try(swap ? base : [...base, { part: this.id, leg: o.leg ?? 0, series: LEAST }]);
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
        t.set(s.part, { hold: 0, ...before });
      }
      return { load, heat };
    };
    /** The smallest value that does it (null: not even the biggest one). */
    const enough = (): number | null => {
      let lo = LEAST;
      let hi = MOST;
      if (!(at(hi).load <= 1)) return null;
      if (at(lo).load <= 1) return lo;
      while (hi / lo > 1.0005) {
        const mid = Math.sqrt(lo * hi);
        if (at(mid).load <= 1) hi = mid;
        else lo = mid;
      }
      return hi;
    };
    let exact = enough();
    // It doesn't help here, but one at another leg may.
    if (exact === null) return swap && !o.swap ? this.resistor(read, { ...o, swap: null }) : null;
    // Something else may be dragging a battery down right now. That won't last (it breaks, or
    // gets mended), and then the resistor has to do with all of the battery's volts.
    t.set(id, { ohms: exact });
    judged(t);
    const amps = Math.abs(t.amps(id, 'a'));
    const { netlist, moment } = this.scene;
    const tired = netlist.parts
      .filter((p) => p.type === 'battery')
      .map((p) => ({ battery: p, ...t.dragged(p.id, id) }))
      .filter((p) => p.share > 0.1);
    /** Volts that will come back, as far as they aren't in the answer yet. */
    let back = 0;
    for (const { battery, volts } of tired) {
      settings.push({ part: battery.id, props: { rint: 0 } });
      const fresh = enough();
      if (fresh !== null) {
        exact = fresh;
        continue;
      }
      // With a base straight across it, a battery that never gives in has no solution.
      settings.pop();
      if (followCurrent(netlist, moment.amps, this.part).includes(battery)) back += volts;
    }
    // There is no trouble to begin with.
    if (exact === LEAST) return null;
    // The part is at its limit already: the resistor gets all of what comes back.
    if (back && amps > 1e-6) exact += back / amps;
    // The next standard value up that can also stand its own heat.
    for (const ohms of eValues(nextUp(Math.max(1, exact)), MOST)) {
      const { load, heat } = at(ohms);
      const watts = ratingFor(back ? Math.max(heat, (amps * exact) ** 2 / ohms) : heat);
      if (load <= 1.05 && watts) return { swap, exact, ohms, watts };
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
        label: `Get ${this.extra(r)}`,
        type: 'resistor',
        props: { ohms: r.ohms, watts: r.watts },
      };
    return this.change(`${this.advise(r)}${what && ` and ${what}`}`, [this.swapped(r), ...also]);
  }

  /** Give the resistor that is already there its new value (and size, if it needs a bigger one). */
  swapped(r: ResistorFix): PartChange {
    const watts = Math.max(r.watts, r.swap!.props.watts as number);
    return { part: r.swap!.id, props: { ohms: r.ohms, watts } };
  }

  /** The same resistor as a change to try out, at a leg of this part if it is an extra one. */
  fitted(r: ResistorFix, leg = 0): Change {
    return r.swap ? { part: r.swap.id, props: { ohms: r.ohms } } : { part: this.id, leg, series: r.ohms };
  }

  /** "Put a 390 Ω resistor in series with it" or "Change R1 to 390 Ω". */
  advise(r: ResistorFix, where = 'in series with it'): string {
    return r.swap
      ? `Change ${r.swap.label} to ${ohm(r.ohms)}${this.power(r)}`
      : `Put ${this.extra(r)} ${where}`;
  }

  /** "a 390 Ω resistor". */
  extra(r: ResistorFix): string {
    return an(`${ohm(r.ohms)}${this.power(r)} resistor`);
  }

  /** ", 1 W" when a resistor has to be bigger than the usual quarter watt. */
  private power(r: ResistorFix): string {
    return r.watts > Math.max(0.25, (r.swap?.props.watts as number | undefined) ?? 0)
      ? `, ${rating(r.watts)}`
      : '';
  }
}
