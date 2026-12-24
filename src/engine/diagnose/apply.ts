/** Carrying out a fix on a part of the circuit document. */
import { legsOf } from '../geometry';
import { damageOf, damageProps } from '../parts/damage';
import type { PartChange, PartInstance, Rot } from '../types';

/** The same part, as good as new. */
export function mended(part: PartInstance): PartInstance {
  if (!damageOf(part.type, part.props)) return part;
  return { ...part, props: { ...part.props, ...damageProps(part.type, '') } };
}

/** The same part turned end for end: its first two legs trade places. */
export function turnedRound(part: PartInstance): PartInstance {
  const other = legsOf(part)[1];
  if (!other) return part;
  return { ...part, x: other.x, y: other.y, rot: ((part.rot + 2) % 4) as Rot };
}

/** The part after a change that was suggested (and in working order again). */
export function applyChange(part: PartInstance, change: PartChange): PartInstance {
  const p = mended({ ...part, props: { ...part.props, ...change.props } });
  return change.flip ? turnedRound(p) : p;
}
