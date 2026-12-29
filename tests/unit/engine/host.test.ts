import { afterEach, describe, expect, it, vi } from 'vitest';
import { CircuitBuilder } from '../../../src/engine/builder';
import { WorkerHost } from '../../../src/engine/session/host';
import type { RunnerCommand, RunnerEvent } from '../../../src/engine/session/protocol';

/** A worker that does nothing by itself: the test plays its part. */
class Dummy {
  static last: Dummy;
  onmessage: ((e: { data: RunnerEvent }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  readonly got: RunnerCommand[] = [];
  gone = false;
  constructor() {
    Dummy.last = this;
  }
  postMessage(cmd: RunnerCommand): void {
    this.got.push(cmd);
  }
  terminate(): void {
    this.gone = true;
  }
}

function circuit() {
  const b = new CircuitBuilder('Divider');
  const bat = b.part('battery', 0, 0, { kind: '9v', rint: 0 }, { id: 'bat' });
  const r1 = b.part('resistor', 10, 0, { ohms: 1000 }, { id: 'r1' });
  const r2 = b.part('resistor', 20, 0, { ohms: 2000 }, { id: 'r2' });
  b.connect(bat, '+', r1, 'a').connect(r1, 'b', r2, 'a').connect(r2, 'b', bat, '-');
  return b.circuit;
}

function setup() {
  vi.stubGlobal('Worker', Dummy);
  const events: RunnerEvent[] = [];
  const crashes: string[] = [];
  const host = new WorkerHost(
    (e) => events.push(e),
    (m) => crashes.push(m),
  );
  return { host, worker: Dummy.last, events, crashes };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('WorkerHost', () => {
  it('leaves the work to its worker', () => {
    const { host, worker, events } = setup();
    host.send({ type: 'run' });
    expect(worker.got).toEqual([{ type: 'run' }]);
    const event: RunnerEvent = { type: 'error', message: 'just testing' };
    worker.onmessage!({ data: event });
    expect(events).toEqual([event]);
    expect(host.kind).toBe('worker');
    host.close();
    expect(worker.gone).toBe(true);
  });

  it('does the work itself if the file of the worker cannot be fetched', () => {
    vi.useFakeTimers();
    const { host, worker, events, crashes } = setup();
    host.send({ type: 'circuit', circuit: circuit(), version: 1, fresh: true });
    host.send({ type: 'speed', speed: 0.5 });
    host.send({ type: 'run' });
    expect(events).toEqual([]);

    worker.onerror!({}); // (An event that says nothing: that is how browsers report it.)
    expect(host.kind).toBe('sync');
    vi.advanceTimersByTime(1000);
    const frame = events.filter((e) => e.type === 'frame').at(-1)!;
    // Nothing it was told before got lost: 9 V over 3 kΩ, at half the speed.
    expect(Math.abs(frame.frame.i[0]!)).toBeCloseTo(0.003, 5);
    expect(frame.frame.t).toBeGreaterThan(0.4);
    expect(frame.frame.t).toBeLessThan(0.55);
    expect(crashes).toEqual([]);

    // What it is told from now on goes to the page alone, and closing it stops the clock.
    const { length } = worker.got;
    host.send({ type: 'pause' });
    expect(worker.got).toHaveLength(length);
    host.send({ type: 'run' });
    host.close();
    const count = events.length;
    vi.advanceTimersByTime(1000);
    expect(events).toHaveLength(count);
  });

  it('reports a crash, and does not walk into the same trouble on the page', () => {
    const { host, worker, crashes } = setup();
    host.send({ type: 'run' });
    worker.onerror!({ message: 'Uncaught RangeError: too many volts' });
    expect(crashes).toEqual(['Uncaught RangeError: too many volts']);
    expect(host.kind).toBe('worker');
  });

  it('reports a crash halfway, too', () => {
    const { worker, crashes } = setup();
    worker.onmessage!({ data: { type: 'error', message: 'alive' } });
    worker.onerror!({});
    expect(crashes).toEqual(['the worker stopped']);
  });
});
