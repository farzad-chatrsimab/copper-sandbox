/**
 * The typed protocol between the UI and the simulation runner. The runner normally lives
 * in a Web Worker (`worker.ts`), but the same messages drive it synchronously in tests and
 * as a fallback when workers are unavailable (`host.ts`).
 *
 * Everything here is plain, structured-clone-friendly data.
 */
import type { DeviceEvent } from '../devices';
import type { SimFrame } from '../sim/simulator';
import type { Circuit, Diagnostic } from '../types';

/** How often hosts advance the simulation (real milliseconds). */
export const TICK_MS = 16;

/**
 * Simulation speed: simulated seconds per real second. Slow motion makes fast things
 * watchable: at 0.001× a capacitor that charges in a millisecond takes a whole second.
 */
export const SPEEDS = [0.0001, 0.001, 0.01, 0.1, 0.25, 0.5, 1, 2, 5, 10] as const;

/** UI → runner. */
export type RunnerCommand =
  /** The circuit changed (or was opened). `version` is echoed in frames. */
  | { type: 'circuit'; circuit: Circuit; version: number; fresh?: boolean }
  /** Power on: let time run. */
  | { type: 'run' }
  | { type: 'pause' }
  /** Let a little simulated time pass while paused. */
  | { type: 'step'; seconds: number }
  /** Go back to the previous snapshot on the timeline. */
  | { type: 'stepBack' }
  /** Jump to a snapshot on the timeline (rewind). */
  | { type: 'seek'; index: number }
  /** Switch off and on again: back to zero time, capacitors empty, coils still. */
  | { type: 'reset' }
  | { type: 'speed'; speed: number }
  /** A momentary input: holding a push button down (1) or letting go (0). */
  | { type: 'input'; id: string; value: number }
  /** Ask for a complete frame (after the UI reconnects). */
  | { type: 'refresh' };

export interface TimelineInfo {
  /** Number of snapshots kept. */
  count: number;
  /** Snapshot we are sitting on after a rewind (-1 = live, at the newest state). */
  index: number;
  /** Simulated time of the oldest and newest snapshot (seconds). */
  start: number;
  end: number;
}

export interface RunnerStatus {
  running: boolean;
  /** Requested speed (see {@link SPEEDS}). */
  speed: number;
  /** Measured: simulated seconds per real second over the last moment. */
  actualSpeed: number;
  /** Version of the circuit the simulation is running. */
  version: number;
  /** Simulated time (seconds). */
  time: number;
  timeline: TimelineInfo;
  /** Time steps per real second, for the curious. */
  stepsPerSecond: number;
}

/** Runner → UI. */
export type RunnerEvent =
  | { type: 'frame'; frame: SimFrame; status: RunnerStatus; full: boolean }
  /** Sounds and lasting changes (a fuse blew): the UI writes the props back to the circuit. */
  | { type: 'events'; events: DeviceEvent[] }
  /** Problems the solver found while running. */
  | { type: 'diagnostics'; diagnostics: Diagnostic[] }
  | { type: 'error'; message: string };
