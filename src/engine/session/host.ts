/**
 * Ways to run a {@link Runner}: in a Web Worker (the normal case, so the page never
 * stutters) or on the calling thread (tests, and browsers without module workers).
 * Both expose the same tiny interface, so the UI doesn't care which one it got.
 */
import { TICK_MS, type RunnerCommand, type RunnerEvent } from './protocol';
import { Runner, type RunnerOptions } from './runner';

export interface SimHost {
  send(cmd: RunnerCommand): void;
  /** Stop and release everything. */
  close(): void;
  readonly kind: 'worker' | 'sync';
}

/** Runs the simulation on this thread, ticking with a timer while it runs (or by hand in tests). */
export class SyncHost implements SimHost {
  readonly kind = 'sync';
  readonly runner: Runner;
  private timer: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private readonly autoTick: boolean;

  constructor(onEvent: (e: RunnerEvent) => void, options: RunnerOptions & { autoTick?: boolean } = {}) {
    this.runner = new Runner(onEvent, options);
    this.autoTick = options.autoTick !== false && typeof setInterval !== 'undefined';
  }

  send(cmd: RunnerCommand): void {
    this.runner.handle(cmd);
    this.pace();
  }

  /** Advance by hand (tests). */
  tick(ms: number): void {
    this.runner.tick(ms);
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Tick only while the simulation runs. */
  private pace(): void {
    if (!this.autoTick) return;
    if (this.runner.isRunning && !this.timer) {
      this.last = now();
      this.timer = setInterval(() => {
        const t = now();
        this.runner.tick(Math.min(100, t - this.last));
        this.last = t;
        if (!this.runner.isRunning) this.pace();
      }, TICK_MS);
    } else if (!this.runner.isRunning && this.timer) {
      this.close();
    }
  }
}

/**
 * Runs the simulation in a module Web Worker. If the worker's file can't be fetched (the
 * connection is gone, or a new version of the app was just published), the page does it.
 */
export class WorkerHost implements SimHost {
  private readonly worker: Worker;
  /** Everything it was sent, until it gives its first sign of life. */
  private unheard: RunnerCommand[] | null = [];
  private page: SyncHost | null = null;

  constructor(onEvent: (e: RunnerEvent) => void, onCrash: (message: string) => void) {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'simulation' });
    this.worker.onmessage = (e: MessageEvent<RunnerEvent>) => {
      this.unheard = null;
      onEvent(e.data);
    };
    this.worker.onerror = (e) => {
      const commands = this.unheard;
      this.unheard = null;
      // (Code that fails says how. A file that never came has nothing to say.)
      if (!commands || e.message) {
        onCrash(e.message || 'the worker stopped');
        return;
      }
      this.page = new SyncHost(onEvent);
      for (const cmd of commands) this.page.send(cmd);
    };
  }

  get kind(): 'worker' | 'sync' {
    return this.page ? 'sync' : 'worker';
  }

  send(cmd: RunnerCommand): void {
    if (this.page) {
      this.page.send(cmd);
      return;
    }
    this.unheard?.push(cmd);
    this.worker.postMessage(cmd);
  }

  close(): void {
    this.page?.close();
    this.worker.terminate();
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
