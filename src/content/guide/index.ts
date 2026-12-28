import type { GuideEntry } from './types';

export type { GuideEntry } from './types';

export const GUIDE: GuideEntry[] = [];

export const findEntry = (id: string | undefined): GuideEntry | undefined => GUIDE.find((e) => e.id === id);
