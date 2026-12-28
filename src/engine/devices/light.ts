/**
 * Light, both ways: parts with several LEDs in them (an RGB LED, a 7-segment display), and
 * parts that turn light into current (a solar panel, a phototransistor).
 */
import {
  FULL_SUN,
  LED_MAX_CURRENT,
  PHOTO,
  SOLAR,
  SOLAR_DIODE,
  arrayLeds,
  ledDiode,
  type ArrayLed,
} from '../parts/models';
import type { Props } from '../types';
import {
  Device,
  numProp,
  type Alloc,
  type DeviceContext,
  type Facts,
  type Readouts,
  type Stamp,
  type StepInfo,
  type Strain,
} from './device';
import { Limiter, SeriesDiode } from './elements';
import { G_OPEN } from './passive';
import { BACKWARDS, PROOF, overCurrent } from './semis';
import { Thermal, type Gauge } from './wear';

/** One LED of several: its junction, how hot it is and how hard it is being driven. */
interface Light {
  led: ArrayLed;
  /** Position of its leg. */
  leg: number;
  diode: SeriesDiode;
  heat: Thermal;
  /** Current as a fraction of the most it is made for. */
  bright: Gauge;
}

/**
 * Several LEDs with their cathodes on a common leg. Each one lives (and burns out) on its own:
 * lose the red light of an RGB LED and it still does green and blue.
 */
export class LedArray extends Device {
  override nonlinear = true;
  private readonly lights: Light[];
  private readonly common: number;
  /** Which ones have burned out (a bit for each). */
  private lost = 0;
  private readonly backwards = this.gauge(0.3, 0.1);
  /** How long any of them has conducted since it was wired up like this (s). */
  private worked = 0;

  constructor(ctx: DeviceContext, legNames: string[]) {
    super(ctx);
    this.lights = arrayLeds(ctx.type, ctx.props.color).map((led) => ({
      led,
      leg: legNames.indexOf(led.leg),
      diode: new SeriesDiode(ledDiode(led.led)),
      heat: new Thermal(this.thermal!.spec),
      bright: this.gauge(0.05, 2),
    }));
    this.common = legNames.indexOf('com');
    this.lost = this.lostIn(ctx.props);
  }

  /** A broken one that doesn't say which lights are gone has lost them all. */
  private lostIn(props: Props): number {
    if (!this.damage) return 0;
    const all = 2 ** this.lights.length - 1;
    return numProp(props, 'lost', 0) & all || all;
  }

  private alive(n: number): boolean {
    return !(this.lost & (1 << n));
  }

  override setup(alloc: Alloc): void {
    for (const l of this.lights) l.diode.setup(alloc);
  }

  stamp(s: Stamp): void {
    const k = this.nodes[this.common]!;
    this.lights.forEach((l, n) => l.diode.stamp(s, this.nodes[l.leg]!, k, !this.alive(n)));
  }

  private amps(x: Float64Array, l: Light): number {
    return l.diode.current(x, this.nodes[l.leg]!);
  }

  private volts(x: Float64Array, l: Light): number {
    return this.v(x, this.nodes[l.leg]!) - this.v(x, this.nodes[this.common]!);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    // (A second common leg is joined to the first one inside: it shows no current of its own.)
    out.fill(0, o, o + this.nodes.length);
    for (const l of this.lights) {
      const i = this.amps(x, l);
      out[o + l.leg]! += i;
      out[o + this.common]! -= i;
    }
  }

  override heat(x: Float64Array): number {
    return this.lights.reduce((p, l) => p + this.amps(x, l) * this.volts(x, l), 0);
  }

  /** The hardest-working light decides. */
  protected override cooking(x: Float64Array): number {
    return Math.max(...this.lights.map((l) => this.amps(x, l) * this.volts(x, l)));
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h <= 0) return false;
    let broke = false;
    let against = 0;
    this.lights.forEach((l, n) => {
      const i = this.amps(x, l);
      const v = this.volts(x, l);
      l.bright.step(Math.max(0, i) / LED_MAX_CURRENT, info.h);
      if (i > 1e-4) this.worked = Math.min(PROOF, this.worked + info.h);
      against = Math.max(against, -v);
      const gone = l.heat.step(i * v, info.h, !this.alive(n));
      if (!gone) return;
      const facts = this.lightFacts(x, n);
      this.lost |= 1 << n;
      this.fail('burnt', 'lights-burnt', facts, info.t);
      this.props = { ...this.props, ...this.wreckage() };
      broke = true;
    });
    this.backwards.step(this.worked < PROOF ? against / BACKWARDS : 0, info.h);
    // As a whole it is as hot as its hottest light.
    const whole = this.thermal!;
    whole.step(0, info.h, true);
    const hottest = this.lights.reduce((a, b) => (b.heat.celsius > a.heat.celsius ? b : a)).heat;
    whole.celsius = hottest.celsius;
    whole.watts = hottest.watts;
    return broke;
  }

  override wreckage(): Props {
    return { ...super.wreckage(), lost: this.lost };
  }

  /** The numbers of one of the lights. */
  private lightFacts(x: Float64Array, n: number): Facts {
    const l = this.lights[n]!;
    const i = this.amps(x, l);
    return {
      light: n,
      volts: Math.abs(this.volts(x, l)),
      amps: Math.abs(i),
      reverse: i < 0 ? 1 : 0,
      /** How many of them get too much. */
      many: this.lights.filter((q, m) => this.alive(m) && this.amps(x, q) > LED_MAX_CURRENT).length,
      /** How many have burned out already. */
      gone: this.lights.filter((_, m) => !this.alive(m)).length,
    };
  }

  override strains(x: Float64Array): Strain[] {
    let worst = -1;
    this.lights.forEach((l, n) => {
      if (this.alive(n) && !(l.bright.value <= (this.lights[worst]?.bright.value ?? -1))) worst = n;
    });
    if (worst < 0) return [];
    const facts = this.lightFacts(x, worst);
    const amps = facts.reverse ? 0 : facts.amps!;
    const against = Math.max(...this.lights.map((l) => -this.volts(x, l)));
    return [
      overCurrent('lights-overdriven', this.lights[worst]!.bright, { ...facts, amps }, LED_MAX_CURRENT),
      {
        code: 'lights-backwards',
        ratio: this.backwards.value,
        now: true,
        facts: { volts: against, common: this.common },
      },
    ];
  }

  protected override apply(props: Props): boolean {
    arrayLeds(this.type, props.color).forEach((led, n) => {
      const l = this.lights[n]!;
      l.led = led;
      l.diode.set(ledDiode(led.led));
    });
    return true;
  }

  override setProps(props: Props): boolean {
    const ok = super.setProps(props);
    this.lost = this.lostIn(props);
    return ok;
  }

  protected override renew(): void {
    this.lost = 0;
    this.worked = 0;
    for (const l of this.lights) {
      l.diode.j.vd = 0;
      l.heat.renew();
    }
  }

  protected override rewired(): void {
    this.worked = 0;
  }

  protected override save(): number[] {
    return [this.lost, this.worked, ...this.lights.flatMap((l) => [l.diode.j.vd, ...l.heat.save()])];
  }

  protected override load(d: number[]): void {
    this.lost = d[0] ?? 0;
    this.worked = d[1] ?? 0;
    this.lights.forEach((l, n) => {
      const at = 2 + n * 4;
      l.diode.j.vd = d[at] ?? 0;
      l.heat.load(d.slice(at + 1, at + 4));
    });
  }
}

// ------------------------------------------------------------------ solar panel

/** The light on a part, in lux. */
const light = (props: Props, d: number): number => Math.max(0, numProp(props, 'lux', d));

/**
 * A solar panel: light pushes a current round its own junctions, and what the circuit doesn't
 * take goes back through them. That gives the typical curve: nearly the same current up to
 * about 6 V, then a sharp drop. In the dark it is just a row of diodes, so a battery left
 * connected runs down through it.
 */
export class SolarPanel extends Device {
  override nonlinear = true;
  private readonly cells = new SeriesDiode(SOLAR_DIODE);
  private made = 0;
  /** Current being forced in at the + side (A). */
  private readonly back = this.gauge(0.3, 0.3);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    this.made = (SOLAR.isc * light(props, FULL_SUN)) / FULL_SUN;
    return true;
  }

  override setup(alloc: Alloc): void {
    this.cells.setup(alloc);
  }

  stamp(s: Stamp): void {
    const [plus, minus] = this.nodes as [number, number];
    this.cells.stamp(s, plus, minus, !!this.damage);
    if (!this.damage) s.i(minus, plus, this.made * s.srcScale);
  }

  /** Current into the + leg (what it delivers is negative). */
  private into(x: Float64Array): number {
    return this.cells.current(x, this.nodes[0]!) - (this.damage ? 0 : this.made);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = this.into(x);
    out[o] = i;
    out[o + 1] = -i;
  }

  /** Only what the circuit forces into it: the light warms it hardly at all. */
  override heat(x: Float64Array): number {
    return Math.max(0, this.into(x) * (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!)));
  }

  override accept(x: Float64Array, info: StepInfo): boolean {
    if (info.h > 0 && !this.damage) this.back.step(Math.max(0, this.into(x)), info.h);
    return this.warm(x, info);
  }

  override strains(x: Float64Array): Strain[] {
    if (this.damage) return [];
    const facts = this.facts(x);
    const back = this.back.value;
    return [
      ...super.strains(x),
      { code: 'solar-backwards', ratio: back / 5e-3, now: this.into(x) > 0, facts: { ...facts, amps: back } },
    ];
  }

  protected override renew(): void {
    this.cells.j.vd = 0;
  }

  protected override save(): number[] {
    return [this.cells.j.vd];
  }

  protected override load(d: number[]): void {
    this.cells.j.vd = d[0] ?? 0;
  }
}

// ------------------------------------------------------------------ phototransistor

/** Past what the light allows, this many volts more only squeeze out twice the current. */
const V_EARLY = 50;
/** The wrong way round it is a far worse transistor. */
const REVERSED = 0.05;

/** A transistor with a window instead of a base: the light decides how much current it lets through. */
export class PhotoTransistor extends Device {
  override nonlinear = true;
  private k = -1;
  private readonly path = new Limiter(1, 1, 1, 1, 1);

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.apply(ctx.props);
  }

  protected override apply(props: Props): boolean {
    const most = Math.min(PHOTO.most, PHOTO.dark + PHOTO.perLux * light(props, 300));
    Object.assign(this.path, {
      ro: PHOTO.vsat / most,
      most,
      least: most * REVERSED,
      steep: V_EARLY / most,
      steepBack: V_EARLY / (most * REVERSED),
    });
    return true;
  }

  override setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  stamp(s: Stamp): void {
    const [c, e] = this.nodes as [number, number];
    if (this.damage) return s.branch(this.k, c, e, 1 / G_OPEN, 0);
    const p = this.path.piece(s.x[this.k]!);
    s.branch(this.k, c, e, p.r, p.e);
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    out[o] = x[this.k]!;
    out[o + 1] = -x[this.k]!;
  }

  override heat(x: Float64Array): number {
    return x[this.k]! * (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!));
  }

  protected override readouts(): Readouts {
    return this.damage ? {} : { most: this.path.most };
  }
}
