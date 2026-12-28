import type { Circuit } from '../../engine';
import type { Lab } from '../lab';

/** A ready-made circuit to play with. */
export interface Scenario {
  /** Its name in addresses: `#/sandbox?scenario=blinks`. */
  id: string;
  title: string;
  /** One sentence for the gallery. */
  blurb: string;
  circuit: () => Circuit;
  /** Things to try, one after another. (These texts, and `why`, use the markup of rich.ts.) */
  try: string[];
  /** What is behind it. */
  why: string;
  /** Pages of the Field Guide that go with it. */
  guide: string[];
  /** Brings the circuit to the moment its picture shows. (Left out: half a second after power on.) */
  moment?: (lab: Lab) => void;
}

export interface ScenarioGroup {
  id: string;
  title: string;
  blurb: string;
  scenarios: Scenario[];
}
