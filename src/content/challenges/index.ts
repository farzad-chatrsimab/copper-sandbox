/** The challenges, by topic. In any order, and nothing is locked. */
import { YES_AND_NO } from './logic';
import { VOLTS } from './power';
import { SENSES } from './senses';
import { SPARKS } from './sparks';
import type { Challenge, ChallengeGroup } from './types';

export type { Challenge, ChallengeGroup, Finding, Row, Table, Verdict } from './types';

export const CHALLENGE_GROUPS: ChallengeGroup[] = [
  {
    id: 'sparks',
    title: 'First sparks',
    blurb: 'Lights, resistors, a knob and two switches.',
    challenges: SPARKS,
  },
  {
    id: 'senses',
    title: 'Time and senses',
    blurb: 'Circuits that wait, blink, hum, and notice what goes on around them.',
    challenges: SENSES,
  },
  {
    id: 'volts',
    title: 'Volts and muscles',
    blurb: 'Steady voltages, bigger signals, and something that moves.',
    challenges: VOLTS,
  },
  {
    id: 'yes-and-no',
    title: 'Yes and no',
    blurb: 'Two switches ask, a light answers. Computers are made of these.',
    challenges: YES_AND_NO,
  },
];

export const CHALLENGES: Challenge[] = CHALLENGE_GROUPS.flatMap((g) => g.challenges);

export const findChallenge = (id: string | undefined): Challenge | undefined =>
  CHALLENGES.find((c) => c.id === id);
