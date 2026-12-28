/**
 * Trying out what is on the bench for a challenge. A worker does it, so that the page never stands
 * still, and each try gets a new one: when nobody wants to know any more, it is simply stopped.
 */
import { findChallenge, type Verdict } from '../../content/challenges';
import { judge as verdictOn } from '../../content/challenges/attempt';
import type { Circuit } from '../../engine';
import { doc } from './doc.svelte';

export interface Tried extends Verdict {
  /** The challenge it was about. */
  id: string;
  /** The circuit as it was then (see `doc.version`). */
  version: number;
}

class Judge {
  busy = $state(false);
  /** What came of the last try. */
  last = $state.raw<Tried | null>(null);
  private stop: (() => void) | null = null;

  /** Try the circuit on the bench out. Null when something else happened meanwhile. */
  async try(id: string): Promise<Tried | null> {
    this.clear();
    this.busy = true;
    const { version } = doc;
    const verdict = await this.ask(id, $state.snapshot(doc.circuit) as Circuit);
    if (!verdict) return null;
    this.busy = false;
    return (this.last = { ...verdict, id, version });
  }

  /** Forget the last try, and stop one that is still going on. */
  clear(): void {
    this.stop?.();
    this.stop = null;
    this.busy = false;
    this.last = null;
  }

  private ask(id: string, circuit: Circuit): Promise<Verdict | null> {
    return new Promise((done) => {
      let worker: Worker | null = null;
      const finish = (verdict: Verdict | null): void => {
        worker?.terminate();
        this.stop = null;
        done(verdict);
      };
      this.stop = () => finish(null);
      const { stop } = this;
      /** Without a worker (in very old browsers), the page has to do it. */
      const here = (): void => {
        if (this.stop === stop) finish(verdictOn(findChallenge(id)!, circuit));
      };
      try {
        const url = new URL('../../content/challenges/worker.ts', import.meta.url);
        worker = new Worker(url, { type: 'module', name: 'judge' });
        worker.onmessage = (e: MessageEvent<Verdict>) => finish(e.data);
        worker.onerror = here;
        worker.postMessage({ id, circuit });
      } catch {
        here();
      }
    });
  }
}

export const judge = new Judge();
