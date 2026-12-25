/**
 * How far down the page things go: a set of heights with rules like "this is at least 2 lower
 * than that" and "this is exactly as low as that", and the most compact answer that keeps to
 * all of them.
 */
export class Rows {
  /** Things that are tied together move as one: each knows its leader, and how far below it is. */
  private leader: number[] = [];
  private below: number[] = [];
  private rules: [a: number, b: number, d: number][] = [];
  private broken = false;

  add(): number {
    this.leader.push(this.leader.length);
    this.below.push(0);
    return this.leader.length - 1;
  }

  /** `b` is at least `d` lower than `a`. */
  rule(a: number, b: number, d: number): void {
    this.rules.push([a, b, d]);
  }

  /** `b` is exactly `d` lower than `a`. */
  tie(a: number, b: number, d: number): void {
    const la = this.leader[a]!;
    const lb = this.leader[b]!;
    // y(b) = y(a) + d, so b's leader is this much lower than a's.
    const shift = this.below[a]! + d - this.below[b]!;
    if (la === lb) {
      if (Math.abs(shift) > 1e-9) this.broken = true;
      return;
    }
    this.leader.forEach((l, k) => {
      if (l !== lb) return;
      this.leader[k] = la;
      this.below[k]! += shift;
    });
  }

  /** The highest place for everything that keeps to the rules, or null when there is none. */
  solve(): number[] | null {
    if (this.broken) return null;
    const rules: [number, number, number][] = [];
    for (const [a, b, d] of this.rules) {
      const la = this.leader[a]!;
      const lb = this.leader[b]!;
      const least = d + this.below[a]! - this.below[b]!;
      if (la !== lb) rules.push([la, lb, least]);
      else if (least > 1e-9) return null;
    }
    const y = new Array<number>(this.leader.length).fill(0);
    let moved = true;
    for (let pass = 0; moved; pass++) {
      if (pass > this.leader.length + 1) return null;
      moved = false;
      for (const [a, b, d] of rules) {
        if (y[b]! >= y[a]! + d - 1e-9) continue;
        y[b] = y[a]! + d;
        moved = true;
      }
    }
    this.settle(y, rules);
    return this.leader.map((l, k) => y[l]! + this.below[k]!);
  }

  /** Let everything that has room move to the middle of it (in half cells). */
  private settle(y: number[], rules: [number, number, number][]): void {
    const lead = [...new Set(this.leader)];
    const above = new Map<number, [number, number][]>(lead.map((l) => [l, []]));
    const under = new Map<number, [number, number][]>(lead.map((l) => [l, []]));
    for (const [a, b, d] of rules) {
      above.get(b)!.push([a, d]);
      under.get(a)!.push([b, d]);
    }
    for (let round = 0; round < 60; round++) {
      let moved = false;
      for (const l of round % 2 ? [...lead].reverse() : lead) {
        const lo = Math.max(-Infinity, ...above.get(l)!.map(([a, d]) => y[a]! + d));
        const hi = Math.min(Infinity, ...under.get(l)!.map(([b, d]) => y[b]! - d));
        const to = Number.isFinite(lo)
          ? Number.isFinite(hi)
            ? Math.floor(lo + hi) / 2
            : lo
          : Number.isFinite(hi)
            ? hi
            : y[l]!;
        if (Math.abs(to - y[l]!) < 0.25) continue;
        y[l] = to;
        moved = true;
      }
      if (!moved) break;
    }
  }
}
