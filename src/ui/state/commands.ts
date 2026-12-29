/**
 * Undo/redo with the command pattern. Every edit to a circuit is a {@link Command} that can
 * apply and revert itself. {@link History} keeps the two stacks and merges bursts (typing in
 * a field, nudging with the arrow keys) into one undo step.
 *
 * While the circuit runs, parts change by themselves: a switch is flipped, an LED burns out.
 * That can happen at any moment, also during a drag or between an edit and its undo. So an
 * edit only ever writes what it is about, never a whole old copy of a part: undoing a move
 * doesn't bring a burnt LED back to life.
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

/** `now` with whatever differs between `before` and `after` written over it, and nothing else. */
function patch<T extends object>(now: T, before: T, after: T): T {
  const out = { ...now };
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (before[k] === after[k]) continue;
    if (after[k] === undefined) delete out[k];
    else out[k] = after[k];
  }
  return out;
}

/** The items after a change from `before` to `after`. */
function change(c: Items, before: Items, after: Items): void {
  const was = new Map(before.parts.map((p) => [p.id, p]));
  const becomes = new Map(after.parts.map((p) => [p.id, p]));
  c.parts.forEach((p, i) => {
    const a = was.get(p.id);
    const b = becomes.get(p.id);
    if (a && b) c.parts[i] = { ...patch(p, a, b), props: patch(p.props, a.props, b.props) };
  });
  replaceById(c.wires, after.wires, cloneWire);
  replaceById(c.notes, after.notes, cloneNote);
}

/** Put items where these ones are. What the parts are like by now stays as it is. */
export function placeItems(c: Circuit, items: Items): void {
  const at = new Map(items.parts.map((p) => [p.id, p]));
  c.parts.forEach((p, i) => {
    const to = at.get(p.id);
    if (to) c.parts[i] = { ...p, x: to.x, y: to.y, rot: to.rot };
  });
  replaceById(c.wires, items.wires, cloneWire);
  replaceById(c.notes, items.notes, cloneNote);
}

const idsOf = (i: Items): string =>
  [...i.parts.map((p) => p.id), '|', ...i.wires.map((w) => w.id), '|', ...i.notes.map((n) => n.id)].join(',');

/** Add parts, wires and notes (placing from the drawer, pasting, wiring). */
export class AddItems implements Command {
  constructor(
    readonly label: string,
    private items: Items,
  ) {}
  apply(c: Circuit): void {
    c.parts.push(...this.items.parts.map(clonePart));
    c.wires.push(...this.items.wires.map(cloneWire));
    c.notes.push(...this.items.notes.map(cloneNote));
  }
  revert(c: Circuit): void {
    const parts = new Set(this.items.parts.map((p) => p.id));
    // Redoing brings them back the way they are now, not the way they came out of the drawer.
    this.items = { ...this.items, parts: c.parts.filter((p) => parts.has(p.id)).map(clonePart) };
    removeById(c.parts, parts);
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
    private readonly ids: Partial<ItemIds>,
  ) {
    this.remember(circuit);
  }

  /** Keep what is about to go, as it is now. */
  private remember(c: Circuit): void {
    const pick = <T extends { id: string }>(list: T[], ids: string[] = [], clone: (t: T) => T) => {
      const wanted = new Set(ids);
      return list.flatMap((t, i): [number, T][] => (wanted.has(t.id) ? [[i, clone(t)]] : []));
    };
    this.parts = pick(c.parts, this.ids.parts, clonePart);
    this.wires = pick(c.wires, this.ids.wires, cloneWire);
    this.notes = pick(c.notes, this.ids.notes, cloneNote);
  }

  get count(): number {
    return this.parts.length + this.wires.length + this.notes.length;
  }

  apply(c: Circuit): void {
    this.remember(c);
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
    change(c, this.before, this.after);
  }
  revert(c: Circuit): void {
    change(c, this.after, this.before);
  }
  merge(next: Command): boolean {
    if (!(next instanceof ChangeItems) || !this.mergeKey || next.mergeKey !== this.mergeKey) return false;
    if (idsOf(this.after) !== idsOf(next.after)) return false;
    change(this.after, next.before, next.after);
    return true;
  }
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
