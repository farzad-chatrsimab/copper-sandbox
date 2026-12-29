/** Which page of the Field Guide helps with a problem on the bench. */
import { entryOfPart, findEntry } from './index';
import type { GuideEntry } from './types';

/** By the problem's code. For all the others it is the page of the part that has the problem. */
export const PROBLEM_PAGES: Record<string, string> = {
  backwards: 'polarity',
  'battery-short': 'short-circuit',
  'battery-overloaded': 'short-circuit',
  'source-short': 'short-circuit',
  'no-power': 'circuit',
  'floating-leg': 'circuit',
  unplugged: 'breadboard',
  'shorted-part': 'breadboard',
  overheating: 'heat',
  'resistor-burnt': 'heat',
  spikes: 'inductor',
  'transistor-spiked': 'inductor',
  singular: 'how-real',
  'solver-struggling': 'how-real',
};

export const pageAbout = (code: string, partType?: string): GuideEntry | undefined =>
  findEntry(PROBLEM_PAGES[code]) ?? (partType ? entryOfPart(partType) : undefined);
