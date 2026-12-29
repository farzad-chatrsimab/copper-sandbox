/**
 * Building blocks shared by device models: a pn junction (with breakdown), and the
 * companion models that turn a capacitor or an inductor into a resistor plus a source for
 * one time step.
 */
import { VT } from '../parts/models';
import { expLim, pnjlim, type Alloc, type Stamp, type StepInfo } from './device';

export interface JunctionParams {
  is: number;
  n: number;
  /** Reverse breakdown voltage (positive); Infinity for none. */
  bv?: number;
  /** Current at the breakdown voltage. */
  ibv?: number;
  /** Sharpness of the breakdown knee (emission coefficient). */
  nbv?: number;
}

/** How many e-folds past the knee of its curve no junction ever gets (20,000 times the current). */
const FAR = 10;

/** A pn junction: I = Is·(e^(V/nVt) − 1), plus an exponential breakdown in reverse. */
export class Junction {
  private is = 0;
  private vte = 0;
  private vcrit = 0;
  private bv = Infinity;
  private ibv = 0;
  private nbvt = 0;
  private vcritB = 0;
  /** The voltage of the latest linearisation (for limiting the next one). */
  vd = 0;

  constructor(p: JunctionParams) {
    this.set(p);
  }

  set(p: JunctionParams): void {
    this.is = p.is;
    this.vte = p.n * VT;
    this.vcrit = this.vte * Math.log(this.vte / (Math.SQRT2 * p.is));
    this.bv = p.bv ?? Infinity;
    this.ibv = p.ibv ?? 1e-3;
    this.nbvt = (p.nbv ?? 1) * VT;
    this.vcritB = this.nbvt * Math.log(this.nbvt / (Math.SQRT2 * this.ibv));
    // The last voltage may be so far up the new curve that it stands for billions of amps, and
    // from there no step leads back. Then the next guess starts at the knee.
    if (this.vd > this.vcrit + FAR * this.vte) this.vd = this.vcrit;
    if (-(this.vd + this.bv) > this.vcritB + FAR * this.nbvt) this.vd = -(this.bv + this.vcritB);
  }

  /** Limit a new guess against the last one, flagging the stamp if it had to. */
  limit(vnew: number, s: Stamp): number {
    const vold = this.vd;
    let v: number;
    if (Number.isFinite(this.bv) && vnew < Math.min(0, -this.bv + 10 * this.nbvt)) {
      const r = pnjlim(-(vnew + this.bv), -(vold + this.bv), this.nbvt, this.vcritB);
      v = -(r + this.bv);
    } else {
      v = pnjlim(vnew, vold, this.vte, this.vcrit);
    }
    if (v !== vnew) s.limited = true;
    return v;
  }

  /** Current (anode to cathode) and its slope at a voltage. */
  eval(v: number, gmin: number): [number, number] {
    const [e, de] = expLim(v / this.vte);
    let i = this.is * (e - 1);
    let g = (this.is * de) / this.vte;
    if (Number.isFinite(this.bv)) {
      const [eb, deb] = expLim(-(v + this.bv) / this.nbvt);
      i -= this.ibv * eb;
      g += (this.ibv * deb) / this.nbvt;
    }
    return [i + gmin * v, g + gmin];
  }

  /** Linearise at the (limited) voltage between nodes a (anode) and k (cathode). */
  stamp(s: Stamp, a: number, k: number): void {
    const v = this.limit(s.v(a) - s.v(k), s);
    const [i, g] = this.eval(v, s.gmin);
    this.vd = v;
    s.g(a, k, g);
    s.i(a, k, i - g * v);
  }

  current(v: number): number {
    return this.eval(v, 0)[0];
  }
}

/** The voltage of a node in a solution. */
const volt = (x: Float64Array, node: number): number => (node >= 0 ? x[node]! : 0);

/** A real diode: a junction with resistance in series, for parts that have several inside. */
export class SeriesDiode {
  readonly j: Junction;
  private m = -1;

  constructor(private model: JunctionParams & { rs: number }) {
    this.j = new Junction(model);
  }

  set(model: JunctionParams & { rs: number }): void {
    this.model = model;
    this.j.set(model);
  }

  setup(alloc: Alloc): void {
    this.m = alloc.node();
  }

  /** From node a (anode) to node k (cathode). `open`: burnt through. */
  stamp(s: Stamp, a: number, k: number, open = false): void {
    s.g(a, this.m, 1 / this.model.rs);
    if (open) s.g(this.m, k, LEAK);
    else this.j.stamp(s, this.m, k);
  }

  current(x: Float64Array, a: number): number {
    return (volt(x, a) - x[this.m]!) / this.model.rs;
  }
}

/** What a gap still lets through: 1 GΩ. */
const LEAK = 1e-9;

/**
 * Something that gives (or lets through) current freely up to a limit, and hardly any more past
 * it. Written as a voltage lost for a current, in straight pieces, which Newton-Raphson walks
 * along without trouble however steep they are.
 */
export class Limiter {
  constructor(
    /** Resistance below the limits (Ω). */
    public ro: number,
    /** The limits: forwards, and backwards (both positive, A). */
    public most: number,
    public least: number,
    /** Resistance past each limit (Ω). */
    public steep: number,
    public steepBack = steep,
  ) {}

  /** The piece the current is on: the voltage lost is `r · i + e`. */
  piece(i: number): { r: number; e: number } {
    if (i > this.most) return { r: this.steep, e: (this.ro - this.steep) * this.most };
    if (i < -this.least) return { r: this.steepBack, e: (this.steepBack - this.ro) * this.least };
    return { r: this.ro, e: 0 };
  }
}

/** Part of an output's voltage: so many volts for every volt at a node. */
export type Term = [node: number, gain: number];

/**
 * The output of a chip. It wants to be at some voltage, and takes the current for that from the
 * chip's + supply (or sinks it into its −), as far as its limits go.
 */
export class Output {
  private k = -1;

  constructor(readonly limit: Limiter) {}

  setup(alloc: Alloc): void {
    this.k = alloc.branch();
  }

  /** v(out) = the sum of the terms + `volts` − `ohms`·i − what the limiter takes. */
  stamp(s: Stamp, out: number, hi: number, lo: number, terms: Term[], volts: number, ohms = 0): void {
    const { k } = this;
    const i = s.x[k]!;
    s.add(out, k, -1);
    s.add(i >= 0 ? hi : lo, k, 1);
    const { r, e } = this.limit.piece(i);
    s.add(k, out, 1);
    for (const [node, gain] of terms) s.add(k, node, -gain);
    s.add(k, k, r + ohms);
    s.rhs(k, volts - e);
  }

  /** Switched off: next to nothing comes out. */
  open(s: Stamp, out: number, lo: number): void {
    s.add(this.k, this.k, 1);
    s.g(out, lo, LEAK);
  }

  /** Current coming out (A). */
  current(x: Float64Array): number {
    return x[this.k]!;
  }
}

/**
 * What capacitors and coils have in common: they remember, so they need a rule to get from
 * one moment to the next. That is the trapezoidal rule, which is accurate but has an echo:
 * when something dies out much quicker than the steps can follow, the current of a capacitor
 * (or the voltage of a coil) goes on swinging back and forth, turning round at every step.
 * Nothing real is ever followed that coarsely. So when it turns round twice in a row, the
 * next step is a backward Euler one, which ends it.
 */
abstract class Storage {
  /** Steps in a row at which it turned round. */
  protected turns = 0;

  protected euler(info: StepInfo): boolean {
    return info.method === 'be' || this.turns > 1;
  }

  protected listen(before: number, after: number): void {
    this.turns = before * after < 0 ? this.turns + 1 : 0;
  }

  /** What it remembers, for rewinding. Nothing at all is how it comes out of the box. */
  abstract save(): number[];
  abstract load(d: number[]): void;
}

/** How many numbers a capacitor or a coil saves. */
export const SAVED = 3;

/**
 * A capacitor's companion model: for one step it is a conductance and a current source.
 *
 * It can have a little resistance in series, as real ones do. That matters for more than
 * looks: without it, a big capacitor over a tiny step conducts so well that whatever else
 * its nodes are connected to is lost in rounding.
 */
export class CapElement extends Storage {
  c: number;
  /** Resistance in series (Ω). */
  r: number;
  /** Voltage (on the capacitor itself, behind its resistance) and current at the last accepted point. */
  v = 0;
  i = 0;
  private geq = 0;
  /** The voltage at which no current would flow at the end of this step. */
  private rest = 0;

  constructor(c: number, r = 0) {
    super();
    this.c = c;
    this.r = r;
  }

  begin(info: StepInfo): void {
    if (info.dc || info.h <= 0) {
      this.geq = 0;
      this.rest = 0;
      return;
    }
    const euler = this.euler(info);
    const req = info.h / ((euler ? 1 : 2) * this.c);
    this.geq = 1 / (this.r + req);
    this.rest = euler ? this.v : this.v + req * this.i;
  }

  stamp(s: Stamp, a: number, b: number): void {
    if (this.geq === 0) return;
    s.g(a, b, this.geq);
    s.i(a, b, -this.geq * this.rest);
  }

  /** Current (a to b) for a voltage across it at the end of this step. */
  current(v: number): number {
    return this.geq * (v - this.rest);
  }

  /** What that leaves on the capacitor itself: the voltage that can't jump. */
  inner(v: number): number {
    return v - this.r * this.current(v);
  }

  accept(v: number): void {
    const i = this.current(v);
    this.listen(this.i, i);
    this.i = i;
    this.v = v - this.r * i;
  }

  save(): number[] {
    return [this.v, this.i, this.turns];
  }

  load(d: number[]): void {
    this.v = d[0] ?? 0;
    this.i = d[1] ?? 0;
    this.turns = d[2] ?? 0;
  }
}

/**
 * An inductor (with the resistance of its winding) as a branch: v = L·di/dt + R·i.
 * The branch current is an unknown, so a perfect short at DC is no problem.
 */
export class IndElement extends Storage {
  l: number;
  r: number;
  k = -1;
  i = 0;
  v = 0;
  private req = 0;
  private eeq = 0;

  constructor(l: number, r: number) {
    super();
    this.l = l;
    this.r = r;
  }

  begin(info: StepInfo): void {
    if (info.dc || info.h <= 0) {
      this.req = this.r;
      this.eeq = 0;
    } else if (this.euler(info)) {
      this.req = this.l / info.h + this.r;
      this.eeq = (-this.l / info.h) * this.i;
    } else {
      this.req = (2 * this.l) / info.h + this.r;
      this.eeq = -this.v - ((2 * this.l) / info.h - this.r) * this.i;
    }
  }

  stamp(s: Stamp, a: number, b: number): void {
    s.branch(this.k, a, b, this.req, this.eeq);
  }

  accept(x: Float64Array, v: number): void {
    const i = x[this.k]!;
    // The voltage that changes its current: without what its winding takes, 0 once it is steady.
    this.listen(this.v - this.r * this.i, v - this.r * i);
    this.i = i;
    this.v = v;
  }

  save(): number[] {
    return [this.i, this.v, this.turns];
  }

  load(d: number[]): void {
    this.i = d[0] ?? 0;
    this.v = d[1] ?? 0;
    this.turns = d[2] ?? 0;
  }
}
