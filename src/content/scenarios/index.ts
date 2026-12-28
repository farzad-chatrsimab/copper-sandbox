/** The ready-made circuits, by topic. In any order, and nothing is locked. */
import { AMPLIFYING } from './amplify';
import { BASICS } from './basics';
import { BREAKING } from './breaking';
import { LOGIC } from './logic';
import { MOVING } from './moving';
import { POWER } from './power';
import { SENSING } from './sensing';
import { SOUND } from './sound';
import { TIME } from './time';
import type { Scenario, ScenarioGroup } from './types';

export type { Scenario, ScenarioGroup } from './types';

export const SCENARIO_GROUPS: ScenarioGroup[] = [
  {
    id: 'basics',
    title: 'First steps',
    blurb: 'Loops, lights, and what happens to volts and amps on the way.',
    scenarios: BASICS,
  },
  {
    id: 'breaking',
    title: 'Break something',
    blurb: 'Nothing here costs money, so let us see what happens.',
    scenarios: BREAKING,
  },
  {
    id: 'time',
    title: 'Time',
    blurb: 'Things that fill up, run down, blink and ring.',
    scenarios: TIME,
  },
  { id: 'sound', title: 'Sound', blurb: 'Turn the sound on for these.', scenarios: SOUND },
  {
    id: 'sensing',
    title: 'Sensing',
    blurb: 'Circuits that notice light, warmth and burglars.',
    scenarios: SENSING,
  },
  {
    id: 'power',
    title: 'Power',
    blurb: 'Where the volts come from, and how to keep them steady.',
    scenarios: POWER,
  },
  { id: 'moving', title: 'Moving', blurb: 'Motors and magnets.', scenarios: MOVING },
  {
    id: 'amplifying',
    title: 'Amplifying',
    blurb: 'Something small moves something big.',
    scenarios: AMPLIFYING,
  },
  {
    id: 'logic',
    title: 'Logic',
    blurb: 'Yes and no, made of transistors: what computers are built of.',
    scenarios: LOGIC,
  },
];

export const SCENARIOS: Scenario[] = SCENARIO_GROUPS.flatMap((g) => g.scenarios);

export const findScenario = (id: string | undefined): Scenario | undefined =>
  SCENARIOS.find((s) => s.id === id);
