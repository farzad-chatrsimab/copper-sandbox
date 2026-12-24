/**
 * Everything that is wrong, as one list for the Problems panel, the badges on the bench and
 * the inspector: what broke and why, what is being pushed too hard right now, and what
 * checking the wiring turned up.
 */
import { damageOf, type Diagnostic, type FixAction, type PartInstance } from '../engine';

export interface Findings {
  parts: readonly PartInstance[];
  /** Why parts broke, by part: the latest explanation for each. */
  broken: ReadonlyMap<string, Diagnostic>;
  /** What is wrong in the running circuit at this moment. */
  running: readonly Diagnostic[];
  /** What checking the wiring found. */
  wiring: readonly Diagnostic[];
}

export interface Problem extends Diagnostic {
  /** The same for as long as it is the same problem. */
  key: string;
  /** The broken part it explains, which can be replaced. */
  broken?: string;
}

const RANK = { error: 0, warning: 1, info: 2 } as const;

/**
 * The problems, worst first. An explanation of why a part broke is there for as long as the
 * part is still broken: it comes and goes with replacing it, undoing that, and rewinding.
 */
export function problemList(f: Findings): Problem[] {
  const parts = new Map(f.parts.map((p) => [p.id, p]));
  const isBroken = (id: string) => {
    const p = parts.get(id);
    return !!p && damageOf(p.type, p.props) !== '';
  };
  const out: Problem[] = [];
  const keys = new Map<string, number>();
  const add = (from: string, d: Diagnostic, broken?: string) => {
    const name = [from, d.code, ...(d.parts ?? []), ...(d.wires ?? [])].join(' ');
    const n = keys.get(name) ?? 0;
    keys.set(name, n + 1);
    out.push({ ...d, key: n ? `${name} ${n}` : name, ...(broken ? { broken } : {}) });
  };
  for (const [id, d] of f.broken) if (isBroken(id)) add('broke', d, id);
  for (const d of f.running) {
    // A part that was just taken away can't be in trouble.
    if (!d.parts?.length || d.parts.some((id) => parts.has(id))) add('now', d);
  }
  for (const d of f.wiring) {
    const id = d.code === 'broken-part' ? d.parts?.[0] : undefined;
    // "LED1 is broken" adds nothing to "LED1 burned out, and here is why" (and it may have been
    // replaced since the wiring was checked).
    if (id && (f.broken.has(id) || !isBroken(id))) continue;
    add('wiring', d, id);
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

/** Whether a suggested fix can still be carried out: the parts it changes are still there. */
export function canFix(action: FixAction, parts: readonly PartInstance[]): boolean {
  return action.kind === 'place' || action.changes.every((c) => parts.some((p) => p.id === c.part));
}

/** The worst problem of each part, for its badge. Friendly notes don't get one. */
export function badgesOf(problems: readonly Problem[]): Map<string, 'error' | 'warning'> {
  const out = new Map<string, 'error' | 'warning'>();
  for (const d of problems) {
    if (d.severity === 'info') continue;
    for (const id of d.parts ?? []) if (out.get(id) !== 'error') out.set(id, d.severity);
  }
  return out;
}
