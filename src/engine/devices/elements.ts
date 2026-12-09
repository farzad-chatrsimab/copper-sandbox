/**
 * Building blocks shared by device models: a pn junction (with breakdown), and the
 * companion models that turn a capacitor or an inductor into a resistor plus a source for
 * one time step.
 */
import { VT } from '../parts/models';
import { expLim, pnjlim, type Stamp, type StepInfo } from './device';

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

/** A capacitor's companion model: for one step it is a conductance and a current source. */
export class CapElement {
  c: number;
  /** Voltage and current at the last accepted point. */
  v = 0;
  i = 0;
  private geq = 0;
  private ieq = 0;

  constructor(c: number) {
    this.c = c;
  }

  begin(info: StepInfo): void {
    if (info.dc || info.h <= 0) {
      this.geq = 0;
      this.ieq = 0;
    } else if (info.method === 'be') {
      this.geq = this.c / info.h;
      this.ieq = -this.geq * this.v;
    } else {
      this.geq = (2 * this.c) / info.h;
      this.ieq = -this.geq * this.v - this.i;
    }
  }

  stamp(s: Stamp, a: number, b: number): void {
    if (this.geq === 0) return;
    s.g(a, b, this.geq);
    s.i(a, b, this.ieq);
  }

  /** Current (a to b) for a voltage at the end of this step. */
  current(v: number): number {
    return this.geq === 0 ? 0 : this.geq * v + this.ieq;
  }

  accept(v: number): void {
    this.i = this.current(v);
    this.v = v;
  }
}

/**
 * An inductor (with the resistance of its winding) as a branch: v = L·di/dt + R·i.
 * The branch current is an unknown, so a perfect short at DC is no problem.
 */
export class IndElement {
  l: number;
  r: number;
  k = -1;
  i = 0;
  v = 0;
  private req = 0;
  private eeq = 0;

  constructor(l: number, r: number) {
    this.l = l;
    this.r = r;
  }

  begin(info: StepInfo): void {
    if (info.dc || info.h <= 0) {
      this.req = this.r;
      this.eeq = 0;
    } else if (info.method === 'be') {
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
    this.i = x[this.k]!;
    this.v = v;
  }
}
