/** The Field Guide: every part and the ideas behind them. */
import { CATEGORIES, PART_DEFS } from '../../engine';
import { plain } from '../rich';
import { SCENARIOS, type Scenario } from '../scenarios';
import { CHIPS } from './chips';
import { FURTHER } from './further';
import { IDEAS } from './ideas';
import { INSTRUMENTS } from './instruments';
import { KNOW } from './know';
import { OUTPUTS } from './outputs';
import { PASSIVE } from './passive';
import { BOARDS, POWER } from './power';
import { SEMIS } from './semis';
import { SENSORS } from './sensors';
import { SWITCHES } from './switches';
import type { GuideEntry, GuideGroup } from './types';

export type { Chart, Demo, GuideEntry, GuideGroup, Knob, Table } from './types';

const PARTS = [
  ...BOARDS,
  ...POWER,
  ...INSTRUMENTS,
  ...PASSIVE,
  ...SWITCHES,
  ...SEMIS,
  ...CHIPS,
  ...OUTPUTS,
  ...SENSORS,
];

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    id: 'ideas',
    title: 'Ideas to start with',
    blurb: 'What volts, amps and ohms are, and how they hang together.',
    entries: IDEAS,
  },
  {
    id: 'further',
    title: 'Ideas to go further',
    blurb: 'Time, switching, amplifying, and circuits that decide and remember.',
    entries: FURTHER,
  },
  { id: 'know', title: 'Good to know', blurb: 'Letters, colours, symbols and safety.', entries: KNOW },
  // The parts in the same order and under the same headings as in the drawer.
  ...CATEGORIES.map((c) => ({
    id: c.id,
    title: c.name,
    blurb: '',
    entries: PARTS.filter((e) => PART_DEFS[e.part!]?.category === c.id),
  })),
];

export const GUIDE: GuideEntry[] = GUIDE_GROUPS.flatMap((g) => g.entries);

export const findEntry = (id: string | undefined): GuideEntry | undefined => GUIDE.find((e) => e.id === id);

/** The page about a kind of part. */
export const entryOfPart = (type: string): GuideEntry | undefined => GUIDE.find((e) => e.part === type);

/** Ready-made circuits that go with a page: its own first, then those that link to it. */
export const circuitsFor = (entry: GuideEntry): Scenario[] => [
  ...new Set([
    ...(entry.scenarios ?? []).flatMap((id) => SCENARIOS.find((s) => s.id === id) ?? []),
    ...SCENARIOS.filter((s) => s.guide.includes(entry.id)),
  ]),
];

/** What is in a page to be found, in small letters: where a hit counts most comes first. */
const FIELDS = new Map(
  GUIDE.map((e) => [
    e,
    [e.title, e.also ?? '', e.summary, [e.body, e.analogy, e.hood].map(plain).join(' ')].map((t) =>
      t.toLowerCase(),
    ),
  ]),
);

/** What a hit counts in each of them. */
const WORTH = [30, 12, 8, 1];

/** How well a word fits: all of a word is better than its start, and that better than its middle. */
function fit(text: string, word: string): number {
  const at = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(^|[^a-z0-9])${at}($|[^a-z0-9])`).test(text)) return 3;
  if (new RegExp(`(^|[^a-z0-9])${at}`).test(text)) return 2;
  return text.includes(word) ? 1 : 0;
}

/** Pages with all of these words in them, best hits first. */
export function searchGuide(query: string): GuideEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(' ');
  const hits: { entry: GuideEntry; score: number }[] = [];
  for (const [entry, fields] of FIELDS) {
    const scores = words.map((w) => Math.max(...fields.map((f, k) => fit(f, w) * WORTH[k]!)));
    if (scores.includes(0)) continue;
    let score = scores.reduce((a, b) => a + b);
    // "Resistor" is about resistors more than "Resistor and capacitor" is.
    if (fields[0] === whole || entry.id === whole) score += 40;
    else if (fields[0]!.startsWith(whole)) score += 10;
    hits.push({ entry, score });
  }
  return hits.sort((a, b) => b.score - a.score).map((h) => h.entry);
}
