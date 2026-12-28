/** Close-ups: what goes on inside a part, drawn from what the simulation knows about it. */
import { damageOf, type Netlist, type PartInstance } from '../../engine';
import { ROOM } from '../../engine/parts/heat';
import { SLOT } from '../../styles/palette';
import { Camera } from '../bench/camera';
import { flagText, joined, netVolts, swings, voltSlot, type LiveFrame } from '../bench/live';
import { AP } from '../bench/painter';
import { voltsText } from '../bench/readings';
import { breadboard, stripsOf } from './board';
import { CHIPS } from './chips';
import { JUNCTIONS } from './junctions';
import { METALS } from './metals';
import { MOVING } from './moving';
import { H, Motion, Pen, W, type CloseUp, type Inside, type Sign } from './stage';
import { STORES } from './stores';
import { TRANSISTORS } from './transistors';

export { H, Motion, W } from './stage';
export type { CloseUp, Inside, Sign } from './stage';

const INSIDE: Record<string, CloseUp> = {
  breadboard,
  ...METALS,
  ...STORES,
  ...JUNCTIONS,
  ...TRANSISTORS,
  ...MOVING,
  ...CHIPS,
};

/** The close-up of a kind of part, if there is anything to see in it. */
export const closeUpOf = (type: string): CloseUp | null => INSIDE[type] ?? null;

/**
 * Everything a close-up needs to know about a part. Without a frame the power is off; the netlist
 * still tells what is connected to what.
 */
export function insideOf(
  part: PartInstance,
  live: LiveFrame | null,
  motion: Motion,
  colours = true,
  nl: Netlist | undefined = live?.netlist,
): Inside {
  const p = nl?.parts[nl.partIndex.get(part.id) ?? -1];
  const board = part.type === 'breadboard';
  const legs = new Map(p?.legs.map((l, k) => [l.name, k]) ?? []);
  const v = (leg: string): number => {
    const k = legs.get(leg);
    const volts = live && p && k !== undefined ? netVolts(live, p.legs[k]!.net) : 0;
    return Number.isFinite(volts) ? volts : 0;
  };
  const on = !!live && (!!p || board);
  const tint = (volts: number): number =>
    on ? ((colours ? voltSlot(volts, live.vmax) : null) ?? SLOT.COPPER) : SLOT.STEEL;
  const swing = (leg: string): [number, number] | null => {
    const k = legs.get(leg);
    const range = on && p && k !== undefined ? swings(live, p.legs[k]!.net) : null;
    return on && motion.habit(leg, live.frame, !!range) ? range : null;
  };
  const r = (on && live.frame.readouts[part.id]) || {};
  return {
    part,
    on,
    damage: damageOf(part.type, part.props),
    v,
    i(leg) {
      const k = legs.get(leg);
      return on && p && k !== undefined ? (live.frame.i[p.legBase + k] ?? 0) : 0;
    },
    hue: (leg) => tint(v(leg)),
    tint,
    text(leg) {
      const k = legs.get(leg);
      if (!on || !p || k === undefined) return '';
      if (swing(leg)) return flagText(live, p.legs[k]!.net);
      // (Less than a millivolt is what leaks through an open contact.)
      const volts = v(leg);
      return voltsText(Math.abs(volts) < 1e-3 ? 0 : volts);
    },
    swing,
    busy: on && !!p?.legs.map((l) => swing(l.name)).some((x) => x !== null),
    wired(leg) {
      const k = legs.get(leg);
      return !nl || !p || (k !== undefined && joined(nl, p, k));
    },
    r,
    watts: on && p ? (live.frame.p[p.index] ?? 0) : 0,
    celsius: r.celsius ?? ROOM,
    vmax: live?.vmax ?? 1,
    strips: board ? stripsOf(part, nl, live) : [],
  };
}

/** What there is to say about a close-up right now. */
export interface Tale {
  title: string;
  /** How such a part works at all. */
  about: string;
  /** What goes on in this one. */
  now: string;
  /** The sum behind it, or nothing. */
  sum: string;
}

export const NO_TALE: Tale = { title: '', about: '', now: '', sum: '' };

export function tell(up: CloseUp, s: Inside): Tale {
  const say = (t: string | ((s: Inside) => string)): string => (typeof t === 'function' ? t(s) : t);
  return {
    title: say(up.title),
    about: say(up.about),
    now: up.now(s),
    sum: s.on ? (up.sum?.(s) ?? '') : '',
  };
}

export const sameTale = (a: Tale, b: Tale): boolean =>
  a.now === b.now && a.sum === b.sum && a.title === b.title && a.about === b.about;

/** Draw a close-up with its top left corner at the canvas's, `scale` screen pixels to an art pixel. */
export function drawInside(
  ctx: CanvasRenderingContext2D,
  closeUp: CloseUp,
  s: Inside,
  motion: Motion,
  scale: number,
): void {
  const cam = new Camera();
  cam.x = cam.y = 0;
  cam.zoom = AP * scale;
  const pen = new Pen(ctx, cam, s, motion);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W * scale, H * scale);
  ctx.clip();
  pen.rect(0, 0, W, H, SLOT.VOID);
  closeUp.draw(pen, s);
  ctx.restore();
}

/** What every sign in the pictures stands for. */
export const SIGNS: Record<Sign, string> = {
  electron: 'An electron (−)',
  hole: 'A hole: a place where an electron is missing',
  plus: 'Plus charge: too few electrons here',
  minus: 'Minus charge: too many electrons here',
  photon: 'A bit of light',
  atom: 'Atoms: the hotter, the more they shake',
  field: 'A magnetic field',
  insulator: 'An insulator: no electron gets through',
  current: 'Current, counted from + to −: the other way than electrons go',
};

/** The size of the picture of a sign (art pixels). */
export const SIGN = { w: 13, h: 9 } as const;

/** One of the signs on its own, for the explanation beside a picture. */
export function drawSign(ctx: CanvasRenderingContext2D, sign: Sign, scale: number): void {
  const cam = new Camera();
  cam.x = cam.y = 0;
  cam.zoom = AP * scale;
  const motion = new Motion();
  const part: PartInstance = { id: '', type: 'resistor', x: 0, y: 0, rot: 0, props: {} };
  const pen = new Pen(ctx, cam, insideOf(part, null, motion), motion);
  const [x, y] = [Math.floor(SIGN.w / 2), Math.floor(SIGN.h / 2)];
  pen.rect(0, 0, SIGN.w, SIGN.h, SLOT.VOID);
  if (sign === 'electron') pen.electron(x, y);
  else if (sign === 'hole') pen.hole(x, y);
  else if (sign === 'plus' || sign === 'minus') pen.sign(x, y, sign === 'plus');
  else if (sign === 'photon') pen.photon(x + 5, y, 1, 0, SLOT.AMBER);
  else if (sign === 'atom')
    for (const [ax, ay] of [
      [2, 2],
      [6, 2],
      [10, 2],
      [4, 5],
      [8, 5],
    ] as const)
      pen.rect(ax, ay, 2, 2, SLOT.STEEL);
  else if (sign === 'field') for (let k = 1; k < SIGN.w; k += 3) pen.rect(k, y, 2, 1, SLOT.PATINA);
  else if (sign === 'insulator') pen.rect(1, 2, SIGN.w - 2, 5, SLOT.PATINA, 0.4);
  else pen.arrow(x - 3, y - 2, 'right');
}
