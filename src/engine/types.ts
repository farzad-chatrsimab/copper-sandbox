/**
 * Core types shared by the engine, the bench editor and the worker protocol.
 * Everything here is plain data (JSON-friendly) so circuits can be saved, shared and diffed.
 *
 * Positions are in grid cells. One cell is one breadboard hole pitch: 0.1 inch (2.54 mm).
 * Connections come from positions: a leg in a breadboard hole joins that hole's metal
 * strip, and anything at exactly the same point (two legs, a leg and a wire end) touches.
 */

/** A grid point `[x, y]`. */
export type Pt = [number, number];

/** Quarter turns clockwise. */
export type Rot = 0 | 1 | 2 | 3;

export type PropValue = string | number | boolean;
export type Props = Record<string, PropValue>;

// ------------------------------------------------------------------ circuit document

export interface PartInstance {
  id: string;
  type: string;
  /** The part's anchor (its first leg, or a breadboard's corner), in grid cells. */
  x: number;
  y: number;
  rot: Rot;
  label?: string;
  props: Props;
}

export interface WireInstance {
  id: string;
  /** The two ends. A wire connects only at its ends, never where it crosses something. */
  a: Pt;
  b: Pt;
  /** Bend points between the ends. */
  path?: Pt[];
  /** Insulation colour: a palette slot. */
  color: number;
}

export interface NoteInstance {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: number;
}

export const CIRCUIT_FORMAT = 'copper-sandbox/circuit';

export interface Circuit {
  format: typeof CIRCUIT_FORMAT;
  version: 1;
  name: string;
  parts: PartInstance[];
  wires: WireInstance[];
  notes: NoteInstance[];
}

// ------------------------------------------------------------------ diagnostics

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  code: string;
  severity: Severity;
  /** Short headline, e.g. "LED1 burned out". */
  title: string;
  /** Plain-language explanation of what is wrong and why it matters. */
  detail: string;
  /** Suggested fix, worked out from the circuit when possible. */
  fix?: string;
  parts?: string[];
  wires?: string[];
  /** Simulation time (seconds) for runtime events. */
  time?: number;
  /** How many times this runtime event repeated. */
  count?: number;
}

export const pointKey = (x: number, y: number): string => `${x},${y}`;
