/** The problems on the bench, as reactive state shared by the panel, the canvas and the inspector. */
import { damageOf } from '../../engine';
import { badgesOf, problemList, type Problem } from '../problems';
import { doc } from './doc.svelte';
import { sim } from './sim.svelte';

class ProblemState {
  /** The panel is folded out. */
  open = $state(false);
  /** The part somebody asked about ("Why?"): the panel goes to what it says about that one. */
  asked = $state.raw<{ part: string } | null>(null);

  list = $derived.by((): Problem[] => {
    void doc.version;
    return problemList({
      parts: doc.circuit.parts,
      broken: sim.broken,
      running: sim.runtime,
      wiring: doc.diagnostics,
    });
  });

  badges = $derived(badgesOf(this.list));

  /** Every broken part on the bench. */
  brokenParts = $derived.by((): string[] => {
    void doc.version;
    return doc.circuit.parts.filter((p) => damageOf(p.type, p.props)).map((p) => p.id);
  });

  /** What is known to be wrong with a part. */
  about(part: string): Problem[] {
    return this.list.filter((d) => d.parts?.includes(part));
  }

  /** Fold the panel out at what it says about a part. */
  explain(part: string): void {
    this.open = true;
    this.asked = { part };
  }
}

export const problems = new ProblemState();
