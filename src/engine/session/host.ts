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

/** Runs the simulation in a module Web Worker. */
export class WorkerHost implements SimHost {
  readonly kind = 'worker';
  private worker: Worker;

  constructor(onEvent: (e: RunnerEvent) => void, onCrash: (message: string) => void) {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'simulation' });
    this.worker.onmessage = (e: MessageEvent<RunnerEvent>) => onEvent(e.data);
    this.worker.onerror = (e) => onCrash(e.message || 'The simulation worker crashed.');
  }

  send(cmd: RunnerCommand): void {
    this.worker.postMessage(cmd);
  }

  close(): void {
    this.worker.terminate();
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
