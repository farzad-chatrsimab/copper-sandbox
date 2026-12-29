/** Where the links in lessons lead. */
import { getContext, setContext } from 'svelte';
import { findChallenge } from '../content/challenges';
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
    case 'challenge':
      return findChallenge(id) ? { href: href('sandbox', [], { challenge: id }) } : null;
    default:
      return null;
  }
}

const READER = Symbol('reader');

/** From here down, links to the Field Guide open right here and don't lead away. */
export const setReader = (show: (id: string) => void): void => void setContext(READER, show);

/** What a click on a link to the Field Guide does. */
export function getReader(): (e: MouseEvent, id: string) => void {
  const show = getContext<((id: string) => void) | undefined>(READER);
  return (e, id) => {
    // (With Ctrl and the like it opens in a new tab, as links do anywhere.)
    if (!show || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    show(id);
  };
}
