/** What is selected on the bench: plain sets of ids, replaced (never mutated) on change. */
export interface Selection {
  parts: ReadonlySet<string>;
  wires: ReadonlySet<string>;
  notes: ReadonlySet<string>;
}

export const NO_SELECTION: Selection = { parts: new Set(), wires: new Set(), notes: new Set() };

export function selectionOf(ids: {
  parts?: Iterable<string>;
  wires?: Iterable<string>;
  notes?: Iterable<string>;
}): Selection {
  return {
    parts: new Set(ids.parts ?? []),
    wires: new Set(ids.wires ?? []),
    notes: new Set(ids.notes ?? []),
  };
}

export const selectionSize = (s: Selection): number => s.parts.size + s.wires.size + s.notes.size;

export const selectionIds = (s: Selection) => ({
  parts: [...s.parts],
  wires: [...s.wires],
  notes: [...s.notes],
});

/** Add or remove ids (shift-click). */
export function toggled(s: Selection, kind: keyof Selection, id: string): Selection {
  const next = new Set(s[kind]);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return { ...s, [kind]: next };
}

export function union(a: Selection, b: Selection): Selection {
  return {
    parts: new Set([...a.parts, ...b.parts]),
    wires: new Set([...a.wires, ...b.wires]),
    notes: new Set([...a.notes, ...b.notes]),
  };
}
