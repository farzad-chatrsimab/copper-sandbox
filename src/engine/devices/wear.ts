/**
 * What running does to a part over time: how warm it is ({@link Thermal}), and slow-moving
 * readings of how hard it is being pushed ({@link Gauge}).
 */
import { ROOM, type HeatSpec } from '../parts/heat';

/** How long the average power looks back (s). */
const TAU_WATTS = 0.25;
/** How long the smoke of a part that just burned out hangs around (s). */
const TAU_PUFF = 1.5;

/** The temperature of one part: a single lump of heat (see ../parts/heat). */
export class Thermal {
  celsius = ROOM;
  /** Average heat lately (W). */
  watts = 0;
  /** Smoke left over from burning out: 1 at that moment, then fading. */
  puff = 0;
  private doubt = false;

  constructor(public spec: HeatSpec) {}

  /**
   * Let `h` seconds pass with this many watts of heat going in. Exact for constant power,
   * whatever the step size. True when the part just got hotter than it can take.
   */
  step(watts: number, h: number, broken: boolean): boolean {
    const { rth, tau, fail } = this.spec;
    let target = ROOM + rth * Math.max(0, watts);
    // What is left of a broken part (a melted short, say) goes on cooking but not past its end.
    if (broken) target = Math.min(target, fail);
    this.celsius = target + (this.celsius - target) * Math.exp(-h / tau);
    if (this.doubt) this.watts = Math.min(this.watts, watts);
    this.doubt = false;
    this.watts = watts + (this.watts - watts) * Math.exp(-h / TAU_WATTS);
    if (this.puff > 0) this.puff = this.puff < 1e-3 ? 0 : this.puff * Math.exp(-h / TAU_PUFF);
    return !broken && this.celsius > fail;
  }

  /** How much it is smoking: 0 not at all, 1 about to go (or just gone). */
  get smoke(): number {
    const { smoke, fail } = this.spec;
    return Math.max(this.puff, Math.min(1, Math.max(0, (this.celsius - smoke) / (fail - smoke))));
  }

  /** The circuit was changed: if less heat goes in now, forget the average so far. */
  recheck(): void {
    this.doubt = true;
  }

  /** How far it is above the room, as a fraction of what it is built for. */
  get ratio(): number {
    return (this.celsius - ROOM) / (this.spec.max - ROOM);
  }

  /** A brand-new part, at room temperature. */
  renew(): void {
    this.celsius = ROOM;
    this.watts = 0;
    this.puff = 0;
  }

  save(): number[] {
    return [this.celsius, this.watts, this.puff];
  }

  load(d: number[]): void {
    this.celsius = d[0] ?? ROOM;
    this.watts = d[1] ?? 0;
    this.puff = d[2] ?? 0;
  }
}

/**
 * A needle that rises quickly and falls back slowly, like a peak-reading meter: short blips
 * don't move it much, and something that keeps happening (a blinking LED) holds it up.
 */
export class Gauge {
  value = 0;
  private doubt = false;

  constructor(
    /** Time constants going up and coming down (s). */
    private readonly rise: number,
    private readonly fall: number,
  ) {}

  /** The circuit was changed: if things look better at the next step, believe it at once. */
  recheck(): void {
    this.doubt = true;
  }

  step(x: number, h: number): void {
    if (this.doubt) this.value = Math.min(this.value, x);
    this.doubt = false;
    this.value = x + (this.value - x) * Math.exp(-h / (x > this.value ? this.rise : this.fall));
  }
}
