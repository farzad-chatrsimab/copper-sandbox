/**
 * How high everything is in the picture of the charges at this moment: the volts of every net on
 * a scale that suits the circuit. Nets with (almost) the same voltage are kept a little apart where
 * they would lie on top of each other.
 *
 * All of it moves smoothly: the scale because it changes with the circuit, and the stretches
 * because two of them that change places would otherwise jump.
 */
import { ZOOM_STEPS } from '../bench/camera';
import { netVolts, swings, type LiveFrame } from '../bench/live';
import type { Terrain } from './terrain';

/** From the lowest voltage to the highest there are at least and at most this many cells. */
const LOWEST = 9;
const HIGHEST = 36;
/** Nor is it steeper than this (height to width). */
const STEEP = 1.5;

/**
 * From the lowest voltage to the highest (cells). Any height will do, so it is the one that fills
 * the window: at the largest size at which everything fits across (`largest` at most), as high as
 * there is `room` left next to the rest (across, and up and down).
 */
export function tall(
  terrain: Terrain,
  window: { w: number; h: number },
  [across, down]: [number, number],
  largest: number,
): number {
  for (const zoom of ZOOM_STEPS.toReversed()) {
    if (zoom > largest || (terrain.w + across + 2) * zoom > window.w) continue;
    const h = Math.floor(window.h / zoom - down - 2);
    if (h >= LOWEST) return Math.max(LOWEST, Math.min(HIGHEST, Math.round(terrain.w * STEEP), h));
  }
  return LOWEST;
}

/** Different nets that lie above each other are at least this far apart (cells). */
export const CLOSE = 0.6;

/** Round numbers for the end of a scale. */
const ROUND = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];

/** The next round number of volts from `v` on. */
export function roundUp(v: number): number {
  if (!(v > 0)) return 0;
  const decade = 10 ** Math.floor(Math.log10(v));
  return (ROUND.find((r) => r * decade >= v * 0.9999) ?? 10) * decade;
}

/** Marks for a scale: round numbers, not more than `most` of them. */
export function marks(lo: number, hi: number, most: number): number[] {
  const raw = (hi - lo) / most;
  const decade = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((s) => s * decade >= raw * 0.9999) ?? 10) * decade;
  const out: number[] = [];
  // (Adding 0 makes a plain 0 of −0.)
  for (let k = Math.ceil(lo / step - 1e-6); k * step <= hi + step * 1e-6; k++) out.push(k * step + 0);
  return out;
}

/** The lowest and the highest voltage there is to show (what is too quick to see counts as well). */
function reachOf(terrain: Terrain, live: LiveFrame): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const l of terrain.levels) {
    const v = netVolts(live, l.net);
    const [a, b] = swings(live, l.net) ?? [v, v];
    if (a < lo) lo = a;
    if (b > hi) hi = b;
  }
  return [lo, hi];
}

/** Things settle in about this long, and a scale that is too big shrinks after this long (s). */
const SETTLE = 0.07;
const RESCALE = 0.25;
const PATIENCE = 1.2;
/** Closer than this is there (cells). */
const THERE = 0.02;

export class Relief {
  /** How far down every level is (cells; 0 is the top of the scale). */
  y = new Float64Array(0);
  /** The ends of the scale (V). */
  lo = 0;
  hi = 1;
  /** Cells from the top of the scale to the bottom. */
  h = 11;
  /** Drawn for electrons: they fall towards +, so everything is upside down. */
  upside = false;

  private terrain: Terrain | null = null;
  private goalLo = 0;
  private goalHi = 1;
  /** How long a smaller scale would have done. */
  private spare = 0;

  /** Where a voltage is on the scale. */
  at(volts: number): number {
    const down = this.upside ? volts - this.lo : this.hi - volts;
    return (down / (this.hi - this.lo)) * this.h;
  }

  /**
   * Move towards what a frame says. Without `seconds` it is there at once.
   * True when there is still some way to go.
   */
  settle(terrain: Terrain, live: LiveFrame | null, upside: boolean, seconds: number | null): boolean {
    let jump = seconds === null || this.upside !== upside;
    if (this.terrain !== terrain) {
      // Parts that are still there keep their height.
      const before = this.terrain;
      const y = new Float64Array(terrain.levels.length).fill(NaN);
      if (before && !jump)
        terrain.levels.forEach((l, k) => {
          const old = before.levelOf.get(l.net);
          if (old !== undefined) y[k] = this.y[old]!;
        });
      this.y = y;
      this.terrain = terrain;
      jump ||= !before;
    }
    this.upside = upside;
    this.rescale(terrain, live, jump ? null : seconds);

    const goal = this.goals(terrain, live);
    const pace = jump ? 1 : 1 - Math.exp(-seconds! / SETTLE);
    let moving =
      Math.abs(this.goalLo - this.lo) + Math.abs(this.goalHi - this.hi) > 1e-3 * (this.hi - this.lo);
    goal.forEach((g, k) => {
      const now = this.y[k]!;
      if (Number.isNaN(now) || Math.abs(g - now) < THERE) this.y[k] = g;
      else {
        this.y[k] = now + (g - now) * pace;
        moving = true;
      }
    });
    return moving && !jump;
  }

  private rescale(terrain: Terrain, live: LiveFrame | null, seconds: number | null): void {
    const [low, high] = live ? reachOf(terrain, live) : [0, 1];
    const need = Math.max(1, high - low);
    const lo = low < -0.02 * need ? -roundUp(-low) : 0;
    const hi = high > 0.02 * need || lo === 0 ? roundUp(Math.max(high, lo === 0 ? 1 : 0)) : 0;
    const smaller = hi - lo < (this.goalHi - this.goalLo) * 0.999;
    const fits = lo >= this.goalLo && hi <= this.goalHi;
    this.spare = smaller && fits && seconds !== null ? this.spare + seconds : 0;
    // It grows at once, but only shrinks when the space has been empty for a while.
    if (seconds === null || !fits || this.spare > PATIENCE) {
      const patient = fits || seconds === null;
      this.goalLo = patient ? lo : Math.min(lo, this.goalLo);
      this.goalHi = patient ? hi : Math.max(hi, this.goalHi);
      this.spare = 0;
    }
    const pace = seconds === null ? 1 : 1 - Math.exp(-seconds / RESCALE);
    this.lo += (this.goalLo - this.lo) * pace;
    this.hi += (this.goalHi - this.hi) * pace;
  }

  /** Where every level should be. */
  private goals(terrain: Terrain, live: LiveFrame | null): Float64Array {
    const { levels } = terrain;
    const goal = new Float64Array(levels.length);
    const zero = this.at(0);
    levels.forEach((l, k) => {
      const v = live ? netVolts(live, l.net) : l.rest;
      goal[k] = this.at(Number.isFinite(v) ? v : 0);
    });
    // From 0 V outwards, everything makes way for what is there already.
    const up = this.upside ? 1 : -1;
    const turn = levels
      .map((_, k) => k)
      .sort((p, q) => Math.abs(goal[p]! - zero) - Math.abs(goal[q]! - zero) || p - q);
    const placed: number[] = [];
    for (const k of turn) {
      const l = levels[k]!;
      const away = Math.abs(goal[k]! - zero) < 1e-9 ? up : Math.sign(goal[k]! - zero);
      const near = placed
        .filter((j) => levels[j]!.x0 < l.x1 + 0.2 && levels[j]!.x1 > l.x0 - 0.2)
        .sort((p, q) => (goal[p]! - goal[q]!) * away);
      for (const j of near)
        if (Math.abs(goal[j]! - goal[k]!) < CLOSE - 1e-9) goal[k] = goal[j]! + away * CLOSE;
      placed.push(k);
    }
    return goal;
  }
}
