/**
 * Semiconductors: diodes (and their relatives: Zeners, LEDs, the active buzzer's driver),
 * bipolar transistors (Ebers-Moll) and MOSFETs (square law with a smooth turn-on).
 */
import { BJTS, DIODES, LEDS, MOSFETS, VT, ledDiode, zenerModel, type DiodeModel } from '../parts/models';
import type { Props } from '../types';
import {
  Device,
  expLim,
  fetlim,
  limvds,
  numProp,
  pnjlim,
  type Alloc,
  type DeviceContext,
  type Readouts,
  type Stamp,
  type StepInfo,
} from './device';
import { CapElement, Junction } from './elements';

/** The electrical model of a two-leg junction part. */
export function diodeModelFor(type: string, props: Props): DiodeModel {
  switch (type) {
    case 'zener':
      return zenerModel(numProp(props, 'volts', 5.1));
    case 'led':
      return ledDiode(LEDS[String(props.color)] ?? LEDS.red!);
    case 'buzzer':
      // An active buzzer: an oscillator and a piezo disc behind a protection diode. About
      // 30 mA at 5 V, silent below about 2 V and when connected backwards.
      return { name: 'buzzer', is: 1e-12, n: 2, rs: 140, bv: 30, ibv: 1e-3, nbv: 1, imax: 0.05, pmax: 0.25 };
    default:
      return DIODES[String(props.model)] ?? DIODES['1N4148']!;
  }
}

/** A diode with series resistance: anode → Rs → junction → cathode. */
export class Diode extends Device {
  override nonlinear = true;
  model: DiodeModel;
  private readonly j: Junction;
  private m = -1;

  constructor(ctx: DeviceContext) {
    super(ctx);
    this.model = diodeModelFor(ctx.type, ctx.props);
    this.j = new Junction(this.model);
  }

  override setup(alloc: Alloc): void {
    if (this.model.rs > 0) this.m = alloc.node();
  }

  stamp(s: Stamp): void {
    const [a, k] = this.nodes as [number, number];
    if (this.m >= 0) {
      s.g(a, this.m, 1 / this.model.rs);
      this.j.stamp(s, this.m, k);
    } else {
      this.j.stamp(s, a, k);
    }
  }

  /** Current from anode to cathode. */
  current(x: Float64Array): number {
    const [a, k] = this.nodes as [number, number];
    if (this.m >= 0) return (this.v(x, a) - x[this.m]!) / this.model.rs;
    return this.j.current(this.v(x, a) - this.v(x, k));
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const i = this.current(x);
    out[o] = i;
    out[o + 1] = -i;
  }

  override heat(x: Float64Array): number {
    return this.current(x) * (this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!));
  }

  override setProps(props: Props): boolean {
    const model = diodeModelFor(this.type, props);
    if (model.rs > 0 !== this.m >= 0) return false;
    this.props = props;
    this.model = model;
    this.j.set(model);
    return true;
  }

  override save(): number[] {
    return [this.j.vd];
  }

  override load(d: number[]): void {
    this.j.vd = d[0] ?? 0;
  }

  override readouts(x: Float64Array): Readouts {
    return { amps: this.current(x), volts: this.v(x, this.nodes[0]!) - this.v(x, this.nodes[1]!) };
  }
}

// ------------------------------------------------------------------ bipolar transistors

/**
 * A bipolar transistor, Ebers-Moll transport model. Base-emitter and base-collector are
 * junctions; current through the base lets βF times as much flow from collector to emitter.
 * Driven far beyond its voltage rating, the collector avalanches into the emitter.
 */
export class Bjt extends Device {
  override nonlinear = true;
  private p: 1 | -1;
  private is: number;
  private bf: number;
  private br: number;
  private vcrit: number;
  private vbe = 0;
  private vbc = 0;
  private readonly avalanche: Junction;
  /** Leg positions of C, B, E (legs follow the package pinout). */
  private readonly ic: number;
  private readonly ib: number;
  private readonly ie: number;

  constructor(ctx: DeviceContext, legNames: string[]) {
    super(ctx);
    const m = BJTS[String(ctx.props.model)] ?? BJTS[ctx.type === 'pnp' ? '2N3906' : '2N3904']!;
    this.p = m.polarity === 'pnp' ? -1 : 1;
    this.is = m.is;
    this.bf = m.bf;
    this.br = m.br;
    this.vcrit = VT * Math.log(VT / (Math.SQRT2 * m.is));
    this.avalanche = new Junction({ is: 1e-20, n: 1, bv: 1.5 * m.vceo, ibv: 1e-3, nbv: 1 });
    this.ic = legNames.indexOf('C');
    this.ib = legNames.indexOf('B');
    this.ie = legNames.indexOf('E');
  }

  private get c() {
    return this.nodes[this.ic]!;
  }
  private get b() {
    return this.nodes[this.ib]!;
  }
  private get e() {
    return this.nodes[this.ie]!;
  }

  /** Collector and base currents (normalised to NPN) and their slopes at vbe, vbc. */
  private eval(vbe: number, vbc: number, gmin: number) {
    const [ebe, debe] = expLim(vbe / VT);
    const [ebc, debc] = expLim(vbc / VT);
    const iF = this.is * (ebe - 1);
    const iR = this.is * (ebc - 1);
    const gF = (this.is * debe) / VT;
    const gR = (this.is * debc) / VT;
    return {
      icc: iF - iR - iR / this.br - gmin * vbc,
      ibb: iF / this.bf + iR / this.br + gmin * (vbe + vbc),
      gcbe: gF,
      gcbc: -gR - gR / this.br - gmin,
      gbbe: gF / this.bf + gmin,
      gbbc: gR / this.br + gmin,
    };
  }

  stamp(s: Stamp): void {
    const { b, c, e, p } = this;
    const VBE = s.v(b) - s.v(e);
    const VBC = s.v(b) - s.v(c);
    const vbe = pnjlim(p * VBE, this.vbe, VT, this.vcrit);
    const vbc = pnjlim(p * VBC, this.vbc, VT, this.vcrit);
    if (vbe !== p * VBE || vbc !== p * VBC) s.limited = true;
    this.vbe = vbe;
    this.vbc = vbc;
    const q = this.eval(vbe, vbc, s.gmin);
    const VBE0 = p * vbe;
    const VBC0 = p * vbc;
    const icEq = p * q.icc - q.gcbe * VBE0 - q.gcbc * VBC0;
    const ibEq = p * q.ibb - q.gbbe * VBE0 - q.gbbc * VBC0;
    // Collector row: I_C = gcbe·(vb − ve) + gcbc·(vb − vc) + icEq.
    s.add(c, b, q.gcbe + q.gcbc);
    s.add(c, e, -q.gcbe);
    s.add(c, c, -q.gcbc);
    s.rhs(c, -icEq);
    // Base row.
    s.add(b, b, q.gbbe + q.gbbc);
    s.add(b, e, -q.gbbe);
    s.add(b, c, -q.gbbc);
    s.rhs(b, -ibEq);
    // Emitter row: everything that went in comes out.
    s.add(e, b, -(q.gcbe + q.gcbc + q.gbbe + q.gbbc));
    s.add(e, e, q.gcbe + q.gbbe);
    s.add(e, c, q.gcbc + q.gbbc);
    s.rhs(e, icEq + ibEq);
    if (p > 0) this.avalanche.stamp(s, e, c);
    else this.avalanche.stamp(s, c, e);
  }

  /** Currents into C, B, E. */
  currents(x: Float64Array): [number, number, number] {
    const { b, c, e, p } = this;
    const vb = this.v(x, b);
    const vc = this.v(x, c);
    const ve = this.v(x, e);
    const q = this.eval(p * (vb - ve), p * (vb - vc), 0);
    const ia = p > 0 ? this.avalanche.current(ve - vc) : this.avalanche.current(vc - ve);
    // Avalanche current flows from E to C (NPN) inside the part: out of the C leg's node.
    const ic = p * q.icc - p * ia;
    const ib = p * q.ibb;
    return [ic, ib, -ic - ib];
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [ic, ib, ie] = this.currents(x);
    out[o + this.ic] = ic;
    out[o + this.ib] = ib;
    out[o + this.ie] = ie;
  }

  override heat(x: Float64Array): number {
    const [ic, ib] = this.currents(x);
    const ve = this.v(x, this.e);
    return ic * (this.v(x, this.c) - ve) + ib * (this.v(x, this.b) - ve);
  }

  override setProps(props: Props): boolean {
    // A different model can mean a different pinout: rebuild.
    return props.model === this.props.model;
  }

  override save(): number[] {
    return [this.vbe, this.vbc, this.avalanche.vd];
  }

  override load(d: number[]): void {
    this.vbe = d[0] ?? 0;
    this.vbc = d[1] ?? 0;
    this.avalanche.vd = d[2] ?? 0;
  }

  override readouts(x: Float64Array): Readouts {
    const [ic, ib] = this.currents(x);
    return {
      ic,
      ib,
      vce: this.v(x, this.c) - this.v(x, this.e),
      vbe: this.v(x, this.b) - this.v(x, this.e),
    };
  }
}

// ------------------------------------------------------------------ MOSFETs

/** Width of the smooth turn-on around the threshold (volts). */
const SUBTHRESHOLD = 0.08;

/**
 * An enhancement MOSFET, square-law (SPICE level 1) with a smooth turn-on so it switches
 * without kinks. The gate is a capacitor to the source: no current flows into it once it
 * is charged, and a floating gate keeps its charge. A body diode runs from source to drain
 * (N-channel) and breaks down (avalanches) above the drain voltage rating.
 */
export class Mosfet extends Device {
  override nonlinear = true;
  private p: 1 | -1;
  private vth: number;
  private k: number;
  private lambda: number;
  private vgs = 0;
  private vds = 0;
  private readonly body: Junction;
  readonly gate: CapElement;
  private sv = -1;
  private readonly id_: number;
  private readonly ig: number;
  private readonly is_: number;

  constructor(ctx: DeviceContext, legNames: string[]) {
    super(ctx);
    const m = MOSFETS[String(ctx.props.model)] ?? MOSFETS[ctx.type === 'pmos' ? 'BS250' : '2N7000']!;
    this.p = m.polarity === 'p' ? -1 : 1;
    this.vth = m.vth;
    this.k = m.k;
    this.lambda = m.lambda;
    this.body = new Junction({ is: 1e-11, n: 1.2, bv: 1.1 * m.vdsmax, ibv: 1e-3, nbv: 1 });
    this.gate = new CapElement(m.cg);
    this.id_ = legNames.indexOf('D');
    this.ig = legNames.indexOf('G');
    this.is_ = legNames.indexOf('S');
  }

  private get d() {
    return this.nodes[this.id_]!;
  }
  private get g() {
    return this.nodes[this.ig]!;
  }
  private get s() {
    return this.nodes[this.is_]!;
  }

  override setup(alloc: Alloc): void {
    this.sv = alloc.state('v');
  }

  override begin(info: StepInfo): void {
    this.gate.begin(info);
  }

  /** Drain current (N-sense, ≥ 0 for vds ≥ 0) and its slopes. */
  private ids(vgs: number, vds: number): [number, number, number] {
    const u = (vgs - this.vth) / SUBTHRESHOLD;
    const vov = u > 40 ? vgs - this.vth : SUBTHRESHOLD * Math.log1p(Math.exp(u));
    const dvov = u > 40 ? 1 : 1 / (1 + Math.exp(-u));
    const cl = 1 + this.lambda * vds;
    if (vds < vov) {
      const f = this.k * (vov * vds - (vds * vds) / 2);
      return [f * cl, this.k * vds * cl * dvov, this.k * (vov - vds) * cl + f * this.lambda];
    }
    const f = (this.k / 2) * vov * vov;
    return [f * cl, this.k * vov * cl * dvov, f * this.lambda];
  }

  stamp(st: Stamp): void {
    const { d, g, s, p } = this;
    const VGS = st.v(g) - st.v(s);
    const VDS = st.v(d) - st.v(s);
    let vgs = p * VGS;
    let vds = p * VDS;
    if (this.vds >= 0) {
      vgs = fetlim(vgs, this.vgs, this.vth);
      vds = limvds(vds, this.vds);
    } else {
      const vgd = fetlim(vgs - vds, this.vgs - this.vds, this.vth);
      vds = -limvds(-vds, -this.vds);
      vgs = vgd + vds;
    }
    if (Math.abs(vgs - p * VGS) > 1e-12 || Math.abs(vds - p * VDS) > 1e-12) st.limited = true;
    this.vgs = vgs;
    this.vds = vds;
    // Reverse mode: the terminals swap roles.
    const reverse = vds < 0;
    const vgsE = reverse ? vgs - vds : vgs;
    const vdsE = reverse ? -vds : vds;
    const dE = reverse ? s : d;
    const sE = reverse ? d : s;
    const [id, gm, gds] = this.ids(vgsE, vdsE);
    const ieq = p * id - gm * p * vgsE - gds * p * vdsE;
    st.add(dE, g, gm);
    st.add(dE, sE, -gm - gds);
    st.add(dE, dE, gds);
    st.rhs(dE, -ieq);
    st.add(sE, g, -gm);
    st.add(sE, sE, gm + gds);
    st.add(sE, dE, -gds);
    st.rhs(sE, ieq);
    if (p > 0) this.body.stamp(st, s, d);
    else this.body.stamp(st, d, s);
    this.gate.stamp(st, g, s);
  }

  /** Currents into D, G, S. */
  currents(x: Float64Array): [number, number, number] {
    const { d, g, s, p } = this;
    const vgs = p * (this.v(x, g) - this.v(x, s));
    const vds = p * (this.v(x, d) - this.v(x, s));
    const channel = vds >= 0 ? p * this.ids(vgs, vds)[0] : -p * this.ids(vgs - vds, -vds)[0];
    const diode =
      p > 0
        ? -this.body.current(this.v(x, s) - this.v(x, d))
        : this.body.current(this.v(x, d) - this.v(x, s));
    const ig = this.gate.current(this.v(x, g) - this.v(x, s));
    const idrain = channel + diode;
    return [idrain, ig, -idrain - ig];
  }

  legCurrents(x: Float64Array, out: Float64Array, o: number): void {
    const [id, ig, is] = this.currents(x);
    out[o + this.id_] = id;
    out[o + this.ig] = ig;
    out[o + this.is_] = is;
  }

  override readStates(x: Float64Array, out: Float64Array): void {
    out[this.sv] = this.v(x, this.g) - this.v(x, this.s);
  }

  override accept(x: Float64Array): boolean {
    this.gate.accept(this.v(x, this.g) - this.v(x, this.s));
    return false;
  }

  override heat(x: Float64Array): number {
    const [id] = this.currents(x);
    return id * (this.v(x, this.d) - this.v(x, this.s));
  }

  override setProps(props: Props): boolean {
    return props.model === this.props.model;
  }

  override save(): number[] {
    return [this.vgs, this.vds, this.body.vd, this.gate.v, this.gate.i];
  }

  override load(d: number[]): void {
    this.vgs = d[0] ?? 0;
    this.vds = d[1] ?? 0;
    this.body.vd = d[2] ?? 0;
    this.gate.v = d[3] ?? 0;
    this.gate.i = d[4] ?? 0;
  }

  override readouts(x: Float64Array): Readouts {
    const [id] = this.currents(x);
    return {
      id,
      vgs: this.v(x, this.g) - this.v(x, this.s),
      vds: this.v(x, this.d) - this.v(x, this.s),
    };
  }
}
