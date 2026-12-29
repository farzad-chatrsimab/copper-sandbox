/** The problems on the bench, as reactive state shared by the panel, the canvas and the inspector. */
import { damageOf, type Diagnostic } from '../../engine';
import { badgesOf, problemList, type Problem } from '../problems';
import { doc } from './doc.svelte';
import { sim } from './sim.svelte';
import { toast, toasts } from './toast.svelte';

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
    this.toggle(true);
    this.asked = { part };
  }

  toggle(open = !this.open): void {
    this.open = open;
    // It is all in the panel now, and messages would only cover it.
    if (open) this.hush();
  }

  /** Take the messages about broken parts away: they are of no use any more. */
  hush(): void {
    for (const id of this.shown) toasts.dismiss(id);
    this.shown = [];
  }

  // ------------------------------------------------------------ breaking news

  /** The last thing that broke, for people who can't see the panel change. */
  news = $state('');
  private batch: { part: string; why: Diagnostic }[] = [];
  /** Messages about broken parts that may still be on the screen. */
  private shown: number[] = [];

  /** Something broke: say so, and offer to explain. Things that go together get one message. */
  announce(part: string, why: Diagnostic, onwhy: (part: string) => void): void {
    this.batch.push({ part, why });
    if (this.batch.length > 1) return;
    queueMicrotask(() => {
      const [first, ...more] = this.batch;
      const serious = this.batch.some((b) => b.why.severity === 'error');
      this.batch = [];
      if (!first) return;
      const text = first.why.title + (more.length ? `, and ${more.length} more` : '');
      if (this.open) {
        // The same thing happening twice is news twice, but only a changed text is read out.
        this.news = this.news === text ? `${text}.` : text;
        return;
      }
      const run = () => {
        this.explain(first.part);
        onwhy(first.part);
      };
      this.shown.push(toast(text, serious ? 'error' : 'warn', 6000, { label: 'Why?', run }));
    });
  }
}

export const problems = new ProblemState();
