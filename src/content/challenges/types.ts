import type { Circuit } from '../../engine';
import type { Attempt } from './attempt';

/** One thing the judge looked at, and what it saw. */
export interface Finding {
  ok: boolean;
  text: string;
}

/** What some lights have to do for every way to set some switches. */
export interface Table {
  inputs: string[];
  outputs: string[];
  rule: (...on: boolean[]) => boolean[];
}

/** One line of it, and what the judge saw there (null: a glow that is neither yes nor no). */
export interface Row {
  inputs: boolean[];
  got: (boolean | null)[];
}

export interface Verdict {
  solved: boolean;
  findings: Finding[];
  rows?: Row[];
  /** How many parts were added to what was there. */
  parts: number;
}

/** A puzzle: a bench with something missing. How it gets done is up to whoever plays. */
export interface Challenge {
  /** Its name in addresses: `#/sandbox?challenge=light`. */
  id: string;
  title: string;
  /** One sentence for the list. */
  blurb: string;
  /** 1: a few wires. 2: some thinking. 3: an evening. */
  level: 1 | 2 | 3;
  /**
   * The bench to begin with or, `solved`, one way to do it. Parts with a label belong to the task:
   * the judge looks for them by that name.
   */
  bench: (solved: boolean) => Circuit;
  /** What to do. (This and the other texts use the markup of rich.ts.) */
  goal: string;
  table?: Table;
  /** From a nudge to nearly everything. */
  hints: string[];
  /** Tries the circuit out, and writes down what it finds. */
  check: (t: Attempt) => void;
  /** What there is to say once it works. */
  done: string;
  /** Pages of the Field Guide that go with it. */
  guide: string[];
}

export interface ChallengeGroup {
  id: string;
  title: string;
  blurb: string;
  challenges: Challenge[];
}
