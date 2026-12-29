/**
 * A dense LU solver with partial pivoting. Circuits on a bench have tens of unknowns, maybe
 * a couple of hundred, where a dense matrix is simple and fast enough. When the matrix is
 * exactly the same as last time (a linear circuit with a steady time step), the previous
 * factorisation is reused and only the cheap substitution runs.
 */
export class LU {
  readonly n: number;
  private lu: Float64Array;
  private last: Float64Array;
  private perm: Int32Array;
  private size: Float64Array;
  private valid = false;
  /** Factorisations done (for the solver's statistics). */
  factorCount = 0;

  constructor(n: number) {
    this.n = n;
    this.lu = new Float64Array(n * n);
    this.last = new Float64Array(n * n);
    this.perm = new Int32Array(n);
    this.size = new Float64Array(n);
  }

  /**
   * Factorise `a` (row-major n×n, left untouched). Returns false if the matrix is singular.
   */
  factor(a: Float64Array): boolean {
    const n = this.n;
    if (this.valid && sameArray(a, this.last)) return true;
    this.last.set(a);
    const m = this.lu;
    m.set(a);
    const perm = this.perm;
    for (let i = 0; i < n; i++) perm[i] = i;
    // What counts as "nothing left" depends on the unknown: the leak across an open contact
    // (1e-9) and a coil during a tiny time step (1e9) can be in the same circuit.
    const size = this.size.fill(0);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) size[k] = Math.max(size[k]!, Math.abs(m[i * n + k]!));
    this.valid = false;
    this.factorCount++;
    for (let k = 0; k < n; k++) {
      // Pivot: the largest entry in column k at or below the diagonal.
      let p = k;
      let best = Math.abs(m[k * n + k]!);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs(m[i * n + k]!);
        if (v > best) {
          best = v;
          p = i;
        }
      }
      if (best <= Math.max(1e-300, size[k]! * 1e-18)) return false;
      if (p !== k) {
        for (let j = 0; j < n; j++) {
          const t = m[k * n + j]!;
          m[k * n + j] = m[p * n + j]!;
          m[p * n + j] = t;
        }
        const t = perm[k]!;
        perm[k] = perm[p]!;
        perm[p] = t;
      }
      const pivot = m[k * n + k]!;
      for (let i = k + 1; i < n; i++) {
        const f = m[i * n + k]! / pivot;
        if (f === 0) continue;
        m[i * n + k] = f;
        const ri = i * n;
        const rk = k * n;
        for (let j = k + 1; j < n; j++) m[ri + j]! -= f * m[rk + j]!;
      }
    }
    this.valid = true;
    return true;
  }

  /** Solve A·x = b with the last factorisation. `x` and `b` may be the same array. */
  solve(b: Float64Array, x: Float64Array): void {
    const n = this.n;
    const m = this.lu;
    const y = x === b ? Float64Array.from(b) : b;
    for (let i = 0; i < n; i++) x[i] = y[this.perm[i]!]!;
    for (let i = 0; i < n; i++) {
      let s = x[i]!;
      const r = i * n;
      for (let j = 0; j < i; j++) s -= m[r + j]! * x[j]!;
      x[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = x[i]!;
      const r = i * n;
      for (let j = i + 1; j < n; j++) s -= m[r + j]! * x[j]!;
      x[i] = s / m[r + i]!;
    }
  }

  /** Forget the cached factorisation (after the matrix layout changes meaning). */
  invalidate(): void {
    this.valid = false;
  }
}

function sameArray(a: Float64Array, b: Float64Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
