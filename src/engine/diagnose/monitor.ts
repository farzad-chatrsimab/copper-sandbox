/**
 * Keeps an eye on a running circuit and says which parts are being pushed too hard (or are
 * in the wrong way round), before they break. Warnings come and go with the trouble; they
 * don't flicker, and their numbers only change when things get noticeably worse.
 */
import type { Strain } from '../devices';
import type { Simulator } from '../sim/simulator';
import type { Diagnostic } from '../types';
import { Case } from './case';
import { explain } from './explain';

/** A warning starts a little over the limit and stops a little under it. */
const ON = 1.05;
const OFF = 0.95;
/** Rewrite a warning when its main number has grown by this much. */
const WORSE = 1.1;
/** Looks to wait for a moment when it is really happening (a blinking LED is off half the time). */
const PATIENCE = 30;
/** Looks a warning gets to prove itself again after the circuit was changed. */
const DOUBT = PATIENCE + 5;

interface Watch {
  /** How bad it was when it was last explained (0 = that has yet to be done). */
  level: number;
  /** The reading at the last look. */
  last: number;
  waited: number;
  /** Looks left to see the trouble again (0 = there is no doubt about it). */
  doubt: number;
  diagnostic: Diagnostic | null;
}

export class Monitor {
  private readonly watches = new Map<string, Watch>();

  /**
   * The warnings right now, oldest first. Too much current and the heat that comes of it are
   * two readings of one trouble: what goes by the same title is only listed once.
   */
  get list(): Diagnostic[] {
    const list = [...this.watches.values()].flatMap((w) => w.diagnostic ?? []);
    return list.filter((d, i) => list.findIndex((q) => q.title === d.title) === i);
  }

  /**
   * Look at the circuit. True when the list changed. `final`: time stands still, so there
   * is no point in waiting for anything to show itself; go by this moment alone.
   */
  look(sim: Simulator, final = false): boolean {
    let changed = false;
    const seen = new Set<string>();
    for (const { device, strain } of sim.strains()) {
      const key = `${device.id} ${strain.code}`;
      const w = this.watches.get(key);
      if (strain.ratio < (w && !w.doubt ? OFF : ON)) continue;
      seen.add(key);
      const watch = w ?? { level: 0, last: 0, waited: 0, doubt: 0, diagnostic: null };
      if (!w) this.watches.set(key, watch);
      if (this.write(sim, device.id, strain, watch, final)) changed = true;
    }
    for (const [key, w] of this.watches) {
      const sure = seen.has(key) && !w.doubt;
      if (sure || (w.doubt && --w.doubt && !final)) continue;
      // It stopped, or the change to the circuit cured it.
      if (w.diagnostic) changed = true;
      w.diagnostic = null;
      w.doubt = 0;
      if (!seen.has(key)) this.watches.delete(key);
    }
    return changed;
  }

  /** Explain a strain if it is new or has grown. True when that changed what it says. */
  private write(sim: Simulator, part: string, strain: Strain, w: Watch, final: boolean): boolean {
    const fading = strain.ratio < w.last;
    w.last = strain.ratio;
    const heat = strain.code === 'overheating';
    // Heat creeps up for a while; the watts behind it say where it is going.
    const level = heat ? strain.facts.watts! : strain.ratio;
    if (level <= w.level * WORSE) return false;
    if (!strain.now) {
      // Hot, but with less heat going in: it is cooling down.
      if (heat) return false;
      // A flash that is over by now: the needle is only falling back.
      if (!final && (fading || w.waited++ < PATIENCE)) return false;
    }
    w.level = level;
    w.waited = 0;
    w.doubt = 0;
    const before = w.diagnostic;
    const d = explain(new Case(sim, sim.moment(), part, strain.facts, false), strain.code);
    // Several LEDs in a row suffer the same current: the first one speaks for all of them.
    w.diagnostic = d?.parts?.[0] === part ? d : null;
    // It dates from when it started, however often it is rewritten.
    if (w.diagnostic) w.diagnostic.time = before?.time ?? sim.t;
    return JSON.stringify(w.diagnostic) !== JSON.stringify(before);
  }

  /** The circuit was changed: every warning has to prove itself again. */
  refresh(): void {
    for (const w of this.watches.values()) {
      w.level = 0;
      w.waited = 0;
      w.doubt = DOUBT;
    }
  }

  /** Forget everything (switched off and on again, or another circuit). */
  clear(): void {
    this.watches.clear();
  }
}
