/**
 * Where the current goes inside a net. The simulator knows how much current enters or
 * leaves each leg; inside a net the metal (wires, breadboard strips) has no resistance worth
 * mentioning, so this spreads those currents along the metal as if every piece had the
 * same tiny resistance. Along a chain (the usual case) that is exact; where the metal forms
 * loops (two wires side by side) the current shares out the way it would in real copper of
 * equal lengths.
 *
 * Pure and view-agnostic: the bench and the schematic each pass their own drawing of a net.
 */
import { LU } from './matrix';

export interface CurrentGraph {
  /** Number of points. */
  n: number;
  /** Pieces of metal between points. */
  edges: { a: number; b: number }[];
}

export class CurrentSolver {
  private readonly graph: CurrentGraph;
  /** Unknown index of each point; -1 for the reference point of its island. */
  private readonly index: Int32Array;
  private readonly size: number;
  private readonly lu: LU | null;
  private readonly rhs: Float64Array;
  private readonly phi: Float64Array;

  constructor(graph: CurrentGraph) {
    this.graph = graph;
    const { n, edges } = graph;
    // Islands (normally one per net): the first point of each is the reference.
    const adj: number[][] = Array.from({ length: n }, () => []);
    for (const e of edges) {
      if (e.a === e.b) continue;
      adj[e.a]!.push(e.b);
      adj[e.b]!.push(e.a);
    }
    const seen = new Uint8Array(n);
    this.index = new Int32Array(n).fill(-1);
    let size = 0;
    for (let s = 0; s < n; s++) {
      if (seen[s]) continue;
      seen[s] = 1;
      const stack = [s];
      while (stack.length) {
        const v = stack.pop()!;
        if (v !== s) this.index[v] = size++;
        for (const w of adj[v]!) {
          if (!seen[w]) {
            seen[w] = 1;
            stack.push(w);
          }
        }
      }
    }
    this.size = size;
    this.rhs = new Float64Array(size);
    this.phi = new Float64Array(size);
    if (!size) {
      this.lu = null;
      return;
    }
    const A = new Float64Array(size * size);
    for (const e of edges) {
      if (e.a === e.b) continue;
      const i = this.index[e.a]!;
      const j = this.index[e.b]!;
      if (i >= 0) A[i * size + i]! += 1;
      if (j >= 0) A[j * size + j]! += 1;
      if (i >= 0 && j >= 0) {
        A[i * size + j]! -= 1;
        A[j * size + i]! -= 1;
      }
    }
    this.lu = new LU(size);
    this.lu.factor(A);
  }

  /**
   * Current along every edge (positive from `a` to `b`) given the current entering the net
   * at each point (positive = flowing into the metal at that point).
   */
  solve(injected: ArrayLike<number>): Float64Array {
    const { edges } = this.graph;
    const out = new Float64Array(edges.length);
    if (!this.lu) return out;
    this.rhs.fill(0);
    for (let p = 0; p < this.graph.n; p++) {
      const i = this.index[p]!;
      if (i >= 0) this.rhs[i] = injected[p] ?? 0;
    }
    this.lu.solve(this.rhs, this.phi);
    edges.forEach((e, k) => {
      const ia = this.index[e.a]!;
      const ib = this.index[e.b]!;
      out[k] = (ia >= 0 ? this.phi[ia]! : 0) - (ib >= 0 ? this.phi[ib]! : 0);
    });
    return out;
  }
}

/** One-off version of {@link CurrentSolver}. */
export function distributeCurrents(graph: CurrentGraph, injected: ArrayLike<number>): Float64Array {
  return new CurrentSolver(graph).solve(injected);
}
