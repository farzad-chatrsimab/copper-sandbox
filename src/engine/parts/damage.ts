/**
 * What can break, and what is left behind. A broken part carries a mark in its properties
 * (`dead`, or `blown` for a fuse and a multimeter with one inside), so damage is saved,
 * shared, undone and drawn like anything else about the part. Replacing it just clears the mark.
 */
import type { Props } from '../types';

export type Damage =
  /** Burnt through: no current gets past any more. */
  | 'burnt'
  /** Melted into a short circuit: current flows whether it should or not. */
  | 'short'
  /** An electrolytic that blew its vent and dried out. */
  | 'popped'
  /** A MOSFET with a hole punched in its gate: it can't switch on any more. */
  | 'gate';

const DAMAGES: ReadonlySet<string> = new Set<Damage>(['burnt', 'short', 'popped', 'gate']);

/** Parts that only lose a fuse: a wire that melted. */
const FUSED: ReadonlySet<string> = new Set(['fuse', 'meter']);

/** Parts with several lights in them: `lost` says which ones have burned out (a bit for each). */
const SEVERAL: ReadonlySet<string> = new Set(['rgb', 'display']);

/** How a part with these properties is broken ('' while it works). */
export function damageOf(type: string, props: Props): Damage | '' {
  if (FUSED.has(type)) return props.blown === true ? 'burnt' : '';
  const d = props.dead;
  return typeof d === 'string' && DAMAGES.has(d) ? (d as Damage) : '';
}

/** The properties that mark a part as broken in this way, or ('') as good as new. */
export function damageProps(type: string, damage: Damage | ''): Props {
  if (FUSED.has(type)) return { blown: damage !== '' };
  return SEVERAL.has(type) && !damage ? { dead: '', lost: 0 } : { dead: damage };
}

/** What a broken part looks like and does now, in a few words. */
export function damageText(type: string, damage: Damage): string {
  if (SEVERAL.has(type)) return 'Some of its lights have burned out and stay dark.';
  if (type === 'meter') return 'It can no longer measure milliamps. Everything else on it still works.';
  if (type === 'reed') return 'Its contacts have welded together: it stays on, magnet or not.';
  switch (damage) {
    case 'short':
      return 'It melted inside, and current now runs straight through it.';
    case 'popped':
      return 'It burst its vent and dried out: no current gets through any more.';
    case 'gate':
      return "Its gate is punctured, so it can't switch on any more. From the outside you can't tell.";
    case 'burnt':
      return type === 'fuse'
        ? 'Its wire has melted: no current gets through any more.'
        : 'It is burnt through: no current gets past any more.';
  }
}
