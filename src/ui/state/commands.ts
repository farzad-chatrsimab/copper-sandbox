/**
 * Undo/redo with the command pattern. Every edit to a circuit is a {@link Command} that can
 * apply and revert itself. {@link History} keeps the two stacks and merges bursts (typing in
 * a field, nudging with the arrow keys) into one undo step.
 */
import type { Circuit, NoteInstance, PartInstance, WireInstance } from '../../engine';

export interface Command {
  readonly label: string;
  apply(c: Circuit): void;
  revert(c: Circuit): void;
  /** Absorb a command that immediately follows this one. Returns true if it did. */
  merge?(next: Command): boolean;
}

export interface Items {
  parts: PartInstance[];
  wires: WireInstance[];
  notes: NoteInstance[];
}

export interface ItemIds {
  parts: string[];
  wires: string[];
  notes: string[];
}

export const noItems = (): Items => ({ parts: [], wires: [], notes: [] });

export const itemCount = (i: Items): number => i.parts.length + i.wires.length + i.notes.length;

export const clonePart = (p: PartInstance): PartInstance => ({ ...p, props: { ...p.props } });

export function cloneWire(w: WireInstance): WireInstance {
  const out: WireInstance = { id: w.id, a: [w.a[0], w.a[1]], b: [w.b[0], w.b[1]], color: w.color };
  if (w.path?.length) out.path = w.path.map(([x, y]) => [x, y]);
  return out;
}

export const cloneNote = (n: NoteInstance): NoteInstance => ({ ...n });

export const cloneItems = (i: Items): Items => ({
  parts: i.parts.map(clonePart),
  wires: i.wires.map(cloneWire),
  notes: i.notes.map(cloneNote),
});

function removeById<T extends { id: string }>(list: T[], ids: Set<string>): void {
  let j = 0;
  for (let i = 0; i < list.length; i++) if (!ids.has(list[i]!.id)) list[j++] = list[i]!;
  list.length = j;
}

function replaceById<T extends { id: string }>(list: T[], items: T[], clone: (t: T) => T): void {
  if (!items.length) return;
  const byId = new Map(items.map((t) => [t.id, t]));
  for (let i = 0; i < list.length; i++) {
    const next = byId.get(list[i]!.id);
    if (next) list[i] = clone(next);
  }
}

const idsOf = (i: Items): string =>
  [...i.parts.map((p) => p.id), '|', ...i.wires.map((w) => w.id), '|', ...i.notes.map((n) => n.id)].join(',');

/** Add parts, wires and notes (placing from the drawer, pasting, wiring). */
export class AddItems implements Command {
  constructor(
    readonly label: string,
    readonly items: Items,
  ) {}
  apply(c: Circuit): void {
    c.parts.push(...this.items.parts.map(clonePart));
    c.wires.push(...this.items.wires.map(cloneWire));
    c.notes.push(...this.items.notes.map(cloneNote));
  }
  revert(c: Circuit): void {
    removeById(c.parts, new Set(this.items.parts.map((p) => p.id)));
    removeById(c.wires, new Set(this.items.wires.map((w) => w.id)));
    removeById(c.notes, new Set(this.items.notes.map((n) => n.id)));
  }
}

/**
 * Remove items. Wires are separate things on a bench, so removing a part leaves the wires
 * that touched it where they are (their ends are now loose).
 */
export class RemoveItems implements Command {
  private parts: [number, PartInstance][] = [];
  private wires: [number, WireInstance][] = [];
  private notes: [number, NoteInstance][] = [];

  constructor(
    readonly label: string,
    circuit: Circuit,
    ids: Partial<ItemIds>,
  ) {
    const parts = new Set(ids.parts ?? []);
    const wires = new Set(ids.wires ?? []);
    const notes = new Set(ids.notes ?? []);
    circuit.parts.forEach((p, i) => parts.has(p.id) && this.parts.push([i, clonePart(p)]));
    circuit.wires.forEach((w, i) => wires.has(w.id) && this.wires.push([i, cloneWire(w)]));
    circuit.notes.forEach((n, i) => notes.has(n.id) && this.notes.push([i, cloneNote(n)]));
  }

  get count(): number {
    return this.parts.length + this.wires.length + this.notes.length;
  }

  apply(c: Circuit): void {
    removeById(c.parts, new Set(this.parts.map(([, p]) => p.id)));
    removeById(c.wires, new Set(this.wires.map(([, w]) => w.id)));
    removeById(c.notes, new Set(this.notes.map(([, n]) => n.id)));
  }
  revert(c: Circuit): void {
    // Back at their old positions (ascending), so the drawing order comes back too.
    for (const [i, p] of this.parts) c.parts.splice(i, 0, clonePart(p));
    for (const [i, w] of this.wires) c.wires.splice(i, 0, cloneWire(w));
    for (const [i, n] of this.notes) c.notes.splice(i, 0, cloneNote(n));
  }
}

/**
 * Change existing items: moving, rotating, re-plugging a wire end, editing properties.
 * Holds a copy of each changed item before and after. Edits with the same `mergeKey` that
 * follow each other closely (arrow-key nudges, typing a value) become one undo step.
 */
export class ChangeItems implements Command {
  constructor(
    readonly label: string,
    private before: Items,
    private after: Items,
    readonly mergeKey: string | null = null,
  ) {
    this.before = cloneItems(before);
    this.after = cloneItems(after);
  }
  apply(c: Circuit): void {
    put(c, this.after);
  }
  revert(c: Circuit): void {
    put(c, this.before);
  }
  merge(next: Command): boolean {
    if (!(next instanceof ChangeItems) || !this.mergeKey || next.mergeKey !== this.mergeKey) return false;
    if (idsOf(this.after) !== idsOf(next.after)) return false;
    this.after = next.after;
    return true;
  }
}

/** Write copies of these items over the ones with the same ids. */
export function putItems(c: Circuit, items: Items): void {
  put(c, items);
}

function put(c: Circuit, items: Items): void {
  replaceById(c.parts, items.parts, clonePart);
  replaceById(c.wires, items.wires, cloneWire);
  replaceById(c.notes, items.notes, cloneNote);
}

export class RenameCircuit implements Command {
  readonly label = 'Rename circuit';
  constructor(
    private before: string,
    private after: string,
  ) {}
  apply(c: Circuit): void {
    c.name = this.after;
  }
  revert(c: Circuit): void {
    c.name = this.before;
  }
  merge(next: Command): boolean {
    if (!(next instanceof RenameCircuit)) return false;
    this.after = next.after;
    return true;
  }
}

/** Several commands as one undo step. */
export class Batch implements Command {
  constructor(
    readonly label: string,
    readonly commands: Command[],
  ) {}
  apply(c: Circuit): void {
    for (const cmd of this.commands) cmd.apply(c);
  }
  revert(c: Circuit): void {
    for (let i = this.commands.length - 1; i >= 0; i--) this.commands[i]!.revert(c);
  }
}

/** The undo and redo stacks. */
export class History {
  private done: Command[] = [];
  private undone: Command[] = [];
  private lastAt = -Infinity;

  constructor(
    private readonly limit = 300,
    /** Commands closer together than this (ms) may merge. */
    private readonly mergeWindow = 1200,
  ) {}

  /** Apply `cmd` to the circuit and record it. */
  run(circuit: Circuit, cmd: Command, now = Date.now()): void {
    cmd.apply(circuit);
    this.undone = [];
    const top = this.done[this.done.length - 1];
    if (top?.merge && now - this.lastAt < this.mergeWindow && top.merge(cmd)) {
      this.lastAt = now;
      return;
    }
    this.done.push(cmd);
    if (this.done.length > this.limit) this.done.shift();
    this.lastAt = now;
  }

  /** Record a command whose change is already in the circuit (a drag that previewed live). */
  record(cmd: Command): void {
    this.undone = [];
    this.done.push(cmd);
    if (this.done.length > this.limit) this.done.shift();
    this.seal();
  }

  /** Stop the next command from merging into the last one (after a pointer-up, say). */
  seal(): void {
    this.lastAt = -Infinity;
  }

  undo(circuit: Circuit): Command | null {
    const cmd = this.done.pop();
    if (!cmd) return null;
    cmd.revert(circuit);
    this.undone.push(cmd);
    this.seal();
    return cmd;
  }

  redo(circuit: Circuit): Command | null {
    const cmd = this.undone.pop();
    if (!cmd) return null;
    cmd.apply(circuit);
    this.done.push(cmd);
    this.seal();
    return cmd;
  }

  clear(): void {
    this.done = [];
    this.undone = [];
    this.seal();
  }

  get undoLabel(): string | null {
    return this.done[this.done.length - 1]?.label ?? null;
  }

  get redoLabel(): string | null {
    return this.undone[this.undone.length - 1]?.label ?? null;
  }
}
