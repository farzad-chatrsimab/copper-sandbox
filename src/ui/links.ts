/** Where the links in lessons lead. */
import { findEntry } from '../content/guide';
import { findScenario } from '../content/scenarios';
import { href } from './route';

export interface Link {
  href: string;
  /** Out to the web. */
  outside?: boolean;
  /** The page of the Field Guide it goes to. */
  guide?: string;
}

/** A link written as in rich.ts, or null when it leads nowhere (then only its words are shown). */
export function linkOf(to: string): Link | null {
  if (to.startsWith('https://')) return { href: to, outside: true };
  const colon = to.indexOf(':');
  const id = to.slice(colon + 1);
  switch (to.slice(0, Math.max(0, colon))) {
    case '':
      return findEntry(id) ? { href: href('guide', [id]), guide: id } : null;
    case 'scenario':
      return findScenario(id) ? { href: href('sandbox', [], { scenario: id }) } : null;
    default:
      return null;
  }
}
