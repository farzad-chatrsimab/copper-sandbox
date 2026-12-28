import type { Circuit, Props } from '../../engine';
import type { Lab } from '../lab';

/** New settings, by part. */
export type Settings = Record<string, Props>;

/** Something to turn, flip or press below a moving picture. */
export type Knob =
  | {
      kind: 'dial';
      label: string;
      from: number;
      to: number;
      at: number;
      unit: string;
      /** Equal turns multiply: for resistances and light, which go over many sizes. */
      log?: boolean;
      /** Only multiples of this. */
      step?: number;
      set: (x: number) => Settings;
    }
  | { kind: 'switch'; label: string; on: boolean; set: (on: boolean) => Settings }
  | {
      kind: 'choice';
      label: string;
      at: string;
      choices: [value: string, name: string][];
      set: (v: string) => Settings;
    }
  /** A push button in the circuit, by its id. */
  | { kind: 'button'; label: string; part: string };

/** A picture that moves: a little circuit that really runs. */
export interface Demo {
  circuit: () => Circuit;
  /** The part whose inside is shown. Left out: the bench itself. */
  inside?: string;
  knobs: readonly Knob[];
  /** Simulated seconds that go by in a real one (1, if left out). */
  speed?: number;
  /** What the numbers come to right now. (A close-up tells its own tale.) */
  say?: (lab: Lab) => string;
}

/** Pictures drawn in a way of their own: the bands of a resistor, the symbols of a schematic. */
export type Chart = 'bands' | 'symbols';

export interface Table {
  head: string[];
  rows: string[][];
  note?: string;
}

/** A page of the Field Guide. (The texts use the markup of rich.ts.) */
export interface GuideEntry {
  /** Its name in addresses and links: `#/guide/led`, `[LED](led)`. */
  id: string;
  title: string;
  /** One sentence, for lists and as the first line. */
  summary: string;
  /** The kind of part it is about. */
  part?: string;
  /** A picture for the ideas, from assets/icons.ts. */
  icon?: string;
  /** Other words somebody may look for. */
  also?: string;
  body: string;
  analogy: string;
  /** Under the hood: the sums, and why it is so. */
  hood: string;
  figure?: Demo | Chart;
  table?: () => Table;
  /** Pages that go well with it. */
  see?: readonly string[];
  /** Ready-made circuits that show it, besides those that link here themselves. */
  scenarios?: readonly string[];
}

export interface GuideGroup {
  id: string;
  title: string;
  blurb: string;
  entries: GuideEntry[];
}
