/**
 * Circuit documents: creating them, validating them (imports and share links come from
 * strangers, so nothing is trusted) and small helpers for ids and labels.
 */
import { PART_DEFS, resolveProps } from './parts/defs';
import {
  CIRCUIT_FORMAT,
  type Circuit,
  type NoteInstance,
  type PartInstance,
  type Props,
  type Pt,
  type Rot,
  type WireInstance,
} from './types';

export function emptyCircuit(name = 'Untitled circuit'): Circuit {
  return { format: CIRCUIT_FORMAT, version: 1, name, parts: [], wires: [], notes: [] };
}

/** Next free id like `p12` for a prefix, looking at everything already in the circuit. */
export function nextId(taken: Iterable<string>, prefix: string): string {
  let max = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const id of taken) {
    const m = re.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

export function circuitIds(c: Circuit): string[] {
  return [...c.parts.map((p) => p.id), ...c.wires.map((w) => w.id), ...c.notes.map((n) => n.id)];
}

/** The next free label for a part type: R3 when R1 and R2 exist. */
export function nextLabel(c: Circuit, type: string): string {
  const prefix = PART_DEFS[type]?.prefix ?? 'X';
  let max = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const p of c.parts) {
    const m = p.label ? re.exec(p.label) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

/** Whether somebody gave a part a name of its own: OUT, and not LED1. */
export const hasName = (p: PartInstance): boolean =>
  !!p.label && p.label.replace(/\d+$/, '') !== PART_DEFS[p.type]?.prefix;

/** Labels for every part: its own, or prefix + number for parts without one. */
export function partLabels(c: Circuit): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set(c.parts.map((p) => p.label).filter(Boolean));
  const counters = new Map<string, number>();
  for (const p of c.parts) {
    if (p.label) {
      out.set(p.id, p.label);
      continue;
    }
    const prefix = PART_DEFS[p.type]?.prefix ?? 'X';
    let n = counters.get(prefix) ?? 0;
    let label: string;
    do label = `${prefix}${++n}`;
    while (used.has(label));
    counters.set(prefix, n);
    used.add(label);
    out.set(p.id, label);
  }
  return out;
}

// ------------------------------------------------------------------ validation

const ID_RE = /^[\w.-]{1,40}$/;
const MAX_PARTS = 1500;
const MAX_WIRES = 4000;
const MAX_NOTES = 200;
const COORD = 5000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, d: number, lo = -COORD, hi = COORD): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
const str = (v: unknown, d: string, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : d);
const pt = (v: unknown): Pt | null =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
    ? [int(v[0], 0), int(v[1], 0)]
    : null;

function rawProps(raw: unknown): Props {
  const out: Props = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 40)) {
    if (!/^\w{1,32}$/.test(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[k] = v;
  }
  return out;
}

function cleanParts(raw: unknown, problems: string[]): PartInstance[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PartInstance[] = [];
  for (const p of raw.slice(0, MAX_PARTS)) {
    if (!isObj(p)) continue;
    const id = str(p.id, '');
    const type = str(p.type, '');
    if (!ID_RE.test(id) || seen.has(id)) {
      problems.push('A part with a missing or duplicate id was skipped.');
      continue;
    }
    const def = PART_DEFS[type];
    if (!def) {
      problems.push(`Unknown part type "${type.slice(0, 30)}" was skipped.`);
      continue;
    }
    seen.add(id);
    const part: PartInstance = {
      id,
      type,
      x: int(p.x, 0),
      y: int(p.y, 0),
      rot: int(p.rot, 0, 0, 3) as Rot,
      props: resolveProps(def, rawProps(p.props)),
    };
    const label = str(p.label, '', 12).trim();
    if (label) part.label = label;
    out.push(part);
  }
  if (Array.isArray(raw) && raw.length > MAX_PARTS)
    problems.push(`Only the first ${MAX_PARTS} parts were kept.`);
  return out;
}

function cleanWires(raw: unknown, taken: Set<string>, problems: string[]): WireInstance[] {
  if (!Array.isArray(raw)) return [];
  const out: WireInstance[] = [];
  for (const w of raw.slice(0, MAX_WIRES)) {
    if (!isObj(w)) continue;
    const id = str(w.id, '');
    const a = pt(w.a);
    const b = pt(w.b);
    if (!ID_RE.test(id) || taken.has(id) || !a || !b) {
      problems.push('A broken wire was skipped.');
      continue;
    }
    if (a[0] === b[0] && a[1] === b[1]) continue;
    taken.add(id);
    const wire: WireInstance = { id, a, b, color: int(w.color, 10, 0, 15) };
    if (Array.isArray(w.path)) {
      const path = w.path
        .slice(0, 64)
        .map(pt)
        .filter((q): q is Pt => !!q);
      if (path.length) wire.path = path;
    }
    out.push(wire);
  }
  return out;
}

function cleanNotes(raw: unknown, taken: Set<string>): NoteInstance[] {
  if (!Array.isArray(raw)) return [];
  const out: NoteInstance[] = [];
  for (const n of raw.slice(0, MAX_NOTES)) {
    if (!isObj(n)) continue;
    const id = str(n.id, '');
    if (!ID_RE.test(id) || taken.has(id)) continue;
    taken.add(id);
    out.push({
      id,
      x: int(n.x, 0),
      y: int(n.y, 0),
      w: int(n.w, 10, 2, 80),
      h: int(n.h, 4, 1, 60),
      text: str(n.text, '', 2000),
      color: int(n.color, 9, 0, 15),
    });
  }
  return out;
}

export interface NormalizeResult {
  circuit: Circuit;
  /** Plain-language notes about anything that had to be dropped or fixed. */
  problems: string[];
}

/**
 * Turn anything (a parsed file, a decoded share link) into a valid circuit. Unknown parts,
 * broken wires and out-of-range values are dropped or clamped, with a note for each.
 */
export function normalizeCircuit(raw: unknown): NormalizeResult {
  const problems: string[] = [];
  if (!isObj(raw)) return { circuit: emptyCircuit(), problems: ['That is not a circuit file.'] };
  if (raw.format !== CIRCUIT_FORMAT) problems.push('This file does not say it is a Copper Sandbox circuit.');
  const parts = cleanParts(raw.parts, problems);
  const taken = new Set(parts.map((p) => p.id));
  const wires = cleanWires(raw.wires, taken, problems);
  const notes = cleanNotes(raw.notes, taken);
  const circuit: Circuit = {
    format: CIRCUIT_FORMAT,
    version: 1,
    name: str(raw.name, 'Untitled circuit', 80).trim() || 'Untitled circuit',
    parts,
    wires,
    notes,
  };
  return { circuit, problems: [...new Set(problems)] };
}

/** A deep copy (circuits are plain JSON). */
export function cloneCircuit(c: Circuit): Circuit {
  return JSON.parse(JSON.stringify(c)) as Circuit;
}
