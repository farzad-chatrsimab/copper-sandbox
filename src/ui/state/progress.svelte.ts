import { mergeProgress, noProgress, PROGRESS_KEY, sanitizeProgress, type Progress } from './progress-data';

function load(): Progress {
  try {
    return sanitizeProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null'));
  } catch {
    return noProgress();
  }
}

/** Solved challenges and discoveries, kept in this browser. */
class ProgressStore {
  data = $state.raw<Progress>(load());

  /** A challenge was solved with so many parts. True when it was the first time. */
  solve(id: string, parts: number): boolean {
    const first = !(id in this.data.solved);
    this.add({ solved: { [id]: parts }, found: [] });
    return first;
  }

  /** A discovery was made. True when it is a new one. */
  find(id: string): boolean {
    if (this.data.found.includes(id)) return false;
    this.add({ solved: {}, found: [id] });
    return true;
  }

  /** Start over. Returns what there was, for those who think better of it. */
  forget(what: keyof Progress): Progress {
    const old = this.data;
    this.save({ ...old, [what]: noProgress()[what] });
    return old;
  }

  /** Don't start over after all. */
  remember(old: Progress): void {
    this.add(old);
  }

  private add(more: Progress): void {
    this.save(mergeProgress(mergeProgress(load(), this.data), more));
  }

  private save(data: Progress): void {
    this.data = data;
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
    } catch {
      // Private mode or no room left: then it is only remembered until the page is closed.
    }
  }
}

export const progress = new ProgressStore();
