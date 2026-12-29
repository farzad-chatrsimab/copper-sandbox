/** The Field Guide opened over the bench: which page it shows, and which ones led there. */
class Reader {
  trail = $state.raw<string[]>([]);

  /** The page that is open, if any. */
  get id(): string | undefined {
    return this.trail.at(-1);
  }

  show(id: string): void {
    if (id !== this.id) this.trail = [...this.trail, id];
  }

  back(): void {
    this.trail = this.trail.slice(0, -1);
  }

  close(): void {
    this.trail = [];
  }
}

export const reader = new Reader();
